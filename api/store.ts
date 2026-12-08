// Public storefront API — one serverless function for every /api/store/* route
// (vercel.json rewrites "/api/store/:path*" → "/api/store?path=:path*", same as admin.ts).
// Only ever returns data that is safe for anonymous shoppers.
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { isMissingSchema, supabase, getCategories } from './_supabase.js';
import { PRODUCT_SORTS, getProductBySlug, listProducts, type ProductSort } from './_catalog.js';
import { robotsTxt, siteOrigin, sitemapXml } from './_seo.js';
import { bearer, verifyCustomerToken } from './_auth.js';
import { getCustomerAuth, linkOrder } from './_customers.js';
import { parseProvince } from './_canada.js';
import { getPublishedPage, getSiteInfo } from './_site.js';
import { CheckoutError, getOrderForCustomer, isUuid, parseItems, parsePlaceOrder, runCheckout } from './_checkout.js';

// max-age=0: browsers revalidate (so backoffice edits show up straight away); Vercel's CDN still caches for 30s.
const CACHE_PUBLIC = 'public, max-age=0, s-maxage=30, stale-while-revalidate=300';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const pathParam = req.query['path'];
  const raw = Array.isArray(pathParam) ? pathParam.join('/') : (pathParam ?? '');
  const [resource, id] = raw.split('/').filter(Boolean);

  // The only writes: quoting a cart and placing an order.
  if (resource === 'quote' || resource === 'checkout') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    return handleCheckout(req, res, resource === 'checkout');
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  switch (resource) {
    case 'robots':
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'public, s-maxage=86400');
      return res.status(200).send(robotsTxt(siteOrigin(req)));
    case 'sitemap':
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
      return res.status(200).send(await sitemapXml(siteOrigin(req)));
    case 'health':
      return handleHealth(res);
    case 'categories':
      res.setHeader('Cache-Control', CACHE_PUBLIC);
      return res.status(200).json(await getCategories());
    case 'products':
      return id ? handleProduct(res, id) : handleProducts(req, res);
    case 'orders':
      return handleOrder(res, id);
    case 'site':
    case 'pages':
      try {
        if (resource === 'pages') return await handlePage(res, id);
        res.setHeader('Cache-Control', CACHE_PUBLIC);
        return res.status(200).json(await getSiteInfo());
      } catch (err) {
        // Migration 010 not run yet: the storefront just goes without footer pages until it is.
        if (!isMissingSchema(err)) throw err;
        res.setHeader('Cache-Control', 'no-store');
        return res.status(503).json({ error: 'Not available yet' });
      }
    default:
      return res.status(404).json({ error: 'Not found' });
  }
}

// ── /api/store/products?category=&q=&sort=&featured=1&limit= ────────────────

async function handleProducts(req: VercelRequest, res: VercelResponse) {
  const str = (k: string) => {
    const v = req.query[k];
    return typeof v === 'string' && v.trim() ? v.trim() : undefined;
  };
  const sort = str('sort');
  const limit = Number(str('limit'));

  const products = await listProducts({
    categorySlug: str('category'),
    search: str('q'),
    featuredOnly: str('featured') === '1',
    sort: PRODUCT_SORTS.includes(sort as ProductSort) ? (sort as ProductSort) : undefined,
    limit: Number.isInteger(limit) ? limit : undefined,
  });
  if (!products) return res.status(404).json({ error: 'Category not found' });

  res.setHeader('Cache-Control', CACHE_PUBLIC);
  return res.status(200).json(products);
}

// ── /api/store/products/:slug ────────────────────────────────────────────────

async function handleProduct(res: VercelResponse, slug: string) {
  const product = await getProductBySlug(slug);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  res.setHeader('Cache-Control', CACHE_PUBLIC);
  return res.status(200).json(product);
}

// ── /api/store/pages/:slug — published information pages (privacy policy, terms…) ──

async function handlePage(res: VercelResponse, slug?: string) {
  const page = slug ? await getPublishedPage(slug) : null;
  if (!page) return res.status(404).json({ error: 'Page not found' });
  res.setHeader('Cache-Control', CACHE_PUBLIC);
  return res.status(200).json(page);
}

// ── POST /api/store/quote  { items, region? }  ·  POST /api/store/checkout  { ...order } ──

async function handleCheckout(req: VercelRequest, res: VercelResponse, place: boolean) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    // A quote may name the province (tax depends on it); unknown or missing means no tax yet.
    const payload = place
      ? parsePlaceOrder(body)
      : { items: parseItems(body['items']), region: parseProvince(body['region']) ?? undefined };
    const result = await runCheckout(payload, place);
    // Signed-in shoppers: the order also shows up in their account. Guests (or an expired token) still check out.
    // Best effort: the order is already placed, so a failed link must not turn into an error for the shopper.
    if (place && result.orderId) {
      const token = bearer(req);
      const customer = token ? verifyCustomerToken(token) : null;
      if (customer) {
        try {
          const account = await getCustomerAuth(customer.sub);
          if (account && !account.isBlocked) await linkOrder(result.orderId, customer.sub);
        } catch (err) {
          console.error(`Couldn't link order ${result.orderId} to customer ${customer.sub}:`, err);
        }
      }
    }
    return res.status(place ? 201 : 200).json(result);
  } catch (err) {
    if (err instanceof CheckoutError) {
      return res.status(err.status).json({ error: err.message, code: err.code, sku: err.sku ?? null });
    }
    throw err;
  }
}

// ── GET /api/store/orders/:id — confirmation page (the id is an unguessable UUID) ──

async function handleOrder(res: VercelResponse, id?: string) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  if (!isUuid(id)) return res.status(404).json({ error: 'Order not found' });
  const order = await getOrderForCustomer(id);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  return res.status(200).json(order);
}

/** Liveness + database connectivity check: GET /api/store/health */
async function handleHealth(res: VercelResponse) {
  const { error } = await supabase.from('store_settings').select('id').limit(1);
  res.setHeader('Cache-Control', 'no-store');
  if (error) return res.status(503).json({ ok: false, db: error.message });
  return res.status(200).json({ ok: true });
}
