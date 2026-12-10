import { ProductDetail } from '../../../shared/models/catalog.models';
import { productSeo } from './product-seo';

const ORIGIN = 'https://shop.example';

const product: ProductDetail = {
  id: 'p1',
  slug: 'bench-psu',
  sku: 'TB-PSU-3005',
  name: 'Bench PSU </script>',
  tagline: 'Linear supply with USB control',
  priceCents: 34950,
  compareAtCents: null,
  stock: 0,
  lowStockThreshold: 5,
  badge: null,
  hasOptions: false,
  image: null,
  category: { slug: 'power', name: 'Power', icon: 'power' },
  description: 'A quiet linear bench supply.',
  specs: [],
  options: [],
  images: [{ url: 'https://cdn.example/a.webp', alt: '' }, { url: 'https://cdn.example/b.webp', alt: '' }],
};

describe('productSeo', () => {
  it('builds canonical path, description and preview image', () => {
    const seo = productSeo(product, ORIGIN);
    expect(seo.path).toBe('/products/bench-psu');
    expect(seo.description).toBe('Linear supply with USB control');
    expect(seo.image).toBe('https://cdn.example/a.webp');
    expect(seo.type).toBe('product');
    expect(seo.noindex).toBeUndefined();
  });

  it('emits Product offer data with price, currency and stock', () => {
    const [item] = productSeo(product, ORIGIN).jsonLd as Record<string, unknown>[];
    expect(item['sku']).toBe('TB-PSU-3005');
    expect(item['image']).toEqual(['https://cdn.example/a.webp', 'https://cdn.example/b.webp']);
    expect(item['offers']).toMatchObject({
      price: '349.50',
      priceCurrency: 'CAD',
      availability: 'https://schema.org/OutOfStock',
      url: `${ORIGIN}/products/bench-psu`,
    });
  });

  it('omits offer data when the product requires a sales inquiry', () => {
    const [item] = productSeo({ ...product, priceCents: null }, ORIGIN).jsonLd as Record<string, unknown>[];
    expect(item['offers']).toBeUndefined();
  });

  it('includes the category in the breadcrumb trail', () => {
    const [, crumbs] = productSeo(product, ORIGIN).jsonLd as { itemListElement: { name: string; position: number }[] }[];
    expect(crumbs.itemListElement.map((c) => c.name)).toEqual(['Catalogue', 'Power', 'Bench PSU </script>']);
    expect(crumbs.itemListElement.at(-1)?.position).toBe(3);
  });

  it('shortens long descriptions at a word boundary', () => {
    const long = { ...product, tagline: '', description: 'word '.repeat(60) };
    const seo = productSeo(long, ORIGIN);
    expect(seo.description!.length).toBeLessThanOrEqual(160);
    expect(seo.description!.endsWith('…')).toBe(true);
  });
});
