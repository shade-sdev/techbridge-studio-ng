import { TestBed } from '@angular/core/testing';
import { CartService, defaultSelection, priceWithOptions } from './cart.service';
import { ProductDetail } from '../../shared/models/catalog.models';

const psu: ProductDetail = {
  id: 'p1',
  slug: 'bench-psu',
  sku: 'TB-PSU-3005',
  name: 'Programmable DC Power Supply',
  tagline: '',
  description: '',
  priceCents: 249900,
  compareAtCents: null,
  stock: 3,
  lowStockThreshold: 5,
  badge: null,
  hasOptions: true,
  image: null,
  images: [],
  specs: [],
  category: { slug: 'power', name: 'Power', icon: 'power' },
  options: [
    { name: 'Outputs', values: [{ label: 'Single', priceDeltaCents: 0 }, { label: 'Dual', priceDeltaCents: 0 }] },
    { name: 'Warranty', values: [{ label: '2 years', priceDeltaCents: 0 }, { label: '5 years', priceDeltaCents: 100000 }] },
  ],
};

describe('cart pricing helpers', () => {
  it('defaults to the first value of each option', () => {
    expect(defaultSelection(psu)).toEqual([
      { name: 'Outputs', value: 'Single' },
      { name: 'Warranty', value: '2 years' },
    ]);
  });

  it('adds the chosen option deltas to the base price', () => {
    const sel = [
      { name: 'Outputs', value: 'Dual' },
      { name: 'Warranty', value: '5 years' },
    ];
    expect(priceWithOptions(psu, sel)).toBe(349900);
  });
});

describe('CartService', () => {
  let cart: CartService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    cart = TestBed.inject(CartService);
  });

  it('merges the same product + options into one line and caps at stock', () => {
    const sel = defaultSelection(psu);
    expect(cart.add(psu, 249900, sel)).toBe(true);
    expect(cart.add(psu, 249900, sel, 5)).toBe(true);
    expect(cart.lines().length).toBe(1);
    expect(cart.itemCount()).toBe(3); // stock is 3
    expect(cart.add(psu, 249900, sel)).toBe(false);
  });

  it('keeps different option choices as separate lines', () => {
    cart.add(psu, 249900, defaultSelection(psu));
    cart.add(psu, 349900, [
      { name: 'Outputs', value: 'Single' },
      { name: 'Warranty', value: '5 years' },
    ]);
    expect(cart.lines().length).toBe(2);
    expect(cart.subtotalCents()).toBe(599800);
  });

  it('removes a line when its quantity drops to zero', () => {
    cart.add(psu, 249900);
    cart.setQuantity(cart.lines()[0]!.key, 0);
    expect(cart.isEmpty()).toBe(true);
  });

  it('refuses out-of-stock products', () => {
    expect(cart.add({ ...psu, stock: 0 }, 249900)).toBe(false);
    expect(cart.isEmpty()).toBe(true);
  });

  it('adopts server prices, and leaves the signal alone when they already match', () => {
    cart.add(psu, 249900);
    const before = cart.lines();
    cart.applyServerPrices([249900]);
    expect(cart.lines()).toBe(before); // same reference → no re-quote loop
    cart.applyServerPrices([259900]);
    expect(cart.subtotalCents()).toBe(259900);
  });
});
