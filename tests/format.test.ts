import { describe, expect, it } from 'vitest';
import { irrText, mult, pct, usd } from '../src/ui/format';

// One number style everywhere: compact money in KPIs and charts, full dollars with (parentheses) for negatives in tables.
describe('number formatting', () => {
  it('compact money never shows 1000K or 10.00M at the unit boundaries', () => {
    expect(usd(999_400, { compact: true })).toBe('$999K');
    expect(usd(999_600, { compact: true })).toBe('$1.00M');
    expect(usd(1_950_000, { compact: true })).toBe('$1.95M');
    expect(usd(9_996_000, { compact: true })).toBe('$10.0M');
    expect(usd(999.6, { compact: true })).toBe('$1K');
    expect(usd(-217_400, { compact: true })).toBe('-$217K');
    expect(usd(0, { compact: true })).toBe('$0');
  });
  it('full money uses thousands separators and accounting negatives', () => {
    expect(usd(2_218_302)).toBe('$2,218,302');
    expect(usd(-10_000)).toBe('($10,000)');
  });
  it('missing values render as an en dash, never NaN', () => {
    for (const f of [usd, pct, mult]) {
      expect(f(null)).toBe('–');
      expect(f(Number.NaN)).toBe('–');
    }
    expect(irrText(null)).toBe('Total loss');
    expect(irrText(0.2, false)).toBe('n/a');
    expect(pct(0.5432)).toBe('54.3%');
    expect(mult(1.789)).toBe('1.79x');
  });
});
