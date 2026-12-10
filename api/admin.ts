// Single serverless function for every /api/admin/* route.
// Vercel's plain (non-Next.js) /api routing has no catch-all segments, so vercel.json rewrites
// "/api/admin/:path*" to this file with the sub-path in a "path" query param (e.g. "products/abc"),
// which we split ourselves. It also keeps the Hobby plan's 12-function cap out of reach:
// adding a resource here does NOT add a function. (Same pattern as wedding-inviter.)
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { isMissingSchema, supabase } from './_supabase.js';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { requireStaff, type TokenPayload } from './_auth.js';
import {
  AdminError,
  PRODUCT_STATUSES,
  STOCK_STATES,
  adjustStock,
  deleteProduct,
  cleanupOrphanImages,
  getAdminProduct,
  isUuid,
  listAdminProducts,
  parseProductInput,
  saveProduct,
  type StockStateFilter,
} from './_admin-products.js';
import {
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  createOrder,
  deleteOrder,
  editOrderItems,
  getOrder,
  getStats,
  getOrderNumberSequence,
  listOrderableProducts,
  listOrders,
  setNextOrderNumber,
  updateOrder,
  updateOrderDetails,
  type OrderStatus,
  type PaymentStatus,
} from './_admin-orders.js';
import {
  createCategory,
  deleteCategory,
  getAdminCategory,
  listAdminCategories,
  parseCategoryInput,
  reorderCategories,
  updateCategory,
} from './_admin-categories.js';
import { createStaff, deleteStaff, getStaff, listStaff, parseStaffInput, updateStaff } from './_admin-staff.js';
import { sendReceipt } from './_receipt-response.js';
import {
  createPage,
  deletePage,
  getAdminPage,
  getCompanySettings,
  listAdminPages,
  parseCompanySettings,
  parsePageInput,
  saveCompanySettings,
  updatePage,
} from './_site.js';
import { deleteCustomer, getAdminCustomer, listAdminCustomers, updateAdminCustomer } from './_customers.js';
import type { ProductStatus } from './_supabase.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const pathParam = req.query['path'];
  const raw = Array.isArray(pathParam) ? pathParam.join('/') : (pathParam ?? '');
  const [resource, id, sub] = raw.split('/').filter(Boolean);

  // Scheduled jobs (vercel.json "crons") authenticate with CRON_SECRET, not a staff token.
  if (resource === 'cron') return handleCron(req, res, id);

  // Admins and read-only viewers can both read everything...
  const caller = requireStaff(req, res);
  if (!caller) return;

  // The account is checked against the database on every request, not just the token, so deleting,
  // blocking or demoting someone takes effect immediately instead of when their 8h token expires.
  const { data: me, error: meError } = await supabase
    .from('staff_users')
    .select('role, is_blocked')
    .eq('id', caller.sub)
    .maybeSingle();
  if (meError) throw meError;
  if (!me || me.is_blocked) return res.status(401).json({ error: 'Session expired' });

  // ...every write needs an admin, and so does staff management (even reading it: it lists emails).
  const write = req.method !== 'GET' && req.method !== 'HEAD';
  if ((write || resource === 'staff') && me.role !== 'admin') {
    // `code` lets the front end show a message instead of treating this like an expired session
    return res.status(403).json({ error: 'Your account is read-only.', code: 'read_only' });
  }

  res.setHeader('Cache-Control', 'no-store');
  try {
    switch (resource) {
      case 'me':
        return await handleMe(req, res, caller);
      case 'stats':
        if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
        return res.status(200).json(await getStats());
      case 'categories':
        return await handleCategories(req, res, id);
      case 'customers':
        return await handleCustomers(req, res, id);
      case 'staff':
        return await handleStaff(req, res, caller, id);
      case 'settings':
        return await handleSettings(req, res, id);
      case 'pages':
        return await handlePages(req, res, id);
      case 'products':
        return await handleProducts(req, res, id, sub);
      case 'orders':
        return await handleOrders(req, res, id, sub);
      case 'order-products':
        if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
        return res.status(200).json(await listOrderableProducts());
      case 'upload':
        return await handleUpload(req, res);
      default:
        return res.status(404).json({ error: 'Not found' });
    }
  } catch (err) {
    if (err instanceof AdminError) return res.status(err.status).json({ error: err.message, field: err.field ?? null });
    // A database function, table or column this build uses doesn't exist yet: a migration hasn't been run.
    if (isMissingSchema(err)) {
      console.error('Database schema is behind — run the latest supabase/migrations:', (err as { message?: string }).message);
      return res.status(503).json({ error: 'The database needs updating before this works. Ask an admin to run the latest migration.' });
    }
    throw err;
  }
}

