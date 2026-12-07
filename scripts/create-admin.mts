/**
 * Create (or reset the password of) a backoffice account.
 *
 *   pnpm create-admin <email> "<name>" <password> [admin|viewer]
 *
 * Reads SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY from .env. Re-running for an existing email
 * updates its name, role and password and unblocks it.
 */
import { hashPassword, isStaffRole } from '../api/_auth.js';
import { supabase } from '../api/_supabase.js';

const [email, name, password, role = 'admin'] = process.argv.slice(2);

if (!email || !name || !password) {
  console.error('Usage: pnpm create-admin <email> "<name>" <password> [admin|viewer]');
  process.exit(1);
}
if (password.length < 10) {
  console.error('Password must be at least 10 characters.');
  process.exit(1);
}
if (!isStaffRole(role)) {
  console.error(`Role must be "admin" or "viewer" (got "${role}").`);
  process.exit(1);
}

const { data, error } = await supabase
  .from('staff_users')
  .upsert(
    { email: email.trim(), name: name.trim(), password_hash: hashPassword(password), role, is_blocked: false },
    { onConflict: 'email' },
  )
  .select('id, email, role')
  .single();

if (error) {
  console.error('Failed:', error.message);
  process.exit(1);
}
console.log(`✓ ${data.email} (${data.role}) — id ${data.id}`);
