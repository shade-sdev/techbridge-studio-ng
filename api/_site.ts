// Company details (Settings → Company) and storefront information pages (Settings → Pages).
// Company details feed the receipt/invoice PDF (_receipt.ts), the storefront footer and the
// {{company.*}} / {{privacy.*}} placeholders in page bodies.
// Shapes mirror src/app/shared/models/site.models.ts.
import { supabase } from './_supabase.js';
import { AdminError, slugify } from './_admin-products.js';

// ── Company settings ─────────────────────────────────────────────────────────

export interface CompanySettings {
  storeName: string;
  businessAddress: string;
  businessEmail: string;
  businessPhone: string;
  businessWebsite: string;
  supportEmail: string;
  gstNumber: string;
  qstNumber: string;
  paymentInstructions: string;
  privacyOfficerName: string;
  privacyOfficerEmail: string;
}

const SETTINGS_COLS =
  'store_name, business_address, business_email, business_phone, business_website, support_email, gst_number, qst_number, payment_instructions, privacy_officer_name, privacy_officer_email';

type Row = Record<string, unknown>;
const s = (v: unknown) => (typeof v === 'string' ? v : '');

function toSettings(r: Row | null): CompanySettings {
  return {
    storeName: s(r?.['store_name']) || 'TechBridge Studio',
    businessAddress: s(r?.['business_address']),
    businessEmail: s(r?.['business_email']),
    businessPhone: s(r?.['business_phone']),
    businessWebsite: s(r?.['business_website']),
    supportEmail: s(r?.['support_email']),
    gstNumber: s(r?.['gst_number']),
    qstNumber: s(r?.['qst_number']),
    paymentInstructions: s(r?.['payment_instructions']),
    privacyOfficerName: s(r?.['privacy_officer_name']),
    privacyOfficerEmail: s(r?.['privacy_officer_email']),
  };
}

