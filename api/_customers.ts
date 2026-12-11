// Customer accounts: shared by the shopper API (api/account.ts) and the backoffice (api/admin.ts).
import { supabase } from './_supabase.js';
import { AdminError, PAGE_SIZE } from './_admin-products.js';
import { hashPassword } from './_auth.js';
import { TAX_COLUMNS, orderTaxes } from './_checkout.js';

export const MIN_PASSWORD = 10;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const COLS = 'id, email, name, phone, company, is_blocked, last_login_at, created_at, updated_at';

/** What a customer sees about themselves. */
export interface CustomerProfile {
  id: string;
  email: string;
  name: string;
  phone: string;
  company: string;
  createdAt: string;
}

/** What staff see: the profile plus account state and order totals. */
export interface AdminCustomer extends CustomerProfile {
  isBlocked: boolean;
  lastLoginAt: string | null;
  updatedAt: string;
  orderCount: number;
  totalSpentCents: number;
}

type Row = Record<string, unknown>;

const toProfile = (r: Row): CustomerProfile => ({
  id: r['id'] as string,
  email: r['email'] as string,
  name: r['name'] as string,
  phone: (r['phone'] as string | null) ?? '',
  company: (r['company'] as string | null) ?? '',
  createdAt: r['created_at'] as string,
});

/** Thrown for problems the person can fix; `field` names the form field. */
export class CustomerError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly field?: string,
  ) {
    super(message);
  }
}

// ── input ──

export interface ProfileInput {
  name: string;
  email: string;
  phone: string;
  company: string;
}

export function parseProfile(body: unknown): ProfileInput {
  const b = (body ?? {}) as Record<string, unknown>;
  const str = (k: string) => (typeof b[k] === 'string' ? (b[k] as string).trim() : '');
  const name = str('name');
  if (!name) throw new CustomerError(400, 'Enter your name.', 'name');
  if (name.length > 120) throw new CustomerError(400, 'Keep the name under 120 characters.', 'name');
  const email = str('email').toLowerCase();
  if (!EMAIL.test(email) || email.length > 254) throw new CustomerError(400, 'Enter a valid email address.', 'email');
  const phone = str('phone');
  if (phone.length > 40) throw new CustomerError(400, 'Keep the phone number under 40 characters.', 'phone');
  const company = str('company');
  if (company.length > 120) throw new CustomerError(400, 'Keep the company name under 120 characters.', 'company');
  return { name, email, phone, company };
}

/** Passwords aren't trimmed: spaces count. */
export function parsePassword(v: unknown, field = 'password'): string {
  const p = typeof v === 'string' ? v : '';
  if (p.length < MIN_PASSWORD) throw new CustomerError(400, `Use at least ${MIN_PASSWORD} characters.`, field);
  if (p.length > 200) throw new CustomerError(400, 'Keep the password under 200 characters.', field);
  return p;
}

function mapWriteError(error: { code?: string; message: string }): never {
  if (error.code === '23505') throw new CustomerError(409, 'An account with this email already exists.', 'email');
  throw error;
}

const nullIfEmpty = (s: string) => s || null;

// ── shopper-side ──

export async function registerCustomer(input: ProfileInput, password: string): Promise<CustomerProfile> {
  const { data, error } = await supabase
    .from('customers')
    .insert({
      email: input.email,
      name: input.name,
      phone: nullIfEmpty(input.phone),
      company: nullIfEmpty(input.company),
      password_hash: hashPassword(password),
      last_login_at: new Date().toISOString(),
    })
    .select(COLS)
    .single();
  if (error) mapWriteError(error);
  return toProfile(data as Row);
}

/** For sign-in: includes the hash. */
export async function getCustomerByEmail(email: string) {
  const { data, error } = await supabase
    .from('customers')
    .select(`${COLS}, password_hash`)
    .eq('email', email.trim().toLowerCase())
    .maybeSingle();
  if (error) throw error;
  return data ? { ...toProfile(data), isBlocked: data.is_blocked as boolean, passwordHash: data.password_hash as string } : null;
}

