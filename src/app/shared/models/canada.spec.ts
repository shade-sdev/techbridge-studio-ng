import { POSTAL_CODE_RE, formatPostalCode, provinceName } from './canada';

describe('canada', () => {
  it('accepts Canadian postal codes with or without the space, in any case', () => {
    for (const code of ['K1A 0B1', 'k1a0b1', 'M5V 3L9', 'T2P1J9']) expect(POSTAL_CODE_RE.test(code)).toBe(true);
  });

  it('rejects US ZIP codes and letters Canada Post never uses', () => {
    for (const code of ['90210', '12345-6789', 'D1A 0B1', 'W1A 0B1', 'K1A 0B', 'K1A-0B1']) expect(POSTAL_CODE_RE.test(code)).toBe(false);
  });

  it('formats as "A1A 1A1" and names provinces', () => {
    expect(formatPostalCode(' k1a0b1 ')).toBe('K1A 0B1');
    expect(provinceName('QC')).toBe('Quebec');
  });
});