export async function getCompanySettings(): Promise<CompanySettings> {
  const { data, error } = await supabase.from('store_settings').select(SETTINGS_COLS).maybeSingle();
  if (error) throw error;
  return toSettings(data as Row | null);
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^[0-9+().\-\s]{7,25}$/;
const WEBSITE = /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i;
/** GST/HST business number: 9 digits + RT + 4 digits. QST: 10 digits + TQ + 4 digits. Spaces allowed. */
const GST = /^\d{9}\s?RT\s?\d{4}$/i;
const QST = /^\d{10}\s?TQ\s?\d{4}$/i;

export function parseCompanySettings(body: unknown): CompanySettings {
  const b = (body ?? {}) as Row;
  const str = (k: string, max: number, label: string) => {
    const v = typeof b[k] === 'string' ? (b[k] as string).trim() : '';
    if (v.length > max) throw new AdminError(400, `${label} must be ${max} characters or fewer.`, k);
    return v;
  };
  const optional = (k: string, max: number, label: string, re: RegExp, message: string) => {
    const v = str(k, max, label);
    if (v && !re.test(v)) throw new AdminError(400, message, k);
    return v;
  };

  const storeName = str('storeName', 80, 'Business name');
  if (!storeName) throw new AdminError(400, 'Business name is required.', 'storeName');

  const businessAddress = str('businessAddress', 300, 'Address')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');
  if (businessAddress.split('\n').length > 5) throw new AdminError(400, 'Use at most 5 lines.', 'businessAddress');

  return {
    storeName,
    businessAddress,
    businessEmail: optional('businessEmail', 120, 'Email', EMAIL, 'Enter a valid email address.'),
    businessPhone: optional('businessPhone', 25, 'Phone', PHONE, 'Enter a valid phone number.'),
    businessWebsite: optional('businessWebsite', 120, 'Website', WEBSITE, 'Enter a website like techbridge.studio.'),
    supportEmail: optional('supportEmail', 120, 'Support email', EMAIL, 'Enter a valid email address.'),
    gstNumber: optional('gstNumber', 20, 'GST/HST number', GST, 'Use the format 123456789 RT 0001.').toUpperCase(),
    qstNumber: optional('qstNumber', 20, 'QST number', QST, 'Use the format 1234567890 TQ 0001.').toUpperCase(),
    paymentInstructions: str('paymentInstructions', 1000, 'Payment instructions'),
    privacyOfficerName: str('privacyOfficerName', 80, 'Name'),
    privacyOfficerEmail: optional('privacyOfficerEmail', 120, 'Email', EMAIL, 'Enter a valid email address.'),
  };
}

export async function saveCompanySettings(input: CompanySettings): Promise<CompanySettings> {
  const nul = (v: string) => v || null;
  const { error } = await supabase
    .from('store_settings')
    .update({
      store_name: input.storeName,
      business_address: nul(input.businessAddress),
      business_email: nul(input.businessEmail),
      business_phone: nul(input.businessPhone),
      business_website: nul(input.businessWebsite),
      support_email: nul(input.supportEmail),
      gst_number: nul(input.gstNumber),
      qst_number: nul(input.qstNumber),
      payment_instructions: nul(input.paymentInstructions),
      privacy_officer_name: nul(input.privacyOfficerName),
      privacy_officer_email: nul(input.privacyOfficerEmail),
    })
    .eq('id', true);
  if (error) throw error;
  return getCompanySettings();
}

// ── Pages ────────────────────────────────────────────────────────────────────

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export interface PageInput {
  title: string;
  slug: string;
  summary: string;
  body: string;
  isPublished: boolean;
  showInFooter: boolean;
  sortOrder: number;
}

export interface AdminPage extends PageInput {
  id: string;
  updatedAt: string;
}

const PAGE_COLS = 'id, slug, title, summary, body, is_published, show_in_footer, sort_order, updated_at';

function toPage(r: Row): AdminPage {
  return {
    id: r['id'] as string,
    slug: r['slug'] as string,
    title: r['title'] as string,
    summary: s(r['summary']),
    body: s(r['body']),
    isPublished: r['is_published'] === true,
    showInFooter: r['show_in_footer'] === true,
    sortOrder: (r['sort_order'] as number) ?? 0,
    updatedAt: r['updated_at'] as string,
  };
}

/** Admin list: everything but the body (it can be long). */
export async function listAdminPages(): Promise<Omit<AdminPage, 'body'>[]> {
  const { data, error } = await supabase
    .from('site_pages')
    .select('id, slug, title, summary, is_published, show_in_footer, sort_order, updated_at')
    .order('sort_order')
    .order('title');
  if (error) throw error;
  return (data ?? []).map((r) => {
    const { body: _, ...page } = toPage(r as Row);
    return page;
  });
}

export async function getAdminPage(id: string): Promise<AdminPage | null> {
  const { data, error } = await supabase.from('site_pages').select(PAGE_COLS).eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? toPage(data as Row) : null;
}

export function parsePageInput(body: unknown): PageInput {
  const b = (body ?? {}) as Row;
  const str = (k: string) => (typeof b[k] === 'string' ? (b[k] as string).trim() : '');

  const title = str('title');
  if (!title) throw new AdminError(400, 'Title is required.', 'title');
  if (title.length > 120) throw new AdminError(400, 'Title must be 120 characters or fewer.', 'title');

  const slug = str('slug').toLowerCase() || slugify(title).slice(0, 80).replace(/-+$/, '');
  if (!SLUG.test(slug) || slug.length > 80) {
    throw new AdminError(400, 'Use lowercase letters, numbers and single hyphens.', 'slug');
  }

  const summary = str('summary');
  if (summary.length > 300) throw new AdminError(400, 'Summary must be 300 characters or fewer.', 'summary');

  // Keep the body's own line breaks; only normalise Windows newlines and trailing space.
  const pageBody = (typeof b['body'] === 'string' ? (b['body'] as string) : '').replace(/\r\n?/g, '\n').trimEnd();
  if (pageBody.length > 60_000) throw new AdminError(400, 'The page is too long (60,000 characters at most).', 'body');

  const sortOrder = Number(b['sortOrder'] ?? 0);
  if (!Number.isInteger(sortOrder) || Math.abs(sortOrder) > 100_000) {
    throw new AdminError(400, 'Enter a whole number.', 'sortOrder');
  }

  return {
    title,
    slug,
    summary,
    body: pageBody,
    isPublished: b['isPublished'] === true,
    showInFooter: b['showInFooter'] !== false,
    sortOrder,
  };
}

function toRow(p: PageInput) {
  return {
    title: p.title,
    slug: p.slug,
    summary: p.summary,
    body: p.body,
    is_published: p.isPublished,
    show_in_footer: p.showInFooter,
    sort_order: p.sortOrder,
  };
}

function mapWriteError(error: { code?: string; message: string }): never {
  if (error.code === '23505') throw new AdminError(409, 'Another page already uses this URL.', 'slug');
  if (error.code === '23514') throw new AdminError(400, 'Use lowercase letters, numbers and single hyphens.', 'slug');
  throw error;
}

export async function createPage(input: PageInput): Promise<AdminPage> {
  const { data, error } = await supabase.from('site_pages').insert(toRow(input)).select(PAGE_COLS).single();
  if (error) mapWriteError(error);
  return toPage(data as Row);
}

export async function updatePage(id: string, input: PageInput): Promise<AdminPage> {
  const { data, error } = await supabase.from('site_pages').update(toRow(input)).eq('id', id).select(PAGE_COLS).maybeSingle();
  if (error) mapWriteError(error);
  if (!data) throw new AdminError(404, 'Page not found');
  return toPage(data as Row);
}

export async function deletePage(id: string): Promise<void> {
  const { error, count } = await supabase.from('site_pages').delete({ count: 'exact' }).eq('id', id);
  if (error) throw error;
  if (!count) throw new AdminError(404, 'Page not found');
}

// ── Storefront ───────────────────────────────────────────────────────────────

/** Public company details: what the footer and page placeholders show. Never tax numbers or internal notes. */
export interface PublicCompany {
  name: string;
  addressLines: string[];
  email: string | null;
  phone: string | null;
  website: string | null;
  privacyOfficerName: string | null;
  privacyOfficerEmail: string | null;
}

export interface SiteInfo {
  company: PublicCompany;
  /** Published pages flagged for the footer, in display order. */
  footerPages: { slug: string; title: string }[];
}

export interface PublicPage {
  slug: string;
  title: string;
  summary: string;
  body: string;
  updatedAt: string;
}

function publicCompany(c: CompanySettings): PublicCompany {
  const email = c.businessEmail || c.supportEmail || null;
  return {
    name: c.storeName,
    addressLines: c.businessAddress.split('\n').filter(Boolean),
    email,
    phone: c.businessPhone || null,
    website: c.businessWebsite || null,
    privacyOfficerName: c.privacyOfficerName || null,
    privacyOfficerEmail: c.privacyOfficerEmail || email,
  };
}

export async function getSiteInfo(): Promise<SiteInfo> {
  const [company, pages] = await Promise.all([
    getCompanySettings(),
    supabase
      .from('site_pages')
      .select('slug, title')
      .eq('is_published', true)
      .eq('show_in_footer', true)
      .order('sort_order')
      .order('title'),
  ]);
  if (pages.error) throw pages.error;
  return {
    company: publicCompany(company),
    footerPages: (pages.data ?? []).map((p) => ({ slug: p.slug as string, title: p.title as string })),
  };
}

export async function getPublishedPage(slug: string): Promise<PublicPage | null> {
  if (!SLUG.test(slug) || slug.length > 80) return null;
  const { data, error } = await supabase
    .from('site_pages')
    .select('slug, title, summary, body, updated_at')
    .eq('slug', slug)
    .eq('is_published', true)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    slug: data.slug as string,
    title: data.title as string,
    summary: s(data.summary),
    body: s(data.body),
    updatedAt: data.updated_at as string,
  };
}

/** For the sitemap. */
export async function listPublishedPageSlugs(): Promise<{ slug: string; updatedAt: string }[]> {
  const { data, error } = await supabase.from('site_pages').select('slug, updated_at').eq('is_published', true);
  if (error) throw error;
  return (data ?? []).map((p) => ({ slug: p.slug as string, updatedAt: p.updated_at as string }));
}