export async function getCustomerAuth(id: string): Promise<{ isBlocked: boolean; passwordHash: string } | null> {
  const { data, error } = await supabase.from('customers').select('is_blocked, password_hash').eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? { isBlocked: data.is_blocked, passwordHash: data.password_hash } : null;
}

export async function touchLogin(id: string): Promise<void> {
  await supabase.from('customers').update({ last_login_at: new Date().toISOString() }).eq('id', id);
}

export async function getProfile(id: string): Promise<CustomerProfile | null> {
  const { data, error } = await supabase.from('customers').select(COLS).eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? toProfile(data) : null;
}

export async function updateProfile(id: string, input: ProfileInput): Promise<CustomerProfile> {
  const { data, error } = await supabase
    .from('customers')
    .update({ name: input.name, email: input.email, phone: nullIfEmpty(input.phone), company: nullIfEmpty(input.company) })
    .eq('id', id)
    .select(COLS)
    .maybeSingle();
  if (error) mapWriteError(error);
  if (!data) throw new CustomerError(404, 'Account not found.');
  return toProfile(data);
}

export async function setPassword(id: string, password: string): Promise<void> {
  const { error } = await supabase.from('customers').update({ password_hash: hashPassword(password) }).eq('id', id);
  if (error) throw error;
}

/** Orders keep their copy of the customer's details; only the link is cleared (ON DELETE SET NULL). */
export async function deleteCustomer(id: string): Promise<void> {
  const { data, error } = await supabase.from('customers').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!data?.length) throw new AdminError(404, 'Customer not found.');
}

/** Links an order placed while signed in to the account. */
export async function linkOrder(orderId: string, customerId: string): Promise<void> {
  const { error } = await supabase.from('orders').update({ customer_id: customerId }).eq('id', orderId).is('customer_id', null);
  if (error) throw error;
}

// ── the customer's own orders ──

const ORDER_SUMMARY_COLS =
  'id, order_number, status, payment_status, payment_method, total_cents, currency, created_at, items:order_items(name, quantity)';

export async function listCustomerOrders(customerId: string) {
  const { data, error } = await supabase
    .from('orders')
    .select(ORDER_SUMMARY_COLS)
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw error;
  return (data ?? []).map((o) => {
    const items = (o.items ?? []) as { name: string; quantity: number }[];
    return {
      id: o.id,
      orderNumber: o.order_number,
      status: o.status,
      paymentStatus: o.payment_status,
      paymentMethod: o.payment_method,
      totalCents: o.total_cents,
      currency: o.currency,
      createdAt: o.created_at,
      itemCount: items.reduce((n, i) => n + i.quantity, 0),
      firstItemName: items[0]?.name ?? null,
      lineCount: items.length,
    };
  });
}

/** Full order for its owner, with status dates for the progress tracker. */
export async function getCustomerOrder(customerId: string, orderId: string) {
  const { data: o, error } = await supabase
    .from('orders')
    .select(
      `id, order_number, status, payment_status, payment_method, customer_name, customer_email, customer_phone, company,
       shipping_address, subtotal_cents, shipping_cents, stripe_fee_cents, tax_cents, ${TAX_COLUMNS}, total_cents, currency, notes,
       created_at, paid_at, shipped_at, delivered_at, cancelled_at,
       items:order_items(sku, name, options, unit_price_cents, quantity, line_total_cents)`,
    )
    .eq('id', orderId)
    .eq('customer_id', customerId)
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
    customerPhone: o.customer_phone,
    company: o.company,
    shippingAddress: o.shipping_address,
    subtotalCents: o.subtotal_cents,
    shippingCents: o.shipping_cents,
    stripeFeeCents: o.stripe_fee_cents,
    taxCents: o.tax_cents,
    ...orderTaxes(o),
    totalCents: o.total_cents,
    currency: o.currency,
    notes: o.notes,
    createdAt: o.created_at,
    paidAt: o.paid_at,
    shippedAt: o.shipped_at,
    deliveredAt: o.delivered_at,
    cancelledAt: o.cancelled_at,
    paymentInstructions:
      o.payment_method === 'bank_transfer' && o.payment_status === 'unpaid' && o.status !== 'cancelled'
        ? (settings?.payment_instructions ?? null)
        : null,
    supportEmail: settings?.support_email ?? null,
    items: ((o.items ?? []) as Row[]).map((i) => ({
      sku: i['sku'],
      name: i['name'],
      options: i['options'],
      unitPriceCents: i['unit_price_cents'],
      quantity: i['quantity'],
      lineTotalCents: i['line_total_cents'],
    })),
  };
}

