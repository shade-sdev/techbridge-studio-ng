// Backoffice product management: list / read / validate / save (admin_save_product, migration 004).
// Shapes mirror src/app/shared/models/admin.models.ts.
import { supabase, type ProductSpec, type ProductStatus } from './_supabase.js';
import { parseOptions, type ProductImage, type ProductOption } from './_catalog.js';

/** A problem with the request the admin can fix (4xx), as opposed to a server fault. */
export class AdminError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly field?: string,
  ) {
    super(message);
  }
}

export const PRODUCT_STATUSES: readonly ProductStatus[] = ['draft', 'active', 'archived'];
export const STOCK_STATES = ['in', 'low', 'out'] as const;
export type StockStateFilter = (typeof STOCK_STATES)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

export const PAGE_SIZE = 25;

export interface AdminProductRow {
  id: string;
  sku: string;
  slug: string;
  name: string;
  status: ProductStatus;
  priceCents: number | null;
  stock: number;
  lowStockThreshold: number;
  isFeatured: boolean;
  image: ProductImage | null;
  category: { name: string; icon: string } | null;
  updatedAt: string;
}

export interface AdminProduct {
  id: string;
  sku: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  categoryId: string | null;
  priceCents: number | null;
  compareAtCents: number | null;
  stock: number;
  lowStockThreshold: number;
  status: ProductStatus;
  isFeatured: boolean;
  badge: string | null;
  specs: ProductSpec[];
  options: ProductOption[];
  images: ProductImage[];
  updatedAt: string;
}

type Row = Record<string, unknown>;

function sortedImages(row: Row): ProductImage[] {
  const imgs = (row['images'] as { url: string; alt: string; sort_order: number }[] | null) ?? [];
  return [...imgs].sort((a, b) => a.sort_order - b.sort_order).map(({ url, alt }) => ({ url, alt }));
}

