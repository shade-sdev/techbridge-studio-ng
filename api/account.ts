// Customer accounts — one serverless function for every /api/account/* route
// (vercel.json rewrites "/api/account/:path*" → "/api/account?path=:path*", same as admin.ts).
//
//   POST   register          { name, email, password, phone?, company? } → { token, customer }
//   POST   login             { email, password }                         → { token, customer }
//   GET    me                                                            → profile
//   PUT    me                { name, email, phone, company }             → profile
//   DELETE me                { password }                                → 204 (orders are kept)
//   PUT    password          { currentPassword, newPassword }            → 204
//   GET    orders                                                        → the customer's orders
//   GET    orders/:id                                                    → one of them
//   GET    orders/:id/receipt                                            → receipt / invoice PDF
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { bearer, hashPassword, signCustomerToken, verifyCustomerToken, verifyPassword } from './_auth.js';
import { isUuid } from './_admin-products.js';
import { isMissingSchema } from './_supabase.js';
import { sendReceipt } from './_receipt-response.js';
import {
  CustomerError,
  deleteCustomer,
  getCustomerAuth,
  getCustomerByEmail,
  getCustomerOrder,
  getProfile,
  listCustomerOrders,
  parsePassword,
  parseProfile,
  registerCustomer,
  setPassword,
  touchLogin,
  updateProfile,
} from './_customers.js';

/** Checked against when the email is unknown, so a wrong email takes as long as a wrong password. */
const DUMMY_HASH = hashPassword('timing-equaliser');

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const pathParam = req.query['path'];
  const raw = Array.isArray(pathParam) ? pathParam.join('/') : (pathParam ?? '');
  const [resource, id, sub] = raw.split('/').filter(Boolean);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');

  try {
    if (resource === 'register') return await handleRegister(req, res);
    if (resource === 'login') return await handleLogin(req, res);

    const customerId = await requireCustomer(req, res);
    if (!customerId) return;

    switch (resource) {
      case 'me':
        return await handleMe(req, res, customerId);
      case 'password':
        return await handlePassword(req, res, customerId);
      case 'orders':
        return await handleOrders(req, res, customerId, id, sub);
      default:
        return res.status(404).json({ error: 'Not found' });
    }
  } catch (err) {
    if (err instanceof CustomerError) return res.status(err.status).json({ error: err.message, field: err.field ?? null });
    if (isMissingSchema(err)) {
      console.error('Database schema is behind — run the latest supabase/migrations:', (err as { message?: string }).message);
      return res.status(503).json({ error: 'Accounts are not available yet. Please check out as a guest for now.' });
    }
    throw err;
  }
}

/**
 * A valid customer token whose account still exists and isn't blocked — checked against the
 * database each time, so blocking or deleting an account signs that person out at once.
 */
async function requireCustomer(req: VercelRequest, res: VercelResponse): Promise<string | null> {
  const token = bearer(req);
  const payload = token ? verifyCustomerToken(token) : null;
  const account = payload ? await getCustomerAuth(payload.sub) : null;
  if (!payload || !account || account.isBlocked) {
    res.status(401).json({ error: 'Please sign in again.' });
    return null;
  }
  return payload.sub;
}

async function handleRegister(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const b = (req.body ?? {}) as Record<string, unknown>;
  const profile = parseProfile(b);
  const password = parsePassword(b['password']);
  const customer = await registerCustomer(profile, password);
  return res.status(201).json({ token: signCustomerToken(customer), customer });
}

async function handleLogin(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const { email, password } = (req.body ?? {}) as { email?: unknown; password?: unknown };
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
    return res.status(400).json({ error: 'Enter your email and password.' });
  }
  const found = await getCustomerByEmail(email);
  // Same message whether the email or the password is wrong, so it doesn't reveal who has an account.
  const ok = verifyPassword(password, found?.passwordHash ?? DUMMY_HASH);
  if (!found || !ok) {
    return res.status(401).json({ error: 'That email and password don’t match an account.' });
  }
  if (found.isBlocked) {
    return res.status(403).json({ error: 'This account has been suspended. Please contact us.' });
  }
  await touchLogin(found.id);
  const { isBlocked: _b, passwordHash: _h, ...customer } = found;
  return res.status(200).json({ token: signCustomerToken(customer), customer });
}

async function handleMe(req: VercelRequest, res: VercelResponse, customerId: string) {
  if (req.method === 'GET') {
    const profile = await getProfile(customerId);
    return profile ? res.status(200).json(profile) : res.status(401).json({ error: 'Please sign in again.' });
  }
  if (req.method === 'PUT') return res.status(200).json(await updateProfile(customerId, parseProfile(req.body)));
  if (req.method === 'DELETE') {
    await requireCurrentPassword(customerId, (req.body as Record<string, unknown> | undefined)?.['password'], 'password');
    await deleteCustomer(customerId);
    return res.status(204).end();
  }
  return res.status(405).json({ error: 'Method not allowed' });
}

async function handlePassword(req: VercelRequest, res: VercelResponse, customerId: string) {
  if (req.method !== 'PUT') return res.status(405).json({ error: 'Method not allowed' });
  const b = (req.body ?? {}) as Record<string, unknown>;
  await requireCurrentPassword(customerId, b['currentPassword'], 'currentPassword');
  await setPassword(customerId, parsePassword(b['newPassword'], 'newPassword'));
  return res.status(204).end();
}

async function requireCurrentPassword(customerId: string, given: unknown, field: string): Promise<void> {
  const account = await getCustomerAuth(customerId);
  if (!account || typeof given !== 'string' || !verifyPassword(given, account.passwordHash)) {
    throw new CustomerError(400, field === 'currentPassword' ? 'Your current password isn’t right.' : 'That password isn’t right.', field);
  }
}

async function handleOrders(req: VercelRequest, res: VercelResponse, customerId: string, id?: string, sub?: string) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  if (!id) return res.status(200).json(await listCustomerOrders(customerId));
  if (!isUuid(id)) return res.status(404).json({ error: 'Order not found' });
  if (sub === 'receipt') return sendReceipt(res, id, customerId);
  if (sub) return res.status(404).json({ error: 'Not found' });
  const order = await getCustomerOrder(customerId, id);
  return order ? res.status(200).json(order) : res.status(404).json({ error: 'Order not found' });
}
