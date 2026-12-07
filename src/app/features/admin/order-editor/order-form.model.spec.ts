import { AdminOrder, OrderableProduct } from '../../../shared/models/admin.models';
import { itemsEditable, resolvedOptions, subtotalCents, toLineInputs, toOrderForm, unitPriceCents } from './order-form.model';

const psu: OrderableProduct = {
  id: 'p1',
  sku: 'TB-PSU',
  name: 'Bench PSU',
  priceCents: 10000,
  stock: 5,
  options: [{ name: 'Outputs', values: [{ label: 'Single' }, { label: 'Triple', priceDeltaCents: 2500 }] }],
} as OrderableProduct;

const products = new Map([[psu.id, psu]]);

describe('order form model', () => {
  it('falls back to the default option when the saved choice no longer exists', () => {
    const line = { productId: 'p1', quantity: '1', options: { Outputs: 'Quad' }, missing: null };
    expect(resolvedOptions(line, psu)).toEqual([{ name: 'Outputs', value: 'Single' }]);
  });

  it('adds option price deltas and ignores invalid quantities in the subtotal', () => {
    const triple = { productId: 'p1', quantity: '2', options: { Outputs: 'Triple' }, missing: null };
    const bad = { productId: 'p1', quantity: 'abc', options: {}, missing: null };
    expect(unitPriceCents(triple, psu)).toBe(12500);
    expect(subtotalCents([triple, bad], products)).toBe(25000);
  });

  it('sends resolved options and numeric quantities', () => {
    const line = { productId: 'p1', quantity: '3', options: {}, missing: null };
    expect(toLineInputs([line], products)).toEqual([{ productId: 'p1', quantity: 3, options: [{ name: 'Outputs', value: 'Single' }] }]);
  });

  it('flags lines whose product was deleted and only allows item edits on pending, unpaid orders', () => {
    const order = {
      customerName: 'A',
      customerEmail: 'a@example.com',
      customerPhone: null,
      company: null,
      shippingAddress: { line1: '1 St', city: 'X', country: 'Y' },
      paymentMethod: 'bank_transfer',
      notes: null,
      status: 'pending',
      paymentStatus: 'unpaid',
      items: [{ productId: null, sku: 'OLD-1', name: 'Gone', options: [], unitPriceCents: 100, quantity: 1, lineTotalCents: 100 }],
    } as unknown as AdminOrder;
    expect(toOrderForm(order).items[0].missing).toBe('OLD-1 — Gone');
    expect(itemsEditable(order)).toBe(true);
    expect(itemsEditable({ status: 'processing', paymentStatus: 'unpaid' })).toBe(false);
    expect(itemsEditable({ status: 'pending', paymentStatus: 'paid' })).toBe(false);
  });
});
