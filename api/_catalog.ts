// Storefront catalogue queries + row → JSON transforms. Only active products, only shopper-safe fields.
// Shapes mirror src/app/shared/models/catalog.models.ts.
import { supabase, type ProductSpec } from './_supabase.js';

export interface ProductOptionValue {
  label: string;
  priceDeltaCents: number;
}
export interface ProductOption {
  name: string;
  values: ProductOptionValue[];
}
export interface ProductImage {
  url: string;
  alt: string;
}

export interface ProductSummary {
  id: string;
  slug: string;
  sku: string;
  name: string;
  tagline: string;
  priceCents: number | null;
  compareAtCents: number | null;
  stock: number;
  lowStockThreshold: number;
  badge: string | null;
  hasOptions: boolean;
  image: ProductImage | null;
  category: { slug: string; name: string; icon: string } | null;
}

export interface ProductDetail extends ProductSummary {
  description: string;
  specs: ProductSpec[];
  options: ProductOption[];
  images: ProductImage[];
}

export type ProductSort = 'featured' | 'price-asc' | 'price-desc' | 'newest';
export const PRODUCT_SORTS: readonly ProductSort[] = ['featured', 'price-asc', 'price-desc', 'newest'];

export interface ProductQuery {
  categorySlug?: string;
  search?: string;
  featuredOnly?: boolean;
  sort?: ProductSort;
  limit?: number;
}

const SUMMARY_COLS = `
  id, slug, sku, name, tagline, price_cents, compare_at_cents, stock, low_stock_threshold, badge, options,
  category:categories(slug, name, icon),
  images:product_images(url, alt, sort_order)`;

const DETAIL_COLS = `${SUMMARY_COLS}, description, specs`;

type Row = Record<string, unknown>;

function sortedImages(row: Row): ProductImage[] {
  const imgs = (row['images'] as { url: string; alt: string; sort_order: number }[] | null) ?? [];
  return [...imgs].sort((a, b) => a.sort_order - b.sort_order).map(({ url, alt }) => ({ url, alt }));
}

/** Drops malformed entries so a bad JSON edit in the backoffice can't break the storefront. */
export function parseOptions(raw: unknown): ProductOption[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((o) => {
    if (!o || typeof o !== 'object') return [];
    const { name, values } = o as { name?: unknown; values?: unknown };
    if (typeof name !== 'string' || !Array.isArray(values)) return [];
    const vals = values.flatMap((v) => {
      const { label, priceDeltaCents } = (v ?? {}) as { label?: unknown; priceDeltaCents?: unknown };
      return typeof label === 'string' && Number.isInteger(priceDeltaCents)
        ? [{ label, priceDeltaCents: priceDeltaCents as number }]
        : [];
    });
    return vals.length ? [{ name, values: vals }] : [];
  });
}

function transformSummary(row: Row): ProductSummary {
  const images = sortedImages(row);
  const category = row['category'] as ProductSummary['category'];
  return {
    id: row['id'] as string,
    slug: row['slug'] as string,
    sku: row['sku'] as string,
    name: row['name'] as string,
    tagline: (row['tagline'] as string) ?? '',
    priceCents: (row['price_cents'] as number | null) ?? null,
    compareAtCents: (row['compare_at_cents'] as number | null) ?? null,
    stock: row['stock'] as number,
    lowStockThreshold: row['low_stock_threshold'] as number,
    badge: (row['badge'] as string | null) ?? null,
    hasOptions: parseOptions(row['options']).length > 0,
    image: images[0] ?? null,
    category: category ?? null,
  };
}

function transformDetail(row: Row): ProductDetail {
  const specs = Array.isArray(row['specs']) ? (row['specs'] as ProductSpec[]) : [];
  return {
    ...transformSummary(row),
    description: (row['description'] as string) ?? '',
    specs: specs.filter((s) => typeof s?.label === 'string' && typeof s?.value === 'string'),
    options: parseOptions(row['options']),
    images: sortedImages(row),
  };
}

/** Strips characters that have meaning inside a PostgREST `or=(...)` filter or an ILIKE pattern. */
function cleanSearch(q: string): string {
  return q.replace(/[,()*%\\:"']/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}

export async function listProducts(query: ProductQuery): Promise<ProductSummary[] | null> {
  let req = supabase.from('products').select(SUMMARY_COLS).eq('status', 'active');

  if (query.categorySlug) {
    const { data: cat, error } = await supabase
      .from('categories')
      .select('id')
      .eq('slug', query.categorySlug)
      .maybeSingle();
    if (error) throw error;
    if (!cat) return null; // unknown category → 404
    req = req.eq('category_id', cat.id);
  }

  const search = query.search ? cleanSearch(query.search) : '';
  if (search) {
    const p = `%${search}%`;
    req = req.or(`name.ilike.${p},sku.ilike.${p},tagline.ilike.${p}`);
  }
  if (query.featuredOnly) req = req.eq('is_featured', true);

  switch (query.sort ?? 'featured') {
    case 'price-asc':
      req = req.order('price_cents', { ascending: true, nullsFirst: false });
      break;
    case 'price-desc':
      req = req.order('price_cents', { ascending: false, nullsFirst: false });
      break;
    case 'newest':
      req = req.order('created_at', { ascending: false });
      break;
    default:
      req = req.order('is_featured', { ascending: false }).order('name');
  }

  const { data, error } = await req.limit(Math.min(Math.max(query.limit ?? 60, 1), 100));
  if (error) throw error;
  return (data ?? []).map((r) => transformSummary(r as Row));
}

export async function getProductBySlug(slug: string): Promise<ProductDetail | null> {
  const { data, error } = await supabase
    .from('products')
    .select(DETAIL_COLS)
    .eq('slug', slug)
    .eq('status', 'active')
    .maybeSingle();
  if (error) throw error;
  return data ? transformDetail(data as Row) : null;
}
