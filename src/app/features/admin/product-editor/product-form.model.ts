import { AdminProduct, AdminProductInput, ProductStatus } from '../../../shared/models/admin.models';
import { ProductImage, ProductSummary } from '../../../shared/models/catalog.models';

/**
 * What the product form edits. Money and counts are strings while typing ("12.50", "")
 * and become integer cents / units only when saved.
 */
export interface OptionChoiceModel {
  label: string;
  /** Price change in dollars, e.g. "180" or "-5.50". Blank = no change. */
  delta: string;
}

export interface OptionModel {
  name: string;
  values: OptionChoiceModel[];
}

export interface ProductFormModel {
  name: string;
  sku: string;
  slug: string;
  categoryId: string;
  tagline: string;
  description: string;
  price: string;
  compareAt: string;
  stock: string;
  lowStock: string;
  status: ProductStatus;
  isFeatured: boolean;
  badge: string;
  specs: { label: string; value: string }[];
  options: OptionModel[];
  images: ProductImage[];
}

export const MONEY_RE = /^\d{1,7}(\.\d{1,2})?$/;
export const SIGNED_MONEY_RE = /^-?\d{1,7}(\.\d{1,2})?$/;
export const COUNT_RE = /^\d{1,7}$/;
export const SKU_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/;
export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function emptyProductForm(): ProductFormModel {
  return {
    name: '',
    sku: '',
    slug: '',
    categoryId: '',
    tagline: '',
    description: '',
    price: '',
    compareAt: '',
    stock: '0',
    lowStock: '5',
    status: 'draft',
    isFeatured: false,
    badge: '',
    specs: [],
    options: [],
    images: [],
  };
}

export const toCents = (dollars: string): number => Math.round(Number(dollars) * 100);
const toDollars = (cents: number): string => (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2));

export function toProductForm(p: AdminProduct): ProductFormModel {
  return {
    name: p.name,
    sku: p.sku,
    slug: p.slug,
    categoryId: p.categoryId ?? '',
    tagline: p.tagline,
    description: p.description,
    price: p.priceCents === null ? '' : toDollars(p.priceCents),
    compareAt: p.compareAtCents === null ? '' : toDollars(p.compareAtCents),
    stock: String(p.stock),
    lowStock: String(p.lowStockThreshold),
    status: p.status,
    isFeatured: p.isFeatured,
    badge: p.badge ?? '',
    specs: p.specs.map((s) => ({ ...s })),
    options: p.options.map((o) => ({
      name: o.name,
      values: o.values.map((v) => ({ label: v.label, delta: v.priceDeltaCents ? toDollars(v.priceDeltaCents) : '' })),
    })),
    images: p.images.map((i) => ({ ...i })),
  };
}

export function toProductInput(m: ProductFormModel): AdminProductInput {
  return {
    name: m.name.trim(),
    sku: m.sku.trim().toUpperCase(),
    slug: m.slug.trim(),
    categoryId: m.categoryId || null,
    tagline: m.tagline.trim(),
    description: m.description.trim(),
    priceCents: m.price.trim() ? toCents(m.price) : null,
    compareAtCents: m.compareAt.trim() ? toCents(m.compareAt) : null,
    stock: Number(m.stock),
    lowStockThreshold: Number(m.lowStock),
    status: m.status,
    isFeatured: m.isFeatured,
    badge: m.badge.trim() || null,
    specs: m.specs.map((s) => ({ label: s.label.trim(), value: s.value.trim() })),
    options: m.options.map((o) => ({
      name: o.name.trim(),
      values: o.values.map((v) => ({ label: v.label.trim(), priceDeltaCents: v.delta.trim() ? toCents(v.delta) : 0 })),
    })),
    images: m.images.map((i) => ({ url: i.url, alt: i.alt.trim() })),
  };
}

/** The storefront card as it would look with the current form values (for the live preview). */
export function toPreview(m: ProductFormModel, category: ProductSummary['category']): ProductSummary {
  const valid = (s: string, re: RegExp) => re.test(s.trim());
  return {
    id: 'preview',
    slug: m.slug || 'preview',
    sku: m.sku.toUpperCase() || 'SKU',
    name: m.name.trim() || 'Product name',
    tagline: m.tagline.trim(),
    priceCents: valid(m.price, MONEY_RE) && m.price.trim() ? toCents(m.price) : null,
    compareAtCents: valid(m.compareAt, MONEY_RE) ? toCents(m.compareAt) : null,
    stock: valid(m.stock, COUNT_RE) ? Number(m.stock) : 0,
    lowStockThreshold: valid(m.lowStock, COUNT_RE) ? Number(m.lowStock) : 5,
    badge: m.badge.trim() || null,
    hasOptions: m.options.length > 0,
    image: m.images[0] ?? null,
    category,
  };
}

/** Same rule as the API (api/_admin-products.ts slugify). */
export function slugify(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}