// ── backoffice ──

function cleanSearch(q: string): string {
  return q.replace(/[,()*%\\:"']/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}

/** Order count and lifetime spend (excluding cancelled and refunded orders) per customer. */
async function orderTotals(ids: string[]): Promise<Map<string, { count: number; spent: number }>> {
  const totals = new Map<string, { count: number; spent: number }>();
  if (!ids.length) return totals;
  const { data, error } = await supabase
    .from('orders')
    .select('customer_id, total_cents, status, payment_status')
    .in('customer_id', ids);
  if (error) throw error;
  for (const o of data ?? []) {
    const t = totals.get(o.customer_id) ?? { count: 0, spent: 0 };
    t.count++;
    if (o.status !== 'cancelled' && o.payment_status !== 'refunded') t.spent += o.total_cents;
    totals.set(o.customer_id, t);
  }
  return totals;
}

function toAdmin(r: Row, totals: Map<string, { count: number; spent: number }>): AdminCustomer {
  const t = totals.get(r['id'] as string);
  return {
    ...toProfile(r),
    isBlocked: r['is_blocked'] as boolean,
    lastLoginAt: (r['last_login_at'] as string | null) ?? null,
    updatedAt: r['updated_at'] as string,
    orderCount: t?.count ?? 0,
    totalSpentCents: t?.spent ?? 0,
  };
}

export async function listAdminCustomers(opts: { search?: string; blocked?: boolean; page: number }) {
  let req = supabase.from('customers').select(COLS, { count: 'exact' });
  const q = opts.search ? cleanSearch(opts.search) : '';
  if (q) req = req.or(`name.ilike.%${q}%,email.ilike.%${q}%,company.ilike.%${q}%,phone.ilike.%${q}%`);
  if (opts.blocked !== undefined) req = req.eq('is_blocked', opts.blocked);
  const from = (opts.page - 1) * PAGE_SIZE;
  const { data, count, error } = await req.order('created_at', { ascending: false }).range(from, from + PAGE_SIZE - 1);
  if (error) throw error;
  const rows = (data ?? []) as Row[];
  const totals = await orderTotals(rows.map((r) => r['id'] as string));
  return { items: rows.map((r) => toAdmin(r, totals)), total: count ?? 0, page: opts.page, pageSize: PAGE_SIZE };
}

export async function getAdminCustomer(id: string): Promise<AdminCustomer | null> {
  const { data, error } = await supabase.from('customers').select(COLS).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return toAdmin(data, await orderTotals([id]));
}

/** Staff edit: profile, blocked flag and an optional new password. */
export async function updateAdminCustomer(id: string, body: unknown): Promise<AdminCustomer> {
  const b = (body ?? {}) as Record<string, unknown>;
  let profile: ProfileInput;
  let password: string | null = null;
  try {
    profile = parseProfile(body);
    if (typeof b['password'] === 'string' && b['password'] !== '') password = parsePassword(b['password']);
  } catch (err) {
    if (err instanceof CustomerError) throw new AdminError(err.status, err.message, err.field);
    throw err;
  }
  const { data, error } = await supabase
    .from('customers')
    .update({
      name: profile.name,
      email: profile.email,
      phone: nullIfEmpty(profile.phone),
      company: nullIfEmpty(profile.company),
      is_blocked: b['isBlocked'] === true,
      ...(password ? { password_hash: hashPassword(password) } : {}),
    })
    .eq('id', id)
    .select('id')
    .maybeSingle();
  if (error) {
    if (error.code === '23505') throw new AdminError(409, 'Another customer already uses this email.', 'email');
    throw error;
  }
  if (!data) throw new AdminError(404, 'Customer not found.');
  return (await getAdminCustomer(id))!;
}