/** Same sanitising as the storefront search: strip PostgREST filter / ILIKE metacharacters. */
function cleanSearch(q: string): string {
  return q.replace(/[,()*%\\:"']/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}

// ── list ─────────────────────────────────────────────────────────────────────

export async function listAdminProducts(q: {
  search?: string;
  status?: ProductStatus;
  stock?: StockStateFilter;
  /** A category id, or 'none' for uncategorised products. */
  categoryId?: string;
  page: number;
}): Promise<{ items: AdminProductRow[]; total: number; page: number; pageSize: number }> {
  let req = supabase
    .from('products')
    .select(
      `id, sku, slug, name, status, price_cents, stock, low_stock_threshold, is_featured, updated_at,
       category:categories(name, icon), images:product_images(url, alt, sort_order)`,
      { count: 'exact' },
    );

  const search = q.search ? cleanSearch(q.search) : '';
  if (search) req = req.or(`name.ilike.%${search}%,sku.ilike.%${search}%`);
  if (q.status) req = req.eq('status', q.status);
  if (q.stock) req = req.eq('stock_state', q.stock);
  if (q.categoryId === 'none') req = req.is('category_id', null);
  else if (q.categoryId) req = req.eq('category_id', q.categoryId);

  const from = (q.page - 1) * PAGE_SIZE;
  const { data, error, count } = await req.order('name').range(from, from + PAGE_SIZE - 1);
  if (error) throw error;

  return {
    items: (data ?? []).map((r: Row) => ({
      id: r['id'] as string,
      sku: r['sku'] as string,
      slug: r['slug'] as string,
      name: r['name'] as string,
      status: r['status'] as ProductStatus,
      priceCents: (r['price_cents'] as number | null) ?? null,
      stock: r['stock'] as number,
      lowStockThreshold: r['low_stock_threshold'] as number,
      isFeatured: r['is_featured'] as boolean,
      image: sortedImages(r)[0] ?? null,
      category: (r['category'] as AdminProductRow['category']) ?? null,
      updatedAt: r['updated_at'] as string,
    })),
    total: count ?? 0,
    page: q.page,
    pageSize: PAGE_SIZE,
  };
}

// ── read ─────────────────────────────────────────────────────────────────────

export async function getAdminProduct(id: string): Promise<AdminProduct | null> {
  const { data: r, error } = await supabase
    .from('products')
    .select(
      `id, sku, slug, name, tagline, description, category_id, price_cents, compare_at_cents, stock,
       low_stock_threshold, status, is_featured, badge, specs, options, updated_at,
       images:product_images(url, alt, sort_order)`,
    )
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!r) return null;
  const specs = Array.isArray(r.specs) ? (r.specs as ProductSpec[]) : [];
  return {
    id: r.id,
    sku: r.sku,
    slug: r.slug,
    name: r.name,
    tagline: r.tagline ?? '',
    description: r.description ?? '',
    categoryId: r.category_id ?? null,
    priceCents: r.price_cents ?? null,
    compareAtCents: r.compare_at_cents ?? null,
    stock: r.stock,
    lowStockThreshold: r.low_stock_threshold,
    status: r.status,
    isFeatured: r.is_featured,
    badge: r.badge ?? null,
    specs: specs.filter((s) => typeof s?.label === 'string' && typeof s?.value === 'string'),
    options: parseOptions(r.options),
    images: sortedImages(r as Row),
    updatedAt: r.updated_at,
  };
}

// ── validate ─────────────────────────────────────────────────────────────────

const SKU_RE = /^[A-Z0-9][A-Z0-9._-]{0,39}$/;
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MAX_CENTS = 100_000_000; // $1,000,000

function text(v: unknown, field: string, label: string, { required = false, max = 200 } = {}): string {
  const s = typeof v === 'string' ? v.trim() : '';
  if (required && !s) throw new AdminError(400, `${label} is required.`, field);
  if (s.length > max) throw new AdminError(400, `${label} must be ${max} characters or fewer.`, field);
  return s;
}

function int(v: unknown, field: string, label: string, min: number, max: number): number {
  if (!Number.isInteger(v) || (v as number) < min || (v as number) > max) {
    throw new AdminError(400, `${label} is invalid.`, field);
  }
  return v as number;
}

export function slugify(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}

/** Public URL prefix of the product-images bucket. Images must live there (no hot-linking arbitrary hosts). */
function imagePrefix(): string {
  return `${process.env['SUPABASE_URL']!.replace(/\/$/, '')}/storage/v1/object/public/product-images/`;
}

export type ProductInput = Omit<AdminProduct, 'id' | 'updatedAt'>;

export function parseProductInput(body: unknown): ProductInput {
  const b = (body ?? {}) as Record<string, unknown>;

  const name = text(b['name'], 'name', 'Product name', { required: true, max: 160 });
  const sku = text(b['sku'], 'sku', 'SKU', { required: true, max: 40 }).toUpperCase();
  if (!SKU_RE.test(sku)) {
    throw new AdminError(400, 'SKU may only contain letters, numbers, dots, dashes and underscores.', 'sku');
  }
  const slug = text(b['slug'], 'slug', 'URL slug', { max: 80 }) || slugify(name);
  if (!SLUG_RE.test(slug)) {
    throw new AdminError(400, 'URL slug may only contain lowercase letters, numbers and single dashes.', 'slug');
  }

  const categoryId = b['categoryId'] == null || b['categoryId'] === '' ? null : b['categoryId'];
  if (categoryId !== null && !isUuid(categoryId)) throw new AdminError(400, 'Category is invalid.', 'categoryId');

  const priceCents =
    b['priceCents'] == null || b['priceCents'] === ''
      ? null
      : int(b['priceCents'], 'priceCents', 'Price', 0, MAX_CENTS);
  const compareAtCents =
    b['compareAtCents'] == null ? null : int(b['compareAtCents'], 'compareAtCents', 'Compare-at price', 0, MAX_CENTS);
  if (compareAtCents !== null && priceCents === null) {
    throw new AdminError(400, 'Enter a price before setting a compare-at price.', 'compareAtCents');
  }
  if (compareAtCents !== null && priceCents !== null && compareAtCents <= priceCents) {
    throw new AdminError(400, 'Compare-at price must be higher than the price.', 'compareAtCents');
  }

  const status = b['status'] as ProductStatus;
  if (!PRODUCT_STATUSES.includes(status)) throw new AdminError(400, 'Status is invalid.', 'status');

  const specsRaw = Array.isArray(b['specs']) ? b['specs'] : [];
  if (specsRaw.length > 30) throw new AdminError(400, 'Up to 30 specifications.', 'specs');
  const specs = specsRaw.map((s, i) => {
    const o = (s ?? {}) as Record<string, unknown>;
    return {
      label: text(o['label'], 'specs', `Specification ${i + 1} name`, { required: true, max: 60 }),
      value: text(o['value'], 'specs', `Specification ${i + 1} value`, { required: true, max: 300 }),
    };
  });

  const optionsRaw = Array.isArray(b['options']) ? b['options'] : [];
  if (optionsRaw.length > 10) throw new AdminError(400, 'Up to 10 options.', 'options');
  const optionNames = new Set<string>();
  const options = optionsRaw.map((o, i) => {
    const r = (o ?? {}) as Record<string, unknown>;
    const optName = text(r['name'], 'options', `Option ${i + 1} name`, { required: true, max: 60 });
    if (optionNames.has(optName.toLowerCase())) throw new AdminError(400, `Option "${optName}" is listed twice.`, 'options');
    optionNames.add(optName.toLowerCase());
    const valuesRaw = Array.isArray(r['values']) ? r['values'] : [];
    if (valuesRaw.length < 1 || valuesRaw.length > 20) {
      throw new AdminError(400, `Option "${optName}" needs between 1 and 20 choices.`, 'options');
    }
    const labels = new Set<string>();
    const values = valuesRaw.map((v, j) => {
      const vr = (v ?? {}) as Record<string, unknown>;
      const label = text(vr['label'], 'options', `"${optName}" choice ${j + 1}`, { required: true, max: 120 });
      if (labels.has(label.toLowerCase())) throw new AdminError(400, `"${optName}" has the choice "${label}" twice.`, 'options');
      labels.add(label.toLowerCase());
      return { label, priceDeltaCents: int(vr['priceDeltaCents'], 'options', `"${label}" price change`, -MAX_CENTS, MAX_CENTS) };
    });
    return { name: optName, values };
  });

  const imagesRaw = Array.isArray(b['images']) ? b['images'] : [];
  if (imagesRaw.length > 10) throw new AdminError(400, 'Up to 10 images.', 'images');
  const prefix = imagePrefix();
  const images = imagesRaw.map((im, i) => {
    const r = (im ?? {}) as Record<string, unknown>;
    const url = typeof r['url'] === 'string' ? r['url'] : '';
    if (!url.startsWith(prefix) || url.length > 500) throw new AdminError(400, `Image ${i + 1} is invalid.`, 'images');
    return { url, alt: text(r['alt'], 'images', `Image ${i + 1} description`, { max: 200 }) };
  });

  return {
    sku,
    slug,
    name,
    tagline: text(b['tagline'], 'tagline', 'Short summary', { max: 200 }),
    description: text(b['description'], 'description', 'Description', { max: 5000 }),
    categoryId: categoryId as string | null,
    priceCents,
    compareAtCents,
    stock: int(b['stock'], 'stock', 'Stock', 0, 1_000_000),
    lowStockThreshold: int(b['lowStockThreshold'], 'lowStockThreshold', 'Low-stock alert', 0, 100_000),
    status,
    isFeatured: b['isFeatured'] === true,
    badge: text(b['badge'], 'badge', 'Badge', { max: 24 }) || null,
    specs,
    options,
    images,
  };
}

// ── save ─────────────────────────────────────────────────────────────────────

/** Insert (id = null) or update. Returns the product id. Photos dropped from the product are deleted from Storage. */
export async function saveProduct(id: string | null, input: ProductInput): Promise<string> {
  const before = id ? await imageUrls(id) : [];
  const { data, error } = await supabase.rpc('admin_save_product', { p_id: id, p: input });
  if (error) {
    if (error.message === 'NOT_FOUND') throw new AdminError(404, 'Product not found.');
    if (error.code === '23505') {
      // unique_violation — which constraint tells us which field
      if (error.message.includes('sku')) throw new AdminError(409, 'Another product already uses this SKU.', 'sku');
      if (error.message.includes('slug')) throw new AdminError(409, 'Another product already uses this URL slug.', 'slug');
    }
    if (error.code === '23503') throw new AdminError(400, 'Category not found.', 'categoryId');
    throw error;
  }
  const kept = new Set(input.images.map((i) => i.url));
  await deleteUnusedImages(before.filter((u) => !kept.has(u)));
  return data as string;
}

/**
 * Deletes a product for good. Its images rows cascade and their files are removed from the bucket;
 * past orders keep their own copy of the line (sku, name, price) with product_id set to null.
 */
export async function deleteProduct(id: string): Promise<void> {
  const urls = await imageUrls(id);
  const { data, error } = await supabase.from('products').delete().eq('id', id).select('id');
  if (error) throw error;
  if (!data?.length) throw new AdminError(404, 'Product not found.');
  await deleteUnusedImages(urls);
}

async function imageUrls(productId: string): Promise<string[]> {
  const { data, error } = await supabase.from('product_images').select('url').eq('product_id', productId);
  if (error) throw error;
  return (data ?? []).map((r) => r.url as string);
}

/**
 * Removes bucket files no product references any more. Best effort: the product is already saved,
 * so a Storage hiccup only leaves an orphaned file behind rather than failing the request.
 */
async function deleteUnusedImages(urls: string[]): Promise<void> {
  if (!urls.length) return;
  const { data: stillUsed } = await supabase.from('product_images').select('url').in('url', urls);
  const used = new Set((stillUsed ?? []).map((r) => r.url as string));
  const prefix = imagePrefix();
  const paths = urls.filter((u) => !used.has(u) && u.startsWith(prefix)).map((u) => u.slice(prefix.length));
  if (!paths.length) return;
  const { error } = await supabase.storage.from('product-images').remove(paths);
  if (error) console.warn('Could not delete product images', paths, error.message);
}

/**
 * Deletes uploads no product references, e.g. photos added in the editor and then never saved.
 * Only touches files older than `minAgeHours` so an editor session still in progress keeps its uploads.
 */
export async function cleanupOrphanImages(
  { minAgeHours = 24, dryRun = false } = {},
): Promise<{ checked: number; orphans: number; removed: number }> {
  const cutoff = Date.now() - minAgeHours * 3_600_000;
  const bucket = supabase.storage.from('product-images');
  const candidates: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await bucket.list('products', { limit: 1000, offset, sortBy: { column: 'created_at', order: 'asc' } });
    if (error) throw error;
    for (const f of data ?? []) {
      if (f.id && f.created_at && Date.parse(f.created_at) < cutoff) candidates.push(`products/${f.name}`);
    }
    if (!data || data.length < 1000) break;
  }

  const prefix = imagePrefix();
  const used = new Set<string>();
  for (let i = 0; i < candidates.length; i += 200) {
    const urls = candidates.slice(i, i + 200).map((p) => prefix + p);
    const { data, error } = await supabase.from('product_images').select('url').in('url', urls);
    if (error) throw error;
    for (const r of data ?? []) used.add((r.url as string).slice(prefix.length));
  }

  const orphans = candidates.filter((p) => !used.has(p));
  if (dryRun) return { checked: candidates.length, orphans: orphans.length, removed: 0 };
  for (let i = 0; i < orphans.length; i += 100) {
    const { error } = await bucket.remove(orphans.slice(i, i + 100));
    if (error) throw error;
  }
  return { checked: candidates.length, orphans: orphans.length, removed: orphans.length };
}

export async function adjustStock(id: string, delta: number): Promise<number> {
  const { data, error } = await supabase.rpc('adjust_stock', { p_product_id: id, p_delta: delta });
  if (error) {
    if (error.message === 'NOT_FOUND') throw new AdminError(404, 'Product not found.');
    if (error.message === 'NEGATIVE_STOCK') throw new AdminError(409, 'Stock can’t go below zero.');
    throw error;
  }
  return data as number;
}