/** Single-valued query param, trimmed; undefined when absent or empty. */
function q(req: VercelRequest, key: string): string | undefined {
  const v = req.query[key];
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}

function page(req: VercelRequest): number {
  const n = Number(q(req, 'page') ?? 1);
  return Number.isInteger(n) && n >= 1 && n <= 10_000 ? n : 1;
}

// ── /api/admin/products[/:id[/stock]] ────────────────────────────────────────

async function handleProducts(req: VercelRequest, res: VercelResponse, id?: string, sub?: string) {
  if (!id) {
    if (req.method === 'GET') {
      const status = q(req, 'status');
      const stock = q(req, 'stock');
      const category = q(req, 'category');
      return res.status(200).json(
        await listAdminProducts({
          search: q(req, 'q'),
          status: PRODUCT_STATUSES.includes(status as ProductStatus) ? (status as ProductStatus) : undefined,
          stock: STOCK_STATES.includes(stock as StockStateFilter) ? (stock as StockStateFilter) : undefined,
          categoryId: isUuid(category) || category === 'none' ? category : undefined,
          page: page(req),
        }),
      );
    }
    if (req.method === 'POST') {
      const newId = await saveProduct(null, parseProductInput(req.body));
      return res.status(201).json(await getAdminProduct(newId));
    }
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!isUuid(id)) return res.status(404).json({ error: 'Product not found' });

  if (sub === 'stock') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    const delta = (req.body as { delta?: unknown } | undefined)?.delta;
    if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta as number) > 100_000) {
      throw new AdminError(400, 'Enter a whole number of units.');
    }
    return res.status(200).json({ stock: await adjustStock(id, delta as number) });
  }
  if (sub) return res.status(404).json({ error: 'Not found' });

  if (req.method === 'GET') {
    const product = await getAdminProduct(id);
    return product ? res.status(200).json(product) : res.status(404).json({ error: 'Product not found' });
  }
  if (req.method === 'PUT') {
    await saveProduct(id, parseProductInput(req.body));
    return res.status(200).json(await getAdminProduct(id));
  }
  if (req.method === 'DELETE') {
    await deleteProduct(id);
    return res.status(204).end();
  }
  return res.status(405).json({ error: 'Method not allowed' });
}

// ── /api/admin/categories[/:id | /order] ─────────────────────────────────────

