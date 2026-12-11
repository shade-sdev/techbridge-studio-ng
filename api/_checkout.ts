// Checkout: input validation + the `checkout()` database function (migrations 003, 008), which does all
// pricing and stock checks server-side. Shapes mirror src/app/shared/models/checkout.models.ts.
import { supabase } from './_supabase.js';
import { SHIP_COUNTRY, parsePostalCode, parseProvince } from './_canada.js';

export type PaymentMethod = 'stripe' | 'interac_etransfer' | 'bank_transfer' | 'cash_on_delivery';
export type CheckoutPaymentMethod = 'stripe' | 'interac_etransfer';
export const PAYMENT_METHODS: readonly PaymentMethod[] = ['interac_etransfer', 'bank_transfer', 'cash_on_delivery'];
export const CHECKOUT_PAYMENT_METHODS: readonly CheckoutPaymentMethod[] = ['stripe', 'interac_etransfer'];

export interface CheckoutItem {
  productId: string;
  quantity: number;
  options: { name: string; value: string }[];
}

export interface PlaceOrderInput {
  idempotencyKey: string;
  paymentMethod: CheckoutPaymentMethod;
  notes: string;
  customer: { name: string; email: string; phone: string; company: string };
  shippingAddress: { line1: string; line2: string; city: string; region: string; postalCode: string; country: string };
  items: CheckoutItem[];
}

/** Sales tax on an order or quote, in cents, by type (zero where a tax doesn't apply). */
export interface TaxAmounts {
  gstCents: number;
  pstCents: number;
  qstCents: number;
  hstCents: number;
}

/** Percent rates that were applied, e.g. { gst: 5, pst: 0, qst: 9.975, hst: 0 }. */
export interface TaxRates {
  gst: number;
  pst: number;
  qst: number;
  hst: number;
}

/** Order columns holding the tax breakdown (migration 008). */
export const TAX_COLUMNS = 'gst_cents, pst_cents, qst_cents, hst_cents, tax_rates';

/** Tax breakdown of an order row; taxRates is null on orders placed before tax by province. */
export function orderTaxes(o: Record<string, unknown>): { taxes: TaxAmounts; taxRates: TaxRates | null } {
  const r = o['tax_rates'] as Record<string, unknown> | null;
  return {
    taxes: {
      gstCents: Number(o['gst_cents'] ?? 0),
      pstCents: Number(o['pst_cents'] ?? 0),
      qstCents: Number(o['qst_cents'] ?? 0),
      hstCents: Number(o['hst_cents'] ?? 0),
    },
    taxRates: r ? { gst: Number(r['gst'] ?? 0), pst: Number(r['pst'] ?? 0), qst: Number(r['qst'] ?? 0), hst: Number(r['hst'] ?? 0) } : null,
  };
}

export interface CheckoutResult {
  orderId: string | null;
  orderNumber: string | null;
  currency: string;
  subtotalCents: number;
  shippingCents: number;
  stripeFeeCents: number;
  taxCents: number;
  totalCents: number;
  /** Province the tax was worked out for; null on a quote before one is chosen (tax is then 0). */
  taxRegion: string | null;
  taxes: TaxAmounts;
  taxRates: TaxRates | null;
  lines: {
    productId: string;
    sku: string;
    name: string;
    options: { name: string; value: string }[];
    unitPriceCents: number;
    quantity: number;
    lineTotalCents: number;
  }[];
}

