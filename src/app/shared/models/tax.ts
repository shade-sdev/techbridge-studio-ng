/** Sales tax on an order or quote, in cents, by type (zero where a tax doesn't apply). */
export interface TaxAmounts {
  gstCents: number;
  pstCents: number;
  qstCents: number;
  hstCents: number;
}

/** Percent rates that were applied, e.g. { gst: 5, pst: 0, qst: 9.975, hst: 0 }. */
export interface TaxRates {
  gst: number;
  pst: number;
  qst: number;
  hst: number;
}

export interface TaxLine {
  /** e.g. "GST (5%)" or "QST (9.975%)". */
  label: string;
  cents: number;
}

const TAXES = [
  { key: 'gst', cents: 'gstCents', name: 'GST' },
  { key: 'pst', cents: 'pstCents', name: 'PST' },
  { key: 'qst', cents: 'qstCents', name: 'QST' },
  { key: 'hst', cents: 'hstCents', name: 'HST' },
] as const;

/**
 * The tax rows to show under the subtotal: each tax that applies, with its rate. An order placed
 * before tax by province has no breakdown, so its total tax (if any) shows as one "Tax" row.
 */
export function taxLines(taxes: TaxAmounts | null | undefined, rates: TaxRates | null | undefined, taxCents = 0): TaxLine[] {
  const lines: TaxLine[] = [];
  for (const t of TAXES) {
    const cents = taxes?.[t.cents] ?? 0;
    const rate = rates?.[t.key] ?? 0;
    if (cents > 0 || rate > 0) lines.push({ label: rate > 0 ? `${t.name} (${formatRate(rate)})` : t.name, cents });
  }
  if (!lines.length && taxCents > 0) lines.push({ label: 'Tax', cents: taxCents });
  return lines;
}

/** 5 → "5%", 9.975 → "9.975%" (no trailing zeros). */
export function formatRate(rate: number): string {
  return `${Number(rate.toFixed(3))}%`;
}
