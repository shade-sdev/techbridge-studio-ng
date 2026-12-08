// robots.txt + sitemap.xml, served by the store function (vercel.json rewrites /robots.txt and
// /sitemap.xml here). Built from the live catalog so new products are discoverable without a deploy.
import type { VercelRequest } from '@vercel/node';
import { supabase } from './_supabase.js';
import { listPublishedPageSlugs } from './_site.js';

/** Public origin: SITE_URL when set (custom domain), otherwise the host the request came in on. */
export function siteOrigin(req: VercelRequest): string {
  const fromEnv = process.env['SITE_URL']?.trim().replace(/\/+$/, '');
  if (fromEnv) return fromEnv;
  const header = (name: string) => {
    const v = req.headers[name];
    return (Array.isArray(v) ? v[0] : v)?.split(',')[0]?.trim();
  };
  const host = header('x-forwarded-host') ?? header('host') ?? 'localhost';
  const proto = header('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}

export function robotsTxt(origin: string): string {
  // /api/store stays crawlable: the storefront is rendered in the browser and search engines
  // need its data requests to see product content.
  return [
    'User-agent: *',
    'Disallow: /admin',
    'Disallow: /checkout',
    'Disallow: /orders/',
    'Disallow: /api/admin',
    'Disallow: /api/auth',
    'Disallow: /account',
    'Disallow: /api/account',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
}

const xml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

export async function sitemapXml(origin: string): Promise<string> {
  const [products, categories, pages] = await Promise.all([
    supabase.from('products').select('slug, updated_at').eq('status', 'active').order('updated_at', { ascending: false }),
    supabase.from('categories').select('slug, updated_at').order('sort_order'),
    // Information pages are optional for the sitemap: a missing table (migration 010 not run) mustn't break it.
    listPublishedPageSlugs().catch(() => []),
  ]);
  if (products.error) throw products.error;
  if (categories.error) throw categories.error;

  const day = (iso: string) => iso.slice(0, 10);
  const entries: { loc: string; lastmod?: string }[] = [
    { loc: `${origin}/`, lastmod: products.data[0] ? day(products.data[0].updated_at) : undefined },
    { loc: `${origin}/catalog` },
    ...categories.data.map((c) => ({ loc: `${origin}/catalog?category=${encodeURIComponent(c.slug)}`, lastmod: day(c.updated_at) })),
    ...products.data.map((p) => ({ loc: `${origin}/products/${encodeURIComponent(p.slug)}`, lastmod: day(p.updated_at) })),
    ...pages.map((p) => ({ loc: `${origin}/pages/${encodeURIComponent(p.slug)}`, lastmod: day(p.updatedAt) })),
  ];

  const urls = entries
    .map((e) => `  <url><loc>${xml(e.loc)}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ''}</url>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}
