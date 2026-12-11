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
import {
  CHECKOUT_PAYMENT_METHODS,
  CheckoutError,
  getOrderForCustomer,
  isUuid,
  parseItems,
  parsePlaceOrder,
  runCheckout,
  type CheckoutPaymentMethod,
} from './_checkout.js';
import {
  createStripeCheckoutSession,
  processStripeEvent,
  processStripeEventNotification,
  stripeClient,
  stripePublishableKey,
} from './_stripe.js';
import type Stripe from 'stripe';

// max-age=0: browsers revalidate (so backoffice edits show up straight away); Vercel's CDN still caches for 30s.
const CACHE_PUBLIC = 'public, max-age=0, s-maxage=30, stale-while-revalidate=300';

export const config = { api: { bodyParser: false } };

async function rawRequestBody(req: VercelRequest): Promise<Buffer> {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Buffer.from(req.body);
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const pathParam = req.query['path'];
  const raw = Array.isArray(pathParam) ? pathParam.join('/') : (pathParam ?? '');
  const [resource, id] = raw.split('/').filter(Boolean);

  if (resource === 'stripe-webhook') return handleStripeWebhook(req, res);
  if (req.method === 'POST' && req.body === undefined) {
    const rawBody = await rawRequestBody(req);
    if (rawBody.length) {
      try {
        req.body = JSON.parse(rawBody.toString('utf8'));
      } catch {
        return res.status(400).json({ error: 'Request body must be valid JSON.' });
      }
    }
  }

  if (resource === 'payment-session') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    const orderId = (req.body as Record<string, unknown> | undefined)?.['orderId'];
    if (!isUuid(orderId)) return res.status(400).json({ error: 'A valid order is required.' });
    res.setHeader('Cache-Control', 'no-store');
    try {
      return res.status(200).json({
        client_secret: await createStripeCheckoutSession(orderId),
        publishable_key: stripePublishableKey(),
      });
    } catch (err) {
      console.error(`Couldn't create Stripe Checkout for order ${orderId}:`, err);
      return res.status(502).json({ error: 'Secure payment could not be started. Please try again.' });
    }
  }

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

async function handleStripeWebhook(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const signingSecret = process.env['STRIPE_WEBHOOK_SECRET']?.trim();
  if (!signingSecret) return res.status(503).json({ error: 'Stripe webhook is not configured.' });

  let stripe: Stripe;
  try {
    stripe = stripeClient();
  } catch (err) {
    console.error('Stripe webhook API client is not configured:', err);
    return res.status(503).json({ error: 'Stripe webhook is not configured.' });
  }

  let event: { kind: 'snapshot'; value: Stripe.Event } | { kind: 'thin'; value: Stripe.V2.Core.EventNotification };
  try {
    const signature = req.headers['stripe-signature'];
    if (typeof signature !== 'string') return res.status(400).json({ error: 'Missing Stripe signature.' });
    const rawBody = await rawRequestBody(req);
    const payload: unknown = JSON.parse(rawBody.toString('utf8'));
    const isThinEvent =
      typeof payload === 'object' && payload !== null && 'object' in payload && payload.object === 'v2.core.event';
    event = isThinEvent
      ? { kind: 'thin', value: stripe.parseEventNotification(rawBody, signature, signingSecret) }
      : { kind: 'snapshot', value: stripe.webhooks.constructEvent(rawBody, signature, signingSecret) };
  } catch (err) {
    console.error('Stripe webhook signature verification failed:', err);
    return res.status(400).json({ error: 'Invalid Stripe webhook signature.' });
  }

  try {
    if (event.kind === 'thin') await processStripeEventNotification(event.value);
    else await processStripeEvent(event.value);
    return res.status(200).json({ received: true });
  } catch (err) {
    console.error('Stripe webhook event could not be processed:', err);
    return res.status(500).json({ error: 'Stripe event processing failed.' });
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
    let payload;
    if (place) {
      payload = parsePlaceOrder(body);
    } else {
      const paymentMethod = body['paymentMethod'] ?? 'stripe';
      if (!CHECKOUT_PAYMENT_METHODS.includes(paymentMethod as CheckoutPaymentMethod)) {
        throw new CheckoutError(400, 'INVALID', 'Choose a payment method.');
      }
      payload = {
        items: parseItems(body['items']),
        region: parseProvince(body['region']) ?? undefined,
        paymentMethod: paymentMethod as CheckoutPaymentMethod,
      };
    }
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
    if (place && result.orderId && 'paymentMethod' in payload && payload.paymentMethod === 'stripe') {
      try {
        await createStripeCheckoutSession(result.orderId);
        return res.status(201).json(result);
      } catch (err) {
        console.error(`Order ${result.orderId} was saved, but Stripe Checkout could not be started:`, err);
        return res.status(502).json({
          error: 'Your order was saved, but secure payment could not be started. Open the order page to try again.',
          orderId: result.orderId,
        });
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