/** A shopper-facing problem (400/409) as opposed to a server fault (500). */
export class CheckoutError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly sku?: string,
  ) {
    super(message);
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

// ── validation ───────────────────────────────────────────────────────────────

function text(v: unknown, field: string, { required = false, max = 200 } = {}): string {
  const s = typeof v === 'string' ? v.trim() : '';
  if (required && !s) throw new CheckoutError(400, 'INVALID', `${field} is required.`);
  if (s.length > max) throw new CheckoutError(400, 'INVALID', `${field} is too long.`);
  return s;
}

export function parseItems(raw: unknown): CheckoutItem[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new CheckoutError(400, 'EMPTY_CART', 'Your cart is empty.');
  if (raw.length > 50) throw new CheckoutError(400, 'TOO_MANY_ITEMS', 'Too many items in one order.');
  return raw.map((r) => {
    const { productId, quantity, options } = (r ?? {}) as Record<string, unknown>;
    if (!isUuid(productId) || !Number.isInteger(quantity) || (quantity as number) < 1 || (quantity as number) > 99) {
      throw new CheckoutError(400, 'INVALID', 'One of the cart items is invalid.');
    }
    const opts = Array.isArray(options) ? options : [];
    if (opts.length > 10) throw new CheckoutError(400, 'INVALID', 'One of the cart items is invalid.');
    return {
      productId,
      quantity: quantity as number,
      options: opts.map((o) => ({
        name: text((o as Record<string, unknown>)?.['name'], 'Option', { required: true, max: 80 }),
        value: text((o as Record<string, unknown>)?.['value'], 'Option', { required: true, max: 120 }),
      })),
    };
  });
}

export function parsePlaceOrder(body: unknown): PlaceOrderInput {
  const b = (body ?? {}) as Record<string, unknown>;
  const c = (b['customer'] ?? {}) as Record<string, unknown>;
  const a = (b['shippingAddress'] ?? {}) as Record<string, unknown>;

  if (!isUuid(b['idempotencyKey'])) throw new CheckoutError(400, 'INVALID', 'Missing checkout session. Refresh and try again.');
  if (!CHECKOUT_PAYMENT_METHODS.includes(b['paymentMethod'] as CheckoutPaymentMethod)) {
    throw new CheckoutError(400, 'INVALID', 'Choose a payment method.');
  }
  const email = text(c['email'], 'Email', { required: true, max: 254 });
  if (!EMAIL.test(email)) throw new CheckoutError(400, 'INVALID', 'Enter a valid email address.');
  // We ship within Canada only; the country is always Canada, whatever the client sent.
  const province = parseProvince(a['region']);
  if (!province) throw new CheckoutError(400, 'INVALID', 'Choose a province or territory.');
  const postalCode = parsePostalCode(a['postalCode']);
  if (!postalCode) throw new CheckoutError(400, 'INVALID', 'Enter a Canadian postal code, like K1A 0B1.');

  return {
    idempotencyKey: b['idempotencyKey'] as string,
    paymentMethod: b['paymentMethod'] as CheckoutPaymentMethod,
    notes: text(b['notes'], 'Delivery notes', { max: 1000 }),
    customer: {
      name: text(c['name'], 'Full name', { required: true, max: 120 }),
      email,
      phone: text(c['phone'], 'Phone', { required: true, max: 40 }),
      company: text(c['company'], 'Company', { max: 120 }),
    },
    shippingAddress: {
      line1: text(a['line1'], 'Street address', { required: true }),
      line2: text(a['line2'], 'Address line 2'),
      city: text(a['city'], 'City', { required: true, max: 100 }),
      region: province,
      postalCode,
      country: SHIP_COUNTRY,
    },
    items: parseItems(b['items']),
  };
}

// ── database call ────────────────────────────────────────────────────────────

const MESSAGES: Record<string, (sku?: string) => string> = {
  EMPTY_CART: () => 'Your cart is empty.',
  TOO_MANY_ITEMS: () => 'Too many items in one order.',
  BAD_QUANTITY: () => 'One of the quantities is invalid.',
  UNAVAILABLE: () => 'An item in your cart is no longer available.',
  BAD_OPTIONS: (sku) => `The options chosen for ${sku} are no longer offered. Remove it and add it again.`,
  OUT_OF_STOCK: (sku) => `There isn't enough stock of ${sku} for your order.`,
  BAD_REGION: () => 'Choose the province or territory we ship to.',
};

/** Quote (place = false) or place (place = true) an order. Throws CheckoutError for shopper-facing problems. */
export async function runCheckout(
  payload: PlaceOrderInput | { items: CheckoutItem[]; region?: string; paymentMethod?: CheckoutPaymentMethod },
  place: boolean,
): Promise<CheckoutResult> {
  const productIds = [...new Set(payload.items.map((item) => item.productId))];
  const { data: products, error: productError } = await supabase
    .from('products')
    .select('id, price_cents')
    .in('id', productIds);
  if (productError) throw productError;
  if ((products ?? []).some((product) => product.price_cents === null)) {
    throw new CheckoutError(
      400,
      'INQUIRY_REQUIRED',
      'An item in your cart needs a quote. Contact sales@techbridgestudio.ca for assistance.',
    );
  }

  const { data, error } = await supabase.rpc('checkout', { p_payload: payload, p_place: place });
  if (error) {
    // Raised by the function as 'CODE' or 'CODE:SKU'
    const [code, sku] = (error.message ?? '').split(':');
    const msg = code ? MESSAGES[code] : undefined;
    if (msg) throw new CheckoutError(code === 'OUT_OF_STOCK' ? 409 : 400, code!, msg(sku), sku);
    if (error.code === '22P02') throw new CheckoutError(400, 'UNAVAILABLE', MESSAGES['UNAVAILABLE']!());
    throw error;
  }
  return data as CheckoutResult;
}

// ── order lookup for the confirmation page ───────────────────────────────────

export async function getOrderForCustomer(id: string) {
  const { data: o, error } = await supabase
    .from('orders')
    .select(
      `id, order_number, status, payment_status, payment_method, customer_name, customer_email,
       shipping_address, subtotal_cents, shipping_cents, stripe_fee_cents, tax_cents, ${TAX_COLUMNS}, total_cents, currency, created_at,
       items:order_items(sku, name, options, unit_price_cents, quantity, line_total_cents)`,
    )
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!o) return null;

  const { data: settings } = await supabase.from('store_settings').select('payment_instructions, support_email').maybeSingle();

  return {
    id: o.id,
    orderNumber: o.order_number,
    status: o.status,
    paymentStatus: o.payment_status,
    paymentMethod: o.payment_method,
    customerName: o.customer_name,
    customerEmail: o.customer_email,
    shippingAddress: o.shipping_address,
    subtotalCents: o.subtotal_cents,
    shippingCents: o.shipping_cents,
    stripeFeeCents: o.stripe_fee_cents,
    taxCents: o.tax_cents,
    ...orderTaxes(o),
    totalCents: o.total_cents,
    currency: o.currency,
    createdAt: o.created_at,
    paymentInstructions:
      o.payment_method === 'bank_transfer' && o.payment_status === 'unpaid'
        ? (settings?.payment_instructions ?? null)
        : null,
    supportEmail: settings?.support_email ?? null,
    items: ((o.items ?? []) as Record<string, unknown>[]).map((i) => ({
      sku: i['sku'],
      name: i['name'],
      options: i['options'],
      unitPriceCents: i['unit_price_cents'],
      quantity: i['quantity'],
      lineTotalCents: i['line_total_cents'],
    })),
  };
}
