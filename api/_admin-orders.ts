// Backoffice orders + dashboard stats (admin_update_order / admin_stats, migration 004).
// Shapes mirror src/app/shared/models/admin.models.ts.
import { supabase } from './_supabase.js';
import { AdminError, PAGE_SIZE } from './_admin-products.js';
import { SHIP_COUNTRY, parsePostalCode, parseProvince } from './_canada.js';
import {
  CheckoutError,
  PAYMENT_METHODS,
  TAX_COLUMNS,
  orderTaxes,
  parseItems,
  parsePlaceOrder,
  runCheckout,
  type PaymentMethod,
} from './_checkout.js';

export type OrderStatus = 'pending' | 'processing' | 'shipped' | 'delivered' | 'cancelled';
export type PaymentStatus = 'unpaid' | 'paid' | 'failed' | 'refunded';
export const ORDER_STATUSES: readonly OrderStatus[] = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];
export const PAYMENT_STATUSES: readonly PaymentStatus[] = ['unpaid', 'paid', 'failed', 'refunded'];

type Row = Record<string, unknown>;

function cleanSearch(q: string): string {
  return q.replace(/[,()*%\\:"']/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}

function summary(o: Row) {
  const items = (o['items'] as { name: string; quantity: number }[] | null) ?? [];
  return {
    id: o['id'] as string,
    orderNumber: o['order_number'] as string,
    status: o['status'] as OrderStatus,
    paymentStatus: o['payment_status'] as PaymentStatus,
    paymentMethod: o['payment_method'] as string,
    customerName: o['customer_name'] as string,
    company: (o['company'] as string | null) ?? null,
    totalCents: o['total_cents'] as number,
    lineCount: items.length,
    firstItemQuantity: items[0]?.quantity ?? 0,
    firstItemName: items[0]?.name ?? null,
    createdAt: o['created_at'] as string,
  };
}

const SUMMARY_COLS = `id, order_number, status, payment_status, payment_method, customer_name, company,
  total_cents, created_at, items:order_items(name, quantity)`;

export async function listOrders(q: { search?: string; status?: OrderStatus; payment?: PaymentStatus; customerId?: string; page: number }) {
  let req = supabase.from('orders').select(SUMMARY_COLS, { count: 'exact' });
  const search = q.search ? cleanSearch(q.search) : '';
  if (search) {
    const p = `%${search}%`;
    req = req.or(`order_number.ilike.${p},customer_name.ilike.${p},customer_email.ilike.${p},company.ilike.${p}`);
  }
  if (q.status) req = req.eq('status', q.status);
  if (q.payment) req = req.eq('payment_status', q.payment);
  if (q.customerId) req = req.eq('customer_id', q.customerId);

  const from = (q.page - 1) * PAGE_SIZE;
  const { data, error, count } = await req.order('created_at', { ascending: false }).range(from, from + PAGE_SIZE - 1);
  if (error) throw error;
  return { items: (data ?? []).map((o) => summary(o as Row)), total: count ?? 0, page: q.page, pageSize: PAGE_SIZE };
}

export async function getOrder(id: string) {
  const { data: o, error } = await supabase
    .from('orders')
    .select(
      `id, order_number, status, payment_status, payment_method, customer_name, customer_email, customer_phone,
       company, shipping_address, subtotal_cents, shipping_cents, stripe_fee_cents, tax_cents, ${TAX_COLUMNS}, total_cents, currency, notes,
       created_at, paid_at, shipped_at, delivered_at, cancelled_at, customer_id,
       items:order_items(product_id, sku, name, options, unit_price_cents, quantity, line_total_cents)`,
    )
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!o) return null;
  return {
    id: o.id,
    orderNumber: o.order_number,
    status: o.status as OrderStatus,
    paymentStatus: o.payment_status as PaymentStatus,
    paymentMethod: o.payment_method,
    customerName: o.customer_name,
    customerEmail: o.customer_email,
    customerPhone: o.customer_phone ?? null,
    company: o.company ?? null,
    shippingAddress: o.shipping_address,
    subtotalCents: o.subtotal_cents,
    shippingCents: o.shipping_cents,
    stripeFeeCents: o.stripe_fee_cents,
    taxCents: o.tax_cents,
    ...orderTaxes(o),
    totalCents: o.total_cents,
    currency: o.currency,
    notes: o.notes ?? null,
    createdAt: o.created_at,
    paidAt: o.paid_at ?? null,
    shippedAt: o.shipped_at ?? null,
    deliveredAt: o.delivered_at ?? null,
    cancelledAt: o.cancelled_at ?? null,
    /** Set when the order was placed while signed in to a customer account. */
    customerId: (o.customer_id as string | null) ?? null,
    items: ((o.items ?? []) as Row[]).map((i) => ({
      productId: (i['product_id'] as string | null) ?? null,
      sku: i['sku'] as string,
      name: i['name'] as string,
      options: Array.isArray(i['options']) ? i['options'] : [],
      unitPriceCents: i['unit_price_cents'] as number,
      quantity: i['quantity'] as number,
      lineTotalCents: i['line_total_cents'] as number,
    })),
  };
}

export async function updateOrder(id: string, body: unknown): Promise<void> {
  const b = (body ?? {}) as Record<string, unknown>;
  const status = b['status'] ?? null;
  const payment = b['paymentStatus'] ?? null;
  if (status !== null && !ORDER_STATUSES.includes(status as OrderStatus)) throw new AdminError(400, 'Status is invalid.');
  if (payment !== null && !PAYMENT_STATUSES.includes(payment as PaymentStatus)) {
    throw new AdminError(400, 'Payment status is invalid.');
  }
  if (payment === 'failed') throw new AdminError(400, 'Failed payment status is set by Stripe and cannot be changed manually.');
  if (status === null && payment === null) throw new AdminError(400, 'Nothing to change.');

  const { error } = await supabase.rpc('admin_update_order', { p_id: id, p_status: status, p_payment: payment });
  if (error) {
    if (error.message === 'NOT_FOUND') throw new AdminError(404, 'Order not found.');
    if (error.message === 'BAD_TRANSITION') {
      throw new AdminError(409, 'That change isn’t allowed for this order’s current state. Refresh and try again.');
    }
    throw error;
  }
}

// ── dashboard ────────────────────────────────────────────────────────────────

export async function getStats() {
  const [stats, recent, low] = await Promise.all([
    supabase.rpc('admin_stats'),
    supabase.from('orders').select(SUMMARY_COLS).order('created_at', { ascending: false }).limit(6),
    supabase
      .from('products')
      .select('id, sku, name, stock, low_stock_threshold')
      .eq('status', 'active')
      .neq('stock_state', 'in')
      .order('stock')
      .limit(6),
  ]);
  if (stats.error) throw stats.error;
  if (recent.error) throw recent.error;
  if (low.error) throw low.error;
  return {
    ...(stats.data as Record<string, number>),
    recentOrders: (recent.data ?? []).map((o) => summary(o as Row)),
    lowStock: (low.data ?? []).map((p) => ({
      id: p.id,
      sku: p.sku,
      name: p.name,
      stock: p.stock,
      lowStockThreshold: p.low_stock_threshold,
    })),
  };
}

// ── create / edit / delete ───────────────────────────────────────────────────

/** checkout() error codes, worded for staff rather than shoppers. */
const STAFF_MESSAGES: Record<string, (sku?: string) => string> = {
  EMPTY_CART: () => 'Add at least one item.',
  TOO_MANY_ITEMS: () => 'An order can have at most 50 lines.',
  BAD_QUANTITY: () => 'Quantities must be between 1 and 99.',
  UNAVAILABLE: () => 'One of the products isn’t active any more. Remove it, or set the product to Active first.',
  BAD_OPTIONS: (sku) => `Choose valid options for ${sku}.`,
  OUT_OF_STOCK: (sku) => `There isn’t enough stock of ${sku}.`,
  BAD_REGION: () => 'Choose a province or territory for the shipping address.',
};

/** Re-throws checkout/validation problems as AdminErrors with staff wording. */
function staffError(err: unknown): never {
  if (err instanceof CheckoutError) {
    const msg = STAFF_MESSAGES[err.code];
    throw new AdminError(err.status, msg ? msg(err.sku) : err.message);
  }
  throw err;
}

/** Same validation and pricing as a storefront order, so stock and totals can't drift. */
export async function createOrder(body: unknown): Promise<string> {
  try {
    const input = parsePlaceOrder(body);
    const result = await runCheckout(input, true);
    return result.orderId!;
  } catch (err) {
    staffError(err);
  }
}

function text(b: Record<string, unknown>, key: string, label: string, { required = false, max = 200 } = {}): string {
  const s = typeof b[key] === 'string' ? (b[key] as string).trim() : '';
  if (required && !s) throw new AdminError(400, `${label} is required.`, key);
  if (s.length > max) throw new AdminError(400, `${label} is too long.`, key);
  return s;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Customer, address, payment method and notes. Items and amounts change through editOrderItems. */
export async function updateOrderDetails(id: string, body: unknown): Promise<void> {
  const b = (body ?? {}) as Record<string, unknown>;
  const a = (b['shippingAddress'] ?? {}) as Record<string, unknown>;
  const { data: existingOrder, error: existingError } = await supabase
    .from('orders')
    .select('payment_method, payment_status, status')
    .eq('id', id)
    .maybeSingle();
  if (existingError) throw existingError;
  if (!existingOrder) throw new AdminError(404, 'Order not found.');
  if (existingOrder.payment_method === 'stripe' && existingOrder.payment_status === 'unpaid' && existingOrder.status === 'pending') {
    throw new AdminError(409, 'Customer and shipping details are locked while Stripe Checkout is awaiting payment.');
  }

  const email = text(b, 'customerEmail', 'Email', { required: true, max: 254 });
  if (!EMAIL.test(email)) throw new AdminError(400, 'Enter a valid email address.', 'customerEmail');
  const paymentMethod = b['paymentMethod'];
  if (existingOrder.payment_method === 'stripe' ? paymentMethod !== 'stripe' : !PAYMENT_METHODS.includes(paymentMethod as PaymentMethod)) {
    throw new AdminError(400, 'Choose a payment method.', 'paymentMethod');
  }

  const province = parseProvince(a['region']);
  if (!province) throw new AdminError(400, 'Choose a province or territory.', 'region');
  const postalCode = parsePostalCode(a['postalCode']);
  if (!postalCode) throw new AdminError(400, 'Enter a Canadian postal code, like K1A 0B1.', 'postalCode');

  const row = {
    customer_name: text(b, 'customerName', 'Full name', { required: true, max: 120 }),
    customer_email: email,
    customer_phone: text(b, 'customerPhone', 'Phone', { required: true, max: 40 }),
    company: text(b, 'company', 'Company', { max: 120 }) || null,
    payment_method: paymentMethod as PaymentMethod,
    notes: text(b, 'notes', 'Notes', { max: 1000 }) || null,
    shipping_address: {
      line1: text(a, 'line1', 'Street address', { required: true }),
      line2: text(a, 'line2', 'Address line 2'),
      city: text(a, 'city', 'City', { required: true, max: 100 }),
      region: province,
      postalCode,
      country: SHIP_COUNTRY,
    },
  };

  const { data, error } = await supabase.from('orders').update(row).eq('id', id).select('id');
  if (error) throw error;
  if (!data?.length) throw new AdminError(404, 'Order not found.');
  // A new province can mean different taxes (only changes pending, unpaid orders; migration 008).
  const { error: taxError } = await supabase.rpc('admin_recalc_order_tax', { p_id: id });
  if (taxError) throw taxError;
}

/** Replaces the lines of a pending, unpaid order (stock returned and re-reserved, totals recalculated). */
export async function editOrderItems(id: string, body: unknown): Promise<void> {
  let items;
  try {
    items = parseItems((body as { items?: unknown } | undefined)?.items);
  } catch (err) {
    staffError(err);
  }
  const { error } = await supabase.rpc('admin_edit_order_items', { p_id: id, p_items: items });
  if (!error) return;

  const [code, sku] = (error.message ?? '').split(':');
  if (code === 'NOT_FOUND') throw new AdminError(404, 'Order not found.');
  if (code === 'NOT_EDITABLE') {
    throw new AdminError(409, 'Items can only be changed while the order is pending and unpaid.');
  }
  const msg = code ? STAFF_MESSAGES[code] : undefined;
  if (msg) throw new AdminError(code === 'OUT_OF_STOCK' ? 409 : 400, msg(sku));
  if (error.code === '22P02') throw new AdminError(400, STAFF_MESSAGES['UNAVAILABLE']!());
  throw error;
}

/** Deletes an order; pending/processing orders return their stock first (migration 005). */
export async function deleteOrder(id: string): Promise<void> {
  const { error } = await supabase.rpc('admin_delete_order', { p_id: id });
  if (error) {
    if (error.message === 'NOT_FOUND') throw new AdminError(404, 'Order not found.');
    throw error;
  }
}

/** Active products for the order item picker (small catalogues; capped). */
export async function listOrderableProducts() {
  const { data, error } = await supabase
    .from('products')
    .select('id, sku, name, price_cents, stock, options')
    .eq('status', 'active')
    .not('price_cents', 'is', null)
    .order('name')
    .limit(1000);
  if (error) throw error;
  return (data ?? []).map((p) => ({
    id: p.id as string,
    sku: p.sku as string,
    name: p.name as string,
    priceCents: p.price_cents as number,
    stock: p.stock as number,
    options: (p.options ?? []) as { name: string; values: { label: string; priceDeltaCents: number }[] }[],
  }));
}

export interface OrderNumberSequence {
  year: number;
  lastNumber: number;
  nextNumber: number;
}

function currentOrderNumberYear(): number {
  return Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric' }).format(new Date()));
}

export async function getOrderNumberSequence(): Promise<OrderNumberSequence> {
  const year = currentOrderNumberYear();
  const { data, error } = await supabase.from('order_number_counters').select('last_value').eq('year', year).maybeSingle();
  if (error) throw error;
  const lastNumber = (data?.last_value as number | undefined) ?? 85;
  return { year, lastNumber, nextNumber: lastNumber + 1 };
}

export async function setNextOrderNumber(value: unknown): Promise<OrderNumberSequence> {
  if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > 2_147_483_647) {
    throw new AdminError(400, 'Enter a whole number between 1 and 2,147,483,647.', 'nextNumber');
  }

  const { data, error } = await supabase.rpc('set_next_order_number', { p_next: value });
  if (error) {
    if (error.message === 'ORDER_NUMBER_IN_USE') {
      throw new AdminError(409, 'Choose a number higher than every order number already issued this year.', 'nextNumber');
    }
    throw error;
  }
  const result = data as OrderNumberSequence;
  return { ...result, nextNumber: result.lastNumber + 1 };
}
