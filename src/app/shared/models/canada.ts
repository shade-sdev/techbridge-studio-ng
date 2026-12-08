/** TechBridge ships within Canada only. Keep in step with api/_canada.ts. */
export const SHIP_COUNTRY = 'Canada';

export const PROVINCES = [
  { code: 'AB', name: 'Alberta' },
  { code: 'BC', name: 'British Columbia' },
  { code: 'MB', name: 'Manitoba' },
  { code: 'NB', name: 'New Brunswick' },
  { code: 'NL', name: 'Newfoundland and Labrador' },
  { code: 'NS', name: 'Nova Scotia' },
  { code: 'NT', name: 'Northwest Territories' },
  { code: 'NU', name: 'Nunavut' },
  { code: 'ON', name: 'Ontario' },
  { code: 'PE', name: 'Prince Edward Island' },
  { code: 'QC', name: 'Quebec' },
  { code: 'SK', name: 'Saskatchewan' },
  { code: 'YT', name: 'Yukon' },
] as const;

export type ProvinceCode = (typeof PROVINCES)[number]['code'];

/** Canada Post format: A1A 1A1 (D, F, I, O, Q, U never used; W, Z never first). Space optional when typing. */
export const POSTAL_CODE_RE = /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z] ?\d[ABCEGHJ-NPRSTV-Z]\d$/i;

/** "k1a0b1" → "K1A 0B1". Leaves anything that isn't a postal code as typed (validation reports it). */
export function formatPostalCode(raw: string): string {
  const compact = raw.replace(/\s+/g, '').toUpperCase();
  return compact.length === 6 ? `${compact.slice(0, 3)} ${compact.slice(3)}` : raw.trim().toUpperCase();
}

export function provinceName(code: string | undefined | null): string {
  return PROVINCES.find((p) => p.code === code)?.name ?? code ?? '';
}
