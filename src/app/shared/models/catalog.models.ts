/** Storefront catalogue shapes — mirror api/_supabase.ts and api/_catalog.ts. Money is integer cents. */

export interface Category {
  id: string;
  slug: string;
  name: string;
  description: string;
  /** Material Symbols icon name. */
  icon: string;
  imageUrl: string | null;
  sortOrder: number;
}

export interface ProductImage {
  url: string;
  alt: string;
}

export interface ProductSpec {
  label: string;
  value: string;
}

export interface ProductOptionValue {
  label: string;
  priceDeltaCents: number;
}

export interface ProductOption {
  name: string;
  /** The first value is the default selection. */
  values: ProductOptionValue[];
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
  /** When true the card links to the detail page instead of adding straight to the cart. */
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

export const SORT_LABELS: Record<ProductSort, string> = {
  featured: 'Featured',
  'price-asc': 'Price: low to high',
  'price-desc': 'Price: high to low',
  newest: 'Newest',
};

export type StockState = 'in' | 'low' | 'out';

export function stockState(p: Pick<ProductSummary, 'stock' | 'lowStockThreshold'>): StockState {
  if (p.stock <= 0) return 'out';
  return p.stock <= p.lowStockThreshold ? 'low' : 'in';
}
