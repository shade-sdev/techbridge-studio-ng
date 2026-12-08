import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env['SUPABASE_URL'];
const SERVICE_KEY = process.env['SUPABASE_SERVICE_ROLE_KEY'];

if (!SUPABASE_URL || !SERVICE_KEY) {
  throw new Error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set');
}

// Service-role key bypasses RLS — used server-side only, never sent to the browser.
export const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false },
});

// ── Domain types (mirror src/app/shared/models/*.ts) ─────────────────────────

export type ProductStatus = 'draft' | 'active' | 'archived';

export interface ProductSpec {
  label: string;
  value: string;
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  description: string;
  icon: string;
  imageUrl: string | null;
  sortOrder: number;
}

export interface StaffUser {
  id: string;
  email: string;
  name: string;
  role: string;
  isBlocked: boolean;
  passwordHash: string;
}

// ── Row → API transforms (snake_case DB → camelCase JSON) ────────────────────

export const CATEGORY_COLS = 'id, slug, name, description, icon, image_url, sort_order';

export function transformCategory(row: Record<string, unknown>): Category {
  return {
    id: row['id'] as string,
    slug: row['slug'] as string,
    name: row['name'] as string,
    description: (row['description'] as string) ?? '',
    icon: (row['icon'] as string) ?? 'category',
    imageUrl: (row['image_url'] as string | null) ?? null,
    sortOrder: (row['sort_order'] as number) ?? 0,
  };
}

// ── Queries ──────────────────────────────────────────────────────────────────

export async function getStaffByEmail(email: string): Promise<StaffUser | null> {
  const { data, error } = await supabase
    .from('staff_users')
    .select('id, email, name, role, is_blocked, password_hash')
    .eq('email', email.trim())
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    id: data.id,
    email: data.email,
    name: data.name,
    role: data.role,
    isBlocked: data.is_blocked,
    passwordHash: data.password_hash,
  };
}

export async function getCategories(): Promise<Category[]> {
  const { data, error } = await supabase
    .from('categories')
    .select(CATEGORY_COLS)
    .order('sort_order')
    .order('name');
  if (error) throw error;
  return (data ?? []).map(transformCategory);
}

/**
 * PostgREST/Postgres errors meaning the database is older than this code: a function (PGRST202),
 * table (PGRST205/42P01) or column (42703/PGRST204) it uses doesn't exist — a migration hasn't been run.
 */
export function isMissingSchema(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === 'string' && ['PGRST202', 'PGRST204', 'PGRST205', '42P01', '42703'].includes(code);
}
