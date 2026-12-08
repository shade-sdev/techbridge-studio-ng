import { formatRate, taxLines } from './tax';

describe('taxLines', () => {
  it('lists Quebec GST and QST with their rates (receipt BRN-…-000077: $429.90)', () => {
    expect(
      taxLines({ gstCents: 2150, pstCents: 0, qstCents: 4288, hstCents: 0 }, { gst: 5, pst: 0, qst: 9.975, hst: 0 }, 6438),
    ).toEqual([
      { label: 'GST (5%)', cents: 2150 },
      { label: 'QST (9.975%)', cents: 4288 },
    ]);
  });

  it('shows a single HST row in harmonized provinces', () => {
    expect(taxLines({ gstCents: 0, pstCents: 0, qstCents: 0, hstCents: 1300 }, { gst: 0, pst: 0, qst: 0, hst: 13 }, 1300)).toEqual([
      { label: 'HST (13%)', cents: 1300 },
    ]);
  });

  it('keeps a row whose rate applies even when the amount rounds to zero', () => {
    expect(taxLines({ gstCents: 0, pstCents: 0, qstCents: 0, hstCents: 0 }, { gst: 5, pst: 0, qst: 0, hst: 0 })).toEqual([
      { label: 'GST (5%)', cents: 0 },
    ]);
  });

  it('falls back to one Tax row for orders placed before the breakdown existed', () => {
    expect(taxLines(null, null, 450)).toEqual([{ label: 'Tax', cents: 450 }]);
    expect(taxLines(null, null, 0)).toEqual([]);
  });
});

describe('formatRate', () => {
  it('drops trailing zeros', () => {
    expect(formatRate(5)).toBe('5%');
    expect(formatRate(9.975)).toBe('9.975%');
    expect(formatRate(14.0)).toBe('14%');
  });
});
