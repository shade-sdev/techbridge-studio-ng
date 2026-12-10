import { AdminProduct } from '../../../shared/models/admin.models';
import { emptyProductForm, slugify, toPreview, toProductForm, toProductInput } from './product-form.model';

const product: AdminProduct = {
  id: 'p1',
  sku: 'TB-PSU-3005',
  slug: 'bench-psu',
  name: 'Bench PSU',
  tagline: 'Linear supply',
  description: '',
  categoryId: 'c1',
  priceCents: 34950,
  compareAtCents: 39900,
  stock: 4,
  lowStockThreshold: 5,
  status: 'active',
  isFeatured: true,
  badge: null,
  specs: [{ label: 'Output', value: '0–30 V' }],
  options: [{ name: 'Outputs', values: [{ label: 'Single', priceDeltaCents: 0 }, { label: 'Triple', priceDeltaCents: -550 }] }],
  images: [],
  updatedAt: '2026-12-07T00:00:00Z',
};

describe('product form model', () => {
  it('shows cents as dollars and blanks a zero price change', () => {
    const m = toProductForm(product);
    expect(m.price).toBe('349.50');
    expect(m.compareAt).toBe('399');
    expect(m.options[0]!.values.map((v) => v.delta)).toEqual(['', '-5.50']);
  });

  it('round-trips back to the same API input', () => {
    const { id, updatedAt, ...input } = product;
    expect(toProductInput(toProductForm(product))).toEqual(input);
  });

  it('converts typed amounts without floating-point drift', () => {
    const m = { ...emptyProductForm(), name: ' X ', sku: 'ab-1', price: '19.99', compareAt: '', stock: '7', lowStock: '0' };
    const input = toProductInput(m);
    expect(input.priceCents).toBe(1999);
    expect(input.compareAtCents).toBeNull();
    expect(input.sku).toBe('AB-1');
    expect(input.name).toBe('X');
    expect(input.categoryId).toBeNull();
  });

  it('keeps an omitted price blank in the admin input and storefront preview', () => {
    const model = { ...emptyProductForm(), name: 'Quote only', sku: 'Q-1', stock: '1', lowStock: '0' };
    expect(toProductInput(model).priceCents).toBeNull();
    expect(toPreview(model, null).priceCents).toBeNull();
  });

  it('builds a safe preview from half-typed values', () => {
    const p = toPreview({ ...emptyProductForm(), price: '12.', stock: 'x' }, null);
    expect(p.priceCents).toBeNull();
    expect(p.stock).toBe(0);
    expect(p.name).toBe('Product name');
  });

  it('slugifies like the API', () => {
    expect(slugify('  Programmable DC Power Supply 30 V / 5 A ')).toBe('programmable-dc-power-supply-30-v-5-a');
    expect(slugify('Café Résistance!')).toBe('cafe-resistance');
  });
});
