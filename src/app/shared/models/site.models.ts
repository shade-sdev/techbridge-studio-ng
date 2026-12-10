// Company details and storefront information pages. Shapes mirror api/_site.ts.

/** Settings → Company (backoffice). Also printed on receipts and invoices. */
export interface CompanySettings {
  storeName: string;
  /** One line per address line. */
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

/** Current-year invoice/order numbering sequence, administered from Settings → Company. */
export interface OrderNumberSequence {
  year: number;
  lastNumber: number;
  nextNumber: number;
}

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

export type AdminPageSummary = Omit<AdminPage, 'body'>;

/** Public company details (footer, page placeholders). */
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
  footerPages: { slug: string; title: string }[];
}

export interface PublicPage {
  slug: string;
  title: string;
  summary: string;
  body: string;
  updatedAt: string;
}

export const PAGE_SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** The placeholders page text can use, with what they're filled from. */
export const PAGE_PLACEHOLDERS: readonly { token: string; label: string }[] = [
  { token: '{{company.name}}', label: 'Business name' },
  { token: '{{company.address}}', label: 'Address, on one line' },
  { token: '{{company.email}}', label: 'Business email' },
  { token: '{{company.phone}}', label: 'Phone' },
  { token: '{{company.website}}', label: 'Website' },
  { token: '{{privacy.name}}', label: 'Privacy officer' },
  { token: '{{privacy.email}}', label: 'Privacy officer email' },
];

export type PlaceholderValues = Record<string, string>;

/**
 * Values for the placeholders. With `fallbacks` (the storefront), a missing privacy officer reads
 * "our privacy officer" rather than leaving a gap; without (backoffice warnings), it stays empty.
 */
export function placeholderValues(c: PublicCompany, fallbacks = true): PlaceholderValues {
  return {
    'company.name': c.name,
    'company.address': c.addressLines.join(', '),
    'company.email': c.email ?? '',
    'company.phone': c.phone ?? '',
    'company.website': c.website ?? '',
    'privacy.name': c.privacyOfficerName ?? (fallbacks ? 'our privacy officer' : ''),
    'privacy.email': c.privacyOfficerEmail ?? c.email ?? '',
  };
}

/** Same values, from the backoffice form (so the preview follows unsaved edits too). */
export function placeholderValuesFromSettings(s: CompanySettings, fallbacks = true): PlaceholderValues {
  const email = s.businessEmail || s.supportEmail;
  return placeholderValues({
    name: s.storeName,
    addressLines: s.businessAddress.split('\n').map((l) => l.trim()).filter(Boolean),
    email: email || null,
    phone: s.businessPhone || null,
    website: s.businessWebsite || null,
    privacyOfficerName: s.privacyOfficerName || null,
    privacyOfficerEmail: s.privacyOfficerEmail || email || null,
  }, fallbacks);
}

const PLACEHOLDER = /\{\{\s*([a-z]+\.[a-z]+)\s*\}\}/g;

/** Replaces {{company.*}} / {{privacy.*}} placeholders. Unknown or unset ones become empty. */
export function fillPlaceholders(text: string, values: PlaceholderValues): string {
  return text.replace(PLACEHOLDER, (_, key: string) => values[key] ?? '');
}

/** Placeholders the text uses that have no value yet (to warn in the backoffice). */
export function missingPlaceholders(text: string, values: PlaceholderValues): string[] {
  const missing = new Set<string>();
  for (const [, key] of text.matchAll(PLACEHOLDER)) if (!values[key]) missing.add(key);
  return [...missing];
}