async function handleCategories(req: VercelRequest, res: VercelResponse, id?: string) {
  if (!id) {
    if (req.method === 'GET') return res.status(200).json(await listAdminCategories());
    if (req.method === 'POST') return res.status(201).json(await createCategory(parseCategoryInput(req.body)));
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (id === 'order') {
    if (req.method !== 'PUT') return res.status(405).json({ error: 'Method not allowed' });
    return res.status(200).json(await reorderCategories(req.body));
  }
  if (!isUuid(id)) return res.status(404).json({ error: 'Category not found' });
  if (req.method === 'GET') {
    const category = await getAdminCategory(id);
    return category ? res.status(200).json(category) : res.status(404).json({ error: 'Category not found' });
  }
  if (req.method === 'PUT') return res.status(200).json(await updateCategory(id, parseCategoryInput(req.body)));
  if (req.method === 'DELETE') return res.status(200).json(await deleteCategory(id));
  return res.status(405).json({ error: 'Method not allowed' });
}

// ── /api/admin/customers[/:id] ───────────────────────────────────────────────

async function handleCustomers(req: VercelRequest, res: VercelResponse, id?: string) {
  if (!id) {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
    const status = q(req, 'status');
    return res.status(200).json(
      await listAdminCustomers({
        search: q(req, 'q'),
        blocked: status === 'blocked' ? true : status === 'active' ? false : undefined,
        page: page(req),
      }),
    );
  }
  if (!isUuid(id)) return res.status(404).json({ error: 'Customer not found' });
  if (req.method === 'GET') {
    const customer = await getAdminCustomer(id);
    return customer ? res.status(200).json(customer) : res.status(404).json({ error: 'Customer not found' });
  }
  if (req.method === 'PUT') return res.status(200).json(await updateAdminCustomer(id, req.body));
  if (req.method === 'DELETE') {
    await deleteCustomer(id);
    return res.status(204).end();
  }
  return res.status(405).json({ error: 'Method not allowed' });
}

// ── /api/admin/settings  (company details) ───────────────────────────────────

async function handleSettings(req: VercelRequest, res: VercelResponse, id?: string) {
  if (id === 'order-number') {
    if (req.method === 'GET') return res.status(200).json(await getOrderNumberSequence());
    if (req.method === 'PUT') {
      const { nextNumber } = (req.body ?? {}) as { nextNumber?: unknown };
      return res.status(200).json(await setNextOrderNumber(nextNumber));
    }
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (id) return res.status(404).json({ error: 'Not found' });
  if (req.method === 'GET') return res.status(200).json(await getCompanySettings());
  if (req.method === 'PUT') return res.status(200).json(await saveCompanySettings(parseCompanySettings(req.body)));
  return res.status(405).json({ error: 'Method not allowed' });
}

// ── /api/admin/pages[/:id]  (storefront information pages) ───────────────────

async function handlePages(req: VercelRequest, res: VercelResponse, id?: string) {
  if (!id) {
    if (req.method === 'GET') return res.status(200).json(await listAdminPages());
    if (req.method === 'POST') return res.status(201).json(await createPage(parsePageInput(req.body)));
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!isUuid(id)) return res.status(404).json({ error: 'Page not found' });
  if (req.method === 'GET') {
    const page = await getAdminPage(id);
    return page ? res.status(200).json(page) : res.status(404).json({ error: 'Page not found' });
  }
  if (req.method === 'PUT') return res.status(200).json(await updatePage(id, parsePageInput(req.body)));
  if (req.method === 'DELETE') {
    await deletePage(id);
    return res.status(204).end();
  }
  return res.status(405).json({ error: 'Method not allowed' });
}

// ── /api/admin/staff[/:id] ───────────────────────────────────────────────────

async function handleStaff(req: VercelRequest, res: VercelResponse, caller: TokenPayload, id?: string) {
  if (!id) {
    if (req.method === 'GET') return res.status(200).json(await listStaff());
    if (req.method === 'POST') return res.status(201).json(await createStaff(parseStaffInput(req.body, { creating: true })));
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!isUuid(id)) return res.status(404).json({ error: 'Account not found' });
  if (req.method === 'GET') {
    const member = await getStaff(id);
    return member ? res.status(200).json(member) : res.status(404).json({ error: 'Account not found' });
  }
  if (req.method === 'PUT') {
    return res.status(200).json(await updateStaff(id, parseStaffInput(req.body, { creating: false }), caller.sub));
  }
  if (req.method === 'DELETE') {
    await deleteStaff(id, caller.sub);
    return res.status(204).end();
  }
  return res.status(405).json({ error: 'Method not allowed' });
}

// ── /api/admin/orders[/:id] ──────────────────────────────────────────────────

async function handleOrders(req: VercelRequest, res: VercelResponse, id?: string, sub?: string) {
  if (!id) {
    if (req.method === 'POST') return res.status(201).json(await getOrder(await createOrder(req.body)));
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
    const status = q(req, 'status');
    const payment = q(req, 'payment');
    return res.status(200).json(
      await listOrders({
        search: q(req, 'q'),
        status: ORDER_STATUSES.includes(status as OrderStatus) ? (status as OrderStatus) : undefined,
        payment: PAYMENT_STATUSES.includes(payment as PaymentStatus) ? (payment as PaymentStatus) : undefined,
        customerId: isUuid(q(req, 'customer')) ? q(req, 'customer') : undefined,
        page: page(req),
      }),
    );
  }
  if (!isUuid(id)) return res.status(404).json({ error: 'Order not found' });
  if (sub === 'receipt') {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
    return sendReceipt(res, id);
  }
  if (sub === 'items') {
    if (req.method !== 'PUT') return res.status(405).json({ error: 'Method not allowed' });
    await editOrderItems(id, req.body);
    return res.status(200).json(await getOrder(id));
  }
  if (sub) return res.status(404).json({ error: 'Not found' });
  if (req.method === 'GET') {
    const order = await getOrder(id);
    return order ? res.status(200).json(order) : res.status(404).json({ error: 'Order not found' });
  }
  if (req.method === 'PATCH') {
    await updateOrder(id, req.body);
    return res.status(200).json(await getOrder(id));
  }
  if (req.method === 'PUT') {
    await updateOrderDetails(id, req.body);
    return res.status(200).json(await getOrder(id));
  }
  if (req.method === 'DELETE') {
    await deleteOrder(id);
    return res.status(204).end();
  }
  return res.status(405).json({ error: 'Method not allowed' });
}

// ── POST /api/admin/upload  { contentType, dataBase64 } → { url } ────────────
// The browser resizes before sending (core/services/upload.service.ts), so bodies stay well under
// Vercel's 4.5 MB request limit.

const UPLOAD_BUCKET = 'product-images';
const UPLOAD_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const UPLOAD_MAX_BYTES = 3 * 1024 * 1024;

/** The declared type must match the file's magic bytes, so nothing but images lands in the public bucket. */
function hasImageSignature(b: Buffer, type: string): boolean {
  switch (type) {
    case 'image/jpeg':
      return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    case 'image/png':
      return b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case 'image/webp':
      return b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP';
    default:
      return false;
  }
}

// ── /api/admin/cron/:job — called by Vercel Cron with "Authorization: Bearer <CRON_SECRET>" ──

async function handleCron(req: VercelRequest, res: VercelResponse, job: string | undefined) {
  res.setHeader('Cache-Control', 'no-store');
  const secret = process.env['CRON_SECRET'];
  const given = Buffer.from(req.headers.authorization ?? '');
  const expected = Buffer.from(`Bearer ${secret ?? ''}`);
  if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  switch (job) {
    case 'cleanup-images':
      return res.status(200).json(await cleanupOrphanImages({ dryRun: req.query['dryRun'] === '1' }));
    default:
      return res.status(404).json({ error: 'Not found' });
  }
}

async function handleUpload(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const { contentType, dataBase64 } = (req.body ?? {}) as { contentType?: string; dataBase64?: string };
  const ext = contentType ? UPLOAD_TYPES[contentType] : undefined;
  if (!ext) throw new AdminError(400, 'Use a JPEG, PNG or WebP image.');
  if (typeof dataBase64 !== 'string' || !dataBase64) throw new AdminError(400, 'No image received.');

  const buffer = Buffer.from(dataBase64, 'base64');
  if (buffer.length === 0 || buffer.length > UPLOAD_MAX_BYTES) throw new AdminError(400, 'Image is too large.');
  if (!hasImageSignature(buffer, contentType!)) throw new AdminError(400, 'That file isn’t a valid image.');

  const path = `products/${randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from(UPLOAD_BUCKET)
    .upload(path, buffer, { contentType, upsert: false, cacheControl: '31536000' });
  if (error) throw error;
  const { data } = supabase.storage.from(UPLOAD_BUCKET).getPublicUrl(path);
  return res.status(201).json({ url: data.publicUrl });
}

// ── /api/admin/me ────────────────────────────────────────────────────────────

async function handleMe(req: VercelRequest, res: VercelResponse, caller: TokenPayload) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const { data, error } = await supabase
    .from('staff_users')
    .select('id, email, name, role')
    .eq('id', caller.sub)
    .maybeSingle();
  if (error) throw error;
  if (!data) return res.status(401).json({ error: 'Session expired' });
  return res.status(200).json(data);
}
