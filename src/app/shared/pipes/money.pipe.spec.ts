import { formatMoney } from './money.pipe';

describe('formatMoney', () => {
  it('shows whole dollars without cents', () => {
    expect(formatMoney(249900)).toBe('$2,499');
  });

  it('shows two decimals when cents are non-zero', () => {
    expect(formatMoney(34950)).toBe('$349.50');
  });
});
