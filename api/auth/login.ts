import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getStaffByEmail } from '../_supabase.js';
import { verifyPassword, signToken, isStaffRole } from '../_auth.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { email, password } = (req.body ?? {}) as { email?: unknown; password?: unknown };
  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
    return res.status(400).json({ error: 'Email and password required' });
  }

  const user = await getStaffByEmail(email);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  if (user.isBlocked) {
    return res.status(403).json({ error: 'This account is blocked' });
  }
  // A token with an unknown role would be rejected by every admin request — refuse up front instead
  if (!isStaffRole(user.role)) {
    return res.status(403).json({ error: 'This account has no backoffice access' });
  }

  const token = signToken({ sub: user.id, email: user.email, role: user.role });
  return res.status(200).json({
    token,
    user: { id: user.id, email: user.email, name: user.name, role: user.role },
  });
}
