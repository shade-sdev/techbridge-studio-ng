// Backoffice categories: list (with product counts), create, update, delete, reorder.
// Deleting a category leaves its products in place, uncategorised (FK is ON DELETE SET NULL).
// Shapes mirror src/app/shared/models/admin.models.ts.
import { supabase } from './_supabase.js';
import { AdminError, isUuid, slugify } from './_admin-products.js';

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** Material Symbols ligature names: lowercase words joined by underscores. */
const ICON = /^[a-z0-9]+(_[a-z0-9]+)*$/;

export interface CategoryInput {
  name: string;
  slug: string;
  description: string;
  icon: string;
}

export interface AdminCategory extends CategoryInput {
  id: string;
  sortOrder: number;
  productCount: number;
}

type Row = Record<string, unknown>;

function toCategory(r: Row): AdminCategory {
  const count = (r['products'] as { count: number }[] | null)?.[0]?.count ?? 0;
  return {
    id: r['id'] as string,
    name: r['name'] as string,
    slug: r['slug'] as string,
    description: (r['description'] as string) ?? '',
    icon: (r['icon'] as string) ?? 'category',
    sortOrder: (r['sort_order'] as number) ?? 0,
    productCount: count,
  };
}

const COLS = 'id, name, slug, description, icon, sort_order, products(count)';

export async function listAdminCategories(): Promise<AdminCategory[]> {
  const { data, error } = await supabase.from('categories').select(COLS).order('sort_order').order('name');
  if (error) throw error;
  return (data ?? []).map((r) => toCategory(r as Row));
}

export async function getAdminCategory(id: string): Promise<AdminCategory | null> {
  const { data, error } = await supabase.from('categories').select(COLS).eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? toCategory(data as Row) : null;
}

export function parseCategoryInput(body: unknown): CategoryInput {
  const b = (body ?? {}) as Record<string, unknown>;
  const str = (k: string) => (typeof b[k] === 'string' ? (b[k] as string).trim() : '');

  const name = str('name');
  if (!name) throw new AdminError(400, 'Name is required.', 'name');
  if (name.length > 60) throw new AdminError(400, 'Name must be 60 characters or fewer.', 'name');

  const slug = str('slug').toLowerCase() || slugify(name).slice(0, 60).replace(/-+$/, '');
  if (!SLUG.test(slug) || slug.length > 60) {
    throw new AdminError(400, 'Use lowercase letters, numbers and single hyphens.', 'slug');
  }

  const description = str('description');
  if (description.length > 200) throw new AdminError(400, 'Description must be 200 characters or fewer.', 'description');

  const icon = str('icon') || 'category';
  if (!ICON.test(icon) || icon.length > 40) throw new AdminError(400, 'Choose an icon.', 'icon');

  return { name, slug, description, icon };
}

function mapWriteError(error: { code?: string; message: string }): never {
  if (error.code === '23505') throw new AdminError(409, 'Another category already uses this URL slug.', 'slug');
  if (error.code === '23514') throw new AdminError(400, 'Use lowercase letters, numbers and single hyphens.', 'slug');
  throw error;
}

export async function createCategory(input: CategoryInput): Promise<AdminCategory> {
  // New categories go to the end of the list.
  const { data: last } = await supabase
    .from('categories')
    .select('sort_order')
    .order('sort_order', { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data, error } = await supabase
    .from('categories')
    .insert({ ...input, sort_order: ((last?.sort_order as number | undefined) ?? -1) + 1 })
    .select('id')
    .single();
  if (error) mapWriteError(error);
  return (await getAdminCategory(data.id as string))!;
}

export async function updateCategory(id: string, input: CategoryInput): Promise<AdminCategory> {
  const { data, error } = await supabase.from('categories').update(input).eq('id', id).select('id');
  if (error) mapWriteError(error);
  if (!data?.length) throw new AdminError(404, 'Category not found.');
  return (await getAdminCategory(id))!;
}

/** Returns how many products were left uncategorised. */
export async function deleteCategory(id: string): Promise<{ uncategorized: number }> {
  const existing = await getAdminCategory(id);
  if (!existing) throw new AdminError(404, 'Category not found.');
  const { error } = await supabase.from('categories').delete().eq('id', id);
  if (error) throw error;
  return { uncategorized: existing.productCount };
}

export async function reorderCategories(body: unknown): Promise<AdminCategory[]> {
  const ids = (body as { ids?: unknown } | undefined)?.ids;
  if (!Array.isArray(ids) || !ids.every(isUuid) || new Set(ids).size !== ids.length) {
    throw new AdminError(400, 'Invalid category order.');
  }
  const current = await listAdminCategories();
  const known = new Set(current.map((c) => c.id));
  if (ids.length !== known.size || !ids.every((id) => known.has(id))) {
    throw new AdminError(409, 'The categories changed in the meantime. Refresh and try again.');
  }
  const { error } = await supabase.rpc('admin_reorder_categories', { p_ids: ids });
  if (error) throw error;
  return listAdminCategories();
}
