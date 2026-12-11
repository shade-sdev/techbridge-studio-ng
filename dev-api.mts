/**
 * Local dev API server — runs the real Vercel handlers in /api (no duplicated logic).
 *
 *   pnpm api          → http://localhost:3001 (reads .env)
 *   pnpm start:proxy  → Angular on :4200, proxying /api → :3001
 *
 * Mirrors the rewrites in vercel.json and the small slice of VercelRequest/VercelResponse
 * the handlers use (query, body, status(), json(), send(), setHeader()).
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { VercelRequest, VercelResponse } from '@vercel/node';

type Handler = (req: VercelRequest, res: VercelResponse) => unknown;

const PORT = Number(process.env['API_PORT'] ?? 3001);

// Order matters — first match wins (same as vercel.json rewrites).
const routes: { pattern: RegExp; load: () => Promise<{ default: Handler }>; query?: (m: RegExpMatchArray) => Record<string, string>; rawBody?: boolean }[] = [
  { pattern: /^\/robots\.txt$/, load: () => import('./api/store.js'), query: () => ({ path: 'robots' }) },
  { pattern: /^\/sitemap\.xml$/, load: () => import('./api/store.js'), query: () => ({ path: 'sitemap' }) },
  { pattern: /^\/api\/auth\/login\/?$/, load: () => import('./api/auth/login.js') },
  { pattern: /^\/api\/admin(?:\/(.*))?$/, load: () => import('./api/admin.js'), query: (m) => ({ path: m[1] ?? '' }) },
  { pattern: /^\/api\/account(?:\/(.*))?$/, load: () => import('./api/account.js'), query: (m) => ({ path: m[1] ?? '' }) },
  { pattern: /^\/api\/store\/stripe-webhook\/?$/, load: () => import('./api/store.js'), query: () => ({ path: 'stripe-webhook' }), rawBody: true },
  { pattern: /^\/api\/store(?:\/(.*))?$/, load: () => import('./api/store.js'), query: (m) => ({ path: m[1] ?? '' }) },
];

async function readRawBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const raw = await readRawBody(req);
  if (!raw.length) return undefined;
  const type = req.headers['content-type'] ?? '';
  if (type.includes('application/json')) {
    try {
      return JSON.parse(raw.toString('utf8'));
    } catch {
      return raw.toString('utf8');
    }
  }
  return type.startsWith('text/') ? raw.toString('utf8') : raw;
}

function toVercelResponse(res: ServerResponse): VercelResponse {
  const vres = res as unknown as VercelResponse;
  vres.status = (code: number) => {
    res.statusCode = code;
    return vres;
  };
  vres.json = (body: unknown) => {
    if (!res.hasHeader('Content-Type')) res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(body));
    return vres;
  };
  vres.send = (body: unknown) => {
    if (typeof body === 'object' && body !== null && !Buffer.isBuffer(body)) return vres.json(body);
    res.end(body as string | Buffer);
    return vres;
  };
  return vres;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  const route = routes.find((r) => r.pattern.test(url.pathname));
  const started = Date.now();

  if (!route) {
    res.writeHead(404, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'Not found' }));
    return;
  }

  try {
    const match = url.pathname.match(route.pattern)!;
    const vreq = req as unknown as VercelRequest;
    const body = route.rawBody ? await readRawBody(req) : await readBody(req);
    Object.assign(vreq, {
      query: { ...Object.fromEntries(url.searchParams), ...(route.query?.(match) ?? {}) },
      body,
      cookies: {},
    });
    const { default: handler } = await route.load();
    await handler(vreq, toVercelResponse(res));
  } catch (err) {
    console.error(`✗ ${req.method} ${url.pathname}`, err);
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Internal server error' }));
    }
  } finally {
    console.log(`${req.method} ${url.pathname} → ${res.statusCode} (${Date.now() - started}ms)`);
  }
});

server.listen(PORT, () => console.log(`API dev server on http://localhost:${PORT}`));
