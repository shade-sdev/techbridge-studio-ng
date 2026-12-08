// Canadian shipping addresses. Keep in step with src/app/shared/models/canada.ts.
export const SHIP_COUNTRY = 'Canada';

export const PROVINCE_CODES = ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'] as const;

const POSTAL_CODE_RE = /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z] ?\d[ABCEGHJ-NPRSTV-Z]\d$/i;

/** Returns the province code, or null if it isn't one. */
export function parseProvince(v: unknown): string | null {
  const s = typeof v === 'string' ? v.trim().toUpperCase() : '';
  return (PROVINCE_CODES as readonly string[]).includes(s) ? s : null;
}

/** Returns "A1A 1A1", or null if it isn't a Canadian postal code. */
export function parsePostalCode(v: unknown): string | null {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!POSTAL_CODE_RE.test(s)) return null;
  const compact = s.replace(/\s+/g, '').toUpperCase();
  return `${compact.slice(0, 3)} ${compact.slice(3)}`;
}
