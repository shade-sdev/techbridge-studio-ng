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
  const full: TokenPayload = { ...payload, exp: Date.now() + TOKEN_TTL_MS };
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = createHmac('sha256', SECRET).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expected = createHmac('sha256', SECRET).update(`${header}.${body}`).digest('base64url');
    const sigBuf = Buffer.from(sig, 'base64url');
    const expBuf = Buffer.from(expected, 'base64url');
    if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) return null;
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString()) as TokenPayload;
    if (Date.now() > payload.exp) return null;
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
