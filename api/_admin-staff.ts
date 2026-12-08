// Backoffice accounts (/api/admin/staff). Admin-only, including reads: the list holds staff emails.
import { supabase } from './_supabase.js';
import { AdminError } from './_admin-products.js';
import { hashPassword, isStaffRole, type StaffRole } from './_auth.js';

export interface StaffMember {
  id: string;
  email: string;
  name: string;
  role: StaffRole;
  isBlocked: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StaffInput {
  name: string;
  email: string;
  role: StaffRole;
  isBlocked: boolean;
  /** Required when creating; when editing, blank keeps the current password. */
  password: string | null;
}

const COLS = 'id, email, name, role, is_blocked, created_at, updated_at';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD = 10;

type Row = { id: string; email: string; name: string; role: StaffRole; is_blocked: boolean; created_at: string; updated_at: string };

const toStaff = (r: Row): StaffMember => ({
  id: r.id,
  email: r.email,
  name: r.name,
  role: r.role,
  isBlocked: r.is_blocked,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export async function listStaff(): Promise<StaffMember[]> {
  const { data, error } = await supabase.from('staff_users').select(COLS).order('name');
  if (error) throw error;
  return (data ?? []).map((r) => toStaff(r as Row));
}

export async function getStaff(id: string): Promise<StaffMember | null> {
  const { data, error } = await supabase.from('staff_users').select(COLS).eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? toStaff(data as Row) : null;
}

export function parseStaffInput(body: unknown, { creating }: { creating: boolean }): StaffInput {
  const b = (body ?? {}) as Record<string, unknown>;
  const str = (k: string) => (typeof b[k] === 'string' ? (b[k] as string).trim() : '');

  const name = str('name');
  if (!name) throw new AdminError(400, 'Enter a name.', 'name');
  if (name.length > 80) throw new AdminError(400, 'Keep the name under 80 characters.', 'name');

  const email = str('email').toLowerCase();
  if (!EMAIL.test(email) || email.length > 254) throw new AdminError(400, 'Enter a valid email address.', 'email');

  if (!isStaffRole(b['role'])) throw new AdminError(400, 'Choose a role.', 'role');

  // Passwords are not trimmed: spaces are allowed and count.
  const password = typeof b['password'] === 'string' && b['password'] !== '' ? (b['password'] as string) : null;
  if (creating && !password) throw new AdminError(400, 'Set a password.', 'password');
  if (password && password.length < MIN_PASSWORD) {
    throw new AdminError(400, `Use at least ${MIN_PASSWORD} characters.`, 'password');
  }
  if (password && password.length > 200) throw new AdminError(400, 'Keep the password under 200 characters.', 'password');

  return { name, email, role: b['role'], isBlocked: b['isBlocked'] === true, password };
}

function mapWriteError(error: { code?: string; message: string }): never {
  if (error.code === '23505') throw new AdminError(409, 'Another account already uses this email.', 'email');
  throw error;
}

/** Active admins other than `exceptId` — there must always be at least one who can sign in and manage. */
async function otherActiveAdmins(exceptId: string): Promise<number> {
  const { count, error } = await supabase
    .from('staff_users')
    .select('id', { count: 'exact', head: true })
    .eq('role', 'admin')
    .eq('is_blocked', false)
    .neq('id', exceptId);
  if (error) throw error;
  return count ?? 0;
}

export async function createStaff(input: StaffInput): Promise<StaffMember> {
  const { data, error } = await supabase
    .from('staff_users')
    .insert({
      name: input.name,
      email: input.email,
      role: input.role,
      is_blocked: input.isBlocked,
      password_hash: hashPassword(input.password!),
    })
    .select(COLS)
    .single();
  if (error) mapWriteError(error);
  return toStaff(data as Row);
}

export async function updateStaff(id: string, input: StaffInput, callerId: string): Promise<StaffMember> {
  const current = await getStaff(id);
  if (!current) throw new AdminError(404, 'Account not found.');

  const losesAdmin = current.role === 'admin' && !current.isBlocked && (input.role !== 'admin' || input.isBlocked);
  if (losesAdmin) {
    // You can't lock yourself out, and the store can't be left without an admin.
    if (id === callerId) {
      throw new AdminError(400, "You can't remove your own admin access or block yourself.", input.isBlocked ? 'isBlocked' : 'role');
    }
    if ((await otherActiveAdmins(id)) === 0) {
      throw new AdminError(409, 'This is the only active admin. Make someone else an admin first.', 'role');
    }
  }

  const { data, error } = await supabase
    .from('staff_users')
    .update({
      name: input.name,
      email: input.email,
      role: input.role,
      is_blocked: input.isBlocked,
      ...(input.password ? { password_hash: hashPassword(input.password) } : {}),
    })
    .eq('id', id)
    .select(COLS)
    .maybeSingle();
  if (error) mapWriteError(error);
  if (!data) throw new AdminError(404, 'Account not found.');
  return toStaff(data as Row);
}

export async function deleteStaff(id: string, callerId: string): Promise<void> {
  if (id === callerId) throw new AdminError(400, "You can't delete your own account.");
  const current = await getStaff(id);
  if (!current) throw new AdminError(404, 'Account not found.');
  if (current.role === 'admin' && !current.isBlocked && (await otherActiveAdmins(id)) === 0) {
    throw new AdminError(409, 'This is the only active admin. Make someone else an admin first.');
  }
  // Nothing else references staff_users, so there's nothing to cascade.
  const { error } = await supabase.from('staff_users').delete().eq('id', id);
  if (error) throw error;
}
