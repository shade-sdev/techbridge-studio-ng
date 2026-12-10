import { Service, computed, effect, signal } from '@angular/core';
import { ProductDetail, ProductSummary } from '../../shared/models/catalog.models';

/** One chosen value per option, e.g. { name: 'Warranty', value: '5 years' }. */
export interface SelectedOption {
  name: string;
  value: string;
}

export interface CartLine {
  /** productId + chosen options — the same product with different options is a separate line. */
  key: string;
  productId: string;
  slug: string;
  sku: string;
  name: string;
  imageUrl: string | null;
  categoryIcon: string;
  options: SelectedOption[];
  /** Price shown when added. Checkout re-prices on the server; this is display only. */
  unitPriceCents: number;
  quantity: number;
  /** Stock at the time it was added — caps the quantity stepper. */
  maxQuantity: number;
}

type Purchasable = Pick<ProductSummary, 'id' | 'slug' | 'sku' | 'name' | 'image' | 'category' | 'stock'>;

const STORAGE_KEY = 'tb_cart_v1';
const MAX_PER_LINE = 99;

/** Shopping cart: signal state persisted to localStorage, plus the drawer's open state. */
@Service()
export class CartService {
  private readonly _lines = signal<CartLine[]>(load());
  readonly lines = this._lines.asReadonly();

  readonly itemCount = computed(() => this._lines().reduce((n, l) => n + l.quantity, 0));
  readonly subtotalCents = computed(() =>
    this._lines().reduce((sum, l) => sum + l.unitPriceCents * l.quantity, 0),
  );
  readonly isEmpty = computed(() => this._lines().length === 0);

  private readonly _drawerOpen = signal(false);
  readonly drawerOpen = this._drawerOpen.asReadonly();

  constructor() {
    effect(() => save(this._lines()));
  }

  /** Adds (or increases) a line. Returns false if stock doesn't allow any more. */
  add(product: Purchasable, unitPriceCents: number, options: SelectedOption[] = [], quantity = 1): boolean {
    const key = lineKey(product.id, options);
    const max = Math.min(product.stock, MAX_PER_LINE);
    const existing = this._lines().find((l) => l.key === key);
    const nextQty = Math.min((existing?.quantity ?? 0) + quantity, max);
    if (max <= 0 || nextQty === existing?.quantity) return false;

    if (existing) {
      this._lines.update((ls) =>
        ls.map((l) => (l.key === key ? { ...l, quantity: nextQty, maxQuantity: max, unitPriceCents } : l)),
      );
    } else {
      const line: CartLine = {
        key,
        productId: product.id,
        slug: product.slug,
        sku: product.sku,
        name: product.name,
        imageUrl: product.image?.url ?? null,
        categoryIcon: product.category?.icon ?? 'deployed_code',
        options,
        unitPriceCents,
        quantity: nextQty,
        maxQuantity: max,
      };
      this._lines.update((ls) => [...ls, line]);
    }
    return true;
  }

  setQuantity(key: string, quantity: number): void {
    if (quantity <= 0) return this.remove(key);
    this._lines.update((ls) =>
      ls.map((l) => (l.key === key ? { ...l, quantity: Math.min(quantity, l.maxQuantity) } : l)),
    );
  }

  remove(key: string): void {
    this._lines.update((ls) => ls.filter((l) => l.key !== key));
  }

  /**
   * Adopts server prices (checkout quote, same order as `lines`). Leaves the signal untouched when
   * nothing changed, so a quote → sync → re-quote loop can't start.
   */
  applyServerPrices(unitPrices: readonly number[]): void {
    const lines = this._lines();
    if (unitPrices.length !== lines.length || lines.every((l, i) => l.unitPriceCents === unitPrices[i])) return;
    this._lines.set(lines.map((l, i) => ({ ...l, unitPriceCents: unitPrices[i]! })));
  }

  clear(): void {
    this._lines.set([]);
  }

  openDrawer(): void {
    this._drawerOpen.set(true);
  }

  closeDrawer(): void {
    this._drawerOpen.set(false);
  }
}

/** Default selection = first value of every option. */
export function defaultSelection(product: Pick<ProductDetail, 'options'>): SelectedOption[] {
  return product.options.map((o) => ({ name: o.name, value: o.values[0]!.label }));
}

/** Base price + the chosen values' deltas. */
export function priceWithOptions(
  product: Pick<ProductDetail, 'priceCents' | 'options'>,
  chosen: SelectedOption[],
): number | null {
  if (product.priceCents === null) return null;
  return chosen.reduce((total, sel) => {
    const opt = product.options.find((o) => o.name === sel.name);
    return total + (opt?.values.find((v) => v.label === sel.value)?.priceDeltaCents ?? 0);
  }, product.priceCents);
}

function lineKey(productId: string, options: SelectedOption[]): string {
  return [productId, ...options.map((o) => `${o.name}=${o.value}`)].join('|');
}

// ── persistence (storage can throw in private mode / blocked site data) ─────

function load(): CartLine[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(isCartLine) : [];
  } catch {
    return [];
  }
}

function save(lines: CartLine[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
  } catch {
    /* cart just won't survive a reload */
  }
}

function isCartLine(v: unknown): v is CartLine {
  const l = v as CartLine;
  return (
    !!l &&
    typeof l.key === 'string' &&
    typeof l.productId === 'string' &&
    typeof l.name === 'string' &&
    Number.isInteger(l.unitPriceCents) &&
    Number.isInteger(l.quantity) &&
    l.quantity > 0 &&
    Array.isArray(l.options)
  );
}
