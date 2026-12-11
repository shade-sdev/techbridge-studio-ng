import Stripe from 'stripe';
import { supabase } from './_supabase.js';
import { isUuid } from './_checkout.js';

let client: Stripe | undefined;

function stripe(): Stripe {
  const secret = process.env['STRIPE_SECRET_KEY']?.trim();
  const mode = process.env['STRIPE_MODE']?.trim() || 'test';
  if (mode !== 'test' && mode !== 'live') throw new Error('STRIPE_MODE must be "test" or "live".');
  if (!secret || ![`sk_${mode}_`, `rk_${mode}_`].some((prefix) => secret.startsWith(prefix))) {
    throw new Error(`A Stripe ${mode}-mode secret key is required.`);
  }
  return (client ??= new Stripe(secret));
}

export function stripePublishableKey(): string {
  const key = process.env['STRIPE_PUBLISHABLE_KEY']?.trim();
  const mode = process.env['STRIPE_MODE']?.trim() || 'test';
  if (mode !== 'test' && mode !== 'live') throw new Error('STRIPE_MODE must be "test" or "live".');
  if (!key || (mode === 'test' && !key.startsWith('pk_test_')) || (mode === 'live' && !key.startsWith('pk_live_'))) {
    throw new Error(`A Stripe ${mode}-mode publishable key is required.`);
  }
  return key;
}

function publicOrigin(): string {
  const configured = process.env['SITE_URL']?.trim();
  if (!configured) throw new Error('SITE_URL must be set to create Stripe Checkout sessions.');
  const url = new URL(configured);
  if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
    throw new Error('SITE_URL must use HTTPS except for local development.');
  }
  return url.origin;
}

function productDescription(sku: string, options: unknown): string | undefined {
  const values = Array.isArray(options)
    ? options
        .map((option) => {
          const item = option as Record<string, unknown>;
          return typeof item['name'] === 'string' && typeof item['value'] === 'string' ? `${item['name']}: ${item['value']}` : '';
        })
        .filter(Boolean)
    : [];
  const description = [sku, ...values].join(' · ');
  return description.length ? description.slice(0, 1000) : undefined;
}

/** Create or reuse an embedded Checkout Session from the immutable, server-priced order. */
export async function createStripeCheckoutSession(orderId: string): Promise<string | null> {
  if (!isUuid(orderId)) throw new Error('Invalid Stripe order ID.');

  const { data: order, error } = await supabase
    .from('orders')
    .select(
      'id, order_number, payment_method, payment_status, status, customer_email, currency, subtotal_cents, shipping_cents, stripe_fee_cents, tax_cents, total_cents, stripe_checkout_session_id, items:order_items(sku, name, options, unit_price_cents, quantity)',
    )
    .eq('id', orderId)
    .maybeSingle();
  if (error) throw error;
  if (!order) throw new Error('Stripe order not found.');
  if (order.payment_method !== 'stripe') throw new Error('Order is not payable through Stripe.');
  if (order.payment_status === 'paid') return null;
  if (order.payment_status !== 'unpaid' || order.status !== 'pending') throw new Error('Order is no longer payable.');

  const currency = order.currency.toLowerCase();
  if (!/^[a-z]{3}$/.test(currency)) throw new Error('Order currency is invalid for Stripe Checkout.');
  const items = (order.items ?? []) as {
    sku: string;
    name: string;
    options: unknown;
    unit_price_cents: number;
    quantity: number;
  }[];
  const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = items.map((item) => ({
    price_data: {
      currency,
      product_data: {
        name: item.name.slice(0, 250),
        ...(productDescription(item.sku, item.options) ? { description: productDescription(item.sku, item.options) } : {}),
      },
      unit_amount: item.unit_price_cents,
    },
    quantity: item.quantity,
  }));
  if (order.shipping_cents > 0) {
    lineItems.push({
      price_data: { currency, product_data: { name: 'Insured shipping' }, unit_amount: order.shipping_cents },
      quantity: 1,
    });
  }
  if (order.stripe_fee_cents > 0) {
    lineItems.push({
      price_data: {
        currency,
        product_data: { name: 'Stripe payment processing fee' },
        unit_amount: order.stripe_fee_cents,
      },
      quantity: 1,
    });
  }
  if (order.tax_cents > 0) {
    lineItems.push({
      price_data: { currency, product_data: { name: 'Sales tax' }, unit_amount: order.tax_cents },
      quantity: 1,
    });
  }
  const expectedTotal =
    items.reduce((sum, item) => sum + item.unit_price_cents * item.quantity, 0) +
    order.shipping_cents +
    order.stripe_fee_cents +
    order.tax_cents;
  if (expectedTotal !== order.total_cents || order.total_cents <= 0) {
    throw new Error('Order total does not match its saved line items.');
  }

  const stripeClient = stripe();
  let previousSessionId = order.stripe_checkout_session_id;
  if (previousSessionId) {
    const previous = await stripeClient.checkout.sessions.retrieve(previousSessionId);
    if (previous.status === 'open' && previous.client_secret) return previous.client_secret;
    if (previous.status === 'complete') return null;
  }

  const session = await stripeClient.checkout.sessions.create(
    {
      ui_mode: 'form',
      mode: 'payment',
      customer_email: order.customer_email,
      customer_creation: 'always',
      line_items: lineItems,
      billing_address_collection: 'auto',
      phone_number_collection: { enabled: false },
      automatic_tax: { enabled: false },
      submit_type: 'auto',
      saved_payment_method_options: { payment_method_save: 'enabled' },
      integration_identifier: 'custom_embedded_web_0002',
      return_url: `${publicOrigin()}/orders/${order.id}?payment=success&session_id={CHECKOUT_SESSION_ID}`,
      metadata: { orderId: order.id, orderNumber: order.order_number },
      payment_intent_data: { metadata: { orderId: order.id, orderNumber: order.order_number } },
    },
    { idempotencyKey: previousSessionId ? `order-${order.id}-${previousSessionId}` : `order-${order.id}` },
  );
  if (!session.client_secret) throw new Error('Stripe did not return a Checkout client secret.');

  let update = supabase.from('orders').update({ stripe_checkout_session_id: session.id }).eq('id', order.id).eq('payment_status', 'unpaid');
  update = previousSessionId ? update.eq('stripe_checkout_session_id', previousSessionId) : update.is('stripe_checkout_session_id', null);
  const { data: saved, error: saveError } = await update.select('id').maybeSingle();
  if (saveError) throw saveError;
  if (!saved) {
    const { data: latest, error: readError } = await supabase
      .from('orders')
      .select('stripe_checkout_session_id')
      .eq('id', order.id)
      .maybeSingle();
    if (readError) throw readError;
    if (latest?.stripe_checkout_session_id !== session.id) throw new Error('Stripe Checkout session could not be attached to the order.');
  }
  return session.client_secret;
}

