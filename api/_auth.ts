import { createHmac, pbkdf2Sync, randomBytes, timingSafeEqual } from 'crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const JWT_SECRET = process.env['JWT_SECRET'];
if (!JWT_SECRET && process.env['VERCEL_ENV'] === 'production') {
  throw new Error('JWT_SECRET must be set in production');
}
const SECRET = JWT_SECRET ?? 'dev-jwt-secret-change-in-production';

/** Backoffice roles: 'admin' can change everything; 'viewer' is read-only (every GET, no writes). */
export type StaffRole = 'admin' | 'viewer';
export const STAFF_ROLES: readonly StaffRole[] = ['admin', 'viewer'];
export const isStaffRole = (v: unknown): v is StaffRole => STAFF_ROLES.includes(v as StaffRole);

export interface TokenPayload {
  sub: string;
  email: string;
  role: StaffRole;
  /** Expiry in epoch milliseconds (the front end reads this too). */
  exp: number;
}

const TOKEN_TTL_MS = 8 * 60 * 60 * 1000;

export function signToken(payload: Omit<TokenPayload, 'exp'>): string {
  return signJwt({ ...payload, exp: Date.now() + TOKEN_TTL_MS });
}

/** Staff token only: anything without a staff role (e.g. a customer token) is refused. */
export function verifyToken(token: string): TokenPayload | null {
  const p = verifyJwt(token);
  return p && isStaffRole(p['role']) && typeof p['sub'] === 'string' && p['aud'] === undefined
    ? (p as unknown as TokenPayload)
    : null;
}

// ── customer tokens ──
// Marked aud: "customer" and carry no staff role, so verifyToken() refuses them — and
// verifyCustomerToken() refuses staff tokens. A shopper account never opens the backoffice.

export interface CustomerTokenPayload {
  sub: string;
  email: string;
  aud: 'customer';
  exp: number;
}

const CUSTOMER_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function signCustomerToken(c: { id: string; email: string }): string {
  return signJwt({ sub: c.id, email: c.email, aud: 'customer', exp: Date.now() + CUSTOMER_TOKEN_TTL_MS });
}

export function verifyCustomerToken(token: string): CustomerTokenPayload | null {
  const p = verifyJwt(token);
  return p && p['aud'] === 'customer' && typeof p['sub'] === 'string' ? (p as unknown as CustomerTokenPayload) : null;
}

/** The request's Bearer token, if it sent one. */
export function bearer(req: VercelRequest): string | null {
  const auth = req.headers['authorization'];
  return typeof auth === 'string' && auth.startsWith('Bearer ') ? auth.slice(7) : null;
}

// ── HS256 primitives ──

function signJwt(full: { exp: number } & Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = createHmac('sha256', SECRET).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

/** Signature and expiry only — callers decide what kind of token they accept. */
function verifyJwt(token: string): Record<string, unknown> | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expected = createHmac('sha256', SECRET).update(`${header}.${body}`).digest('base64url');
    const sigBuf = Buffer.from(sig, 'base64url');
    const expBuf = Buffer.from(expected, 'base64url');
    if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) return null;
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString()) as Record<string, unknown>;
    if (typeof payload['exp'] !== 'number' || Date.now() > payload['exp']) return null;
    return payload;
  } catch {
    return null;
  }
}

export function hashPassword(password: string): string {
  const salt = randomBytes(32).toString('hex');
  const hash = pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, hash] = parts;
  try {
    const derived = pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
    if (derived.length !== hash.length) return false;
    return timingSafeEqual(Buffer.from(derived, 'hex'), Buffer.from(hash, 'hex'));
  } catch {
    return false;
  }
}

/** Any signed-in backoffice user — admin or read-only viewer. Writes are gated separately in api/admin.ts. */
export function requireStaff(req: VercelRequest, res: VercelResponse): TokenPayload | null {
  const auth = req.headers['authorization'];
  if (typeof auth !== 'string' || !auth.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized' });
    return null;
  }
  const payload = verifyToken(auth.slice(7));
  if (!payload || !isStaffRole(payload.role)) {
    res.status(401).json({ error: 'Session expired' });
    return null;
  }
  return payload;
}
