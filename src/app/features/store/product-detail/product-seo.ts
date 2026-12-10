import { BRAND, PageSeo } from '../../../core/services/seo.service';
import { ProductDetail } from '../../../shared/models/catalog.models';
import { STORE_CURRENCY } from '../../../shared/pipes/money.pipe';

const MAX_DESCRIPTION = 160;

function shorten(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= MAX_DESCRIPTION) return clean;
  const cut = clean.slice(0, MAX_DESCRIPTION - 1);
  return cut.slice(0, cut.lastIndexOf(' ') > 80 ? cut.lastIndexOf(' ') : cut.length) + '…';
}

/** Head tags + schema.org Product/BreadcrumbList data for a product page. */
export function productSeo(p: ProductDetail, origin: string): PageSeo {
  const path = `/products/${encodeURIComponent(p.slug)}`;
  const url = origin + path;
  const images = p.images.map((img) => img.url);

  const breadcrumbs = [
    { name: 'Catalogue', item: `${origin}/catalog` },
    ...(p.category ? [{ name: p.category.name, item: `${origin}/catalog?category=${encodeURIComponent(p.category.slug)}` }] : []),
    { name: p.name, item: url },
  ];

  return {
    title: `${p.name} · ${BRAND}`,
    description: shorten(p.tagline || p.description || `${p.name} (${p.sku}) from ${BRAND}.`),
    path,
    image: images[0] ?? null,
    type: 'product',
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: p.name,
        sku: p.sku,
        description: (p.description || p.tagline || p.name).trim(),
        ...(images.length ? { image: images } : {}),
        ...(p.category ? { category: p.category.name } : {}),
        ...(p.priceCents === null
          ? {}
          : {
              offers: {
                '@type': 'Offer',
                url,
                price: (p.priceCents / 100).toFixed(2),
                priceCurrency: STORE_CURRENCY,
                availability: p.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
                itemCondition: 'https://schema.org/NewCondition',
              },
            }),
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: breadcrumbs.map((b, i) => ({ '@type': 'ListItem', position: i + 1, name: b.name, item: b.item })),
      },
    ],
  };
}