async function updatePaidOrder(session: Stripe.Checkout.Session): Promise<void> {
  const orderId = session.metadata?.['orderId'];
  if (!isUuid(orderId) || !session.amount_total || !session.currency) throw new Error('Stripe Checkout session is missing order details.');

  const { data: order, error: readError } = await supabase
    .from('orders')
    .select('id, payment_method, payment_status, status, total_cents, currency, stripe_checkout_session_id')
    .eq('id', orderId)
    .maybeSingle();
  if (readError) throw readError;
  const paymentIntentId = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;
  if (order?.stripe_checkout_session_id === session.id && (order.payment_status === 'paid' || order.payment_status === 'refunded')) return;
  if (!order || order.payment_status !== 'unpaid' || order.status !== 'pending' || order.stripe_checkout_session_id !== session.id) {
    if (!paymentIntentId) throw new Error(`Stripe payment for unavailable order ${orderId} has no refundable payment intent.`);
    await stripe().refunds.create(
      { payment_intent: paymentIntentId },
      { idempotencyKey: `unavailable-order-${orderId}-${session.id}` },
    );
    return;
  }
  if (
    order.payment_method !== 'stripe' ||
    order.total_cents !== session.amount_total ||
    order.currency.toLowerCase() !== session.currency.toLowerCase()
  ) {
    if (!paymentIntentId) throw new Error(`Mismatched Stripe session ${session.id} has no refundable payment intent.`);
    await stripe().refunds.create(
      { payment_intent: paymentIntentId },
      { idempotencyKey: `mismatched-order-${orderId}-${session.id}` },
    );
    return;
  }

  const { data: updated, error: updateError } = await supabase
    .from('orders')
    .update({ payment_status: 'paid', paid_at: new Date().toISOString() })
    .eq('id', orderId)
    .eq('payment_method', 'stripe')
    .eq('payment_status', 'unpaid')
    .eq('stripe_checkout_session_id', session.id)
    .select('id')
    .maybeSingle();
  if (updateError) throw updateError;
  if (!updated) {
    const { data: latest, error: latestError } = await supabase.from('orders').select('payment_status').eq('id', orderId).maybeSingle();
    if (latestError) throw latestError;
    if (latest?.payment_status !== 'paid') throw new Error(`Stripe payment for order ${orderId} could not be recorded.`);
  }
}

async function expireOrder(session: Stripe.Checkout.Session): Promise<void> {
  const orderId = session.metadata?.['orderId'];
  if (!isUuid(orderId)) throw new Error('Expired Stripe Checkout session is missing its order ID.');
  const { data: order, error: readError } = await supabase
    .from('orders')
    .select('stripe_checkout_session_id')
    .eq('id', orderId)
    .maybeSingle();
  if (readError) throw readError;
  if (!order || order.stripe_checkout_session_id !== session.id) return;
  const { error } = await supabase.rpc('stripe_expire_order', { p_order_id: orderId, p_session_id: session.id });
  if (error) throw error;
}

export async function processStripeEvent(event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.payment_status === 'paid' || session.payment_status === 'no_payment_required') await updatePaidOrder(session);
      return;
    }
    case 'checkout.session.async_payment_succeeded':
      await updatePaidOrder(event.data.object as Stripe.Checkout.Session);
      return;
    case 'checkout.session.async_payment_failed':
    case 'checkout.session.expired':
      await expireOrder(event.data.object as Stripe.Checkout.Session);
      return;
  }
}

export async function processStripeEventNotification(event: Stripe.V2.Core.EventNotification): Promise<void> {
  switch (event.type) {
    case 'v1.checkout.session.completed': {
      const session = await event.fetchRelatedObject();
      if (session.payment_status === 'paid' || session.payment_status === 'no_payment_required') await updatePaidOrder(session);
      return;
    }
    case 'v1.checkout.session.async_payment_succeeded':
      await updatePaidOrder(await event.fetchRelatedObject());
      return;
    case 'v1.checkout.session.async_payment_failed':
    case 'v1.checkout.session.expired':
      await expireOrder(await event.fetchRelatedObject());
      return;
  }
}

export function stripeClient(): Stripe {
  return stripe();
}
