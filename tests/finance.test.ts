import { describe, expect, it } from 'vitest';
import { amortize, cumulative, irr, npv, pmt } from '../src/model/finance';

describe('pmt', () => {
  it('matches Excel PMT for a 30-year mortgage', () => {
    // =PMT(6%/12,360,-100000) = 599.5505...
    expect(pmt(0.06 / 12, 360, 100_000)).toBeCloseTo(599.5505, 3);
  });
  it('handles zero rate', () => {
    expect(pmt(0, 10, 1000)).toBe(100);
  });
  it('returns 0 for empty loans', () => {
    expect(pmt(0.05, 10, 0)).toBe(0);
  });
});

describe('amortize', () => {
  const rows = amortize(1_000_000, 0.1 / 12, 120);
  it('fully repays principal with no balloon', () => {
    const totalPrincipal = rows.reduce((s, r) => s + r.principal, 0);
    expect(totalPrincipal).toBeCloseTo(1_000_000, 4);
    expect(rows[rows.length - 1].balance).toBe(0);
  });
  it('has level payments', () => {
    const p = rows[0].payment;
    for (const r of rows) expect(r.payment).toBeCloseTo(p, 6);
  });
  it('first-month interest is balance x monthly rate', () => {
    expect(rows[0].interest).toBeCloseTo((1_000_000 * 0.1) / 12, 6);
  });
  it('cumulative interest for year 1 matches Excel CUMIPMT', () => {
    // =-CUMIPMT(10%/12,120,1000000,1,12,0) = 97,239.04 (verified by recalculating in LibreOffice Calc)
    expect(cumulative(1_000_000, 0.1 / 12, 120, 1, 12).interest).toBeCloseTo(97239.0434, 3);
  });
});

describe('irr', () => {
  it('simple one-period return', () => {
    expect(irr([-100, 110])).toBeCloseTo(0.1, 10);
  });
  it('matches Excel IRR on uneven flows', () => {
    // =IRR({-1000,300,400,500}) = 0.0889633947
    expect(irr([-1000, 300, 400, 500])).toBeCloseTo(0.0889633947, 8);
  });
  it('is the root of NPV', () => {
    const f = [-2_500_000, 0, 0, 0, 0, 9_000_000];
    const r = irr(f)!;
    expect(Math.abs(npv(r, f))).toBeLessThan(1e-4);
    expect(r).toBeCloseTo(Math.pow(9 / 2.5, 1 / 5) - 1, 8);
  });
  it('handles leading zero periods (search capital timing)', () => {
    expect(irr([0, -100, 0, 121])).toBeCloseTo(irr([-100, 0, 121])!, 10);
    expect(irr([-100, 0, 121])).toBeCloseTo(0.1, 8);
  });
  it('handles total loss and negative returns', () => {
    expect(irr([-100, 0, 0, 0])).toBeNull();
    expect(irr([-100, 50])).toBeCloseTo(-0.5, 8);
  });
  it('returns null without a sign change', () => {
    expect(irr([100, 100])).toBeNull();
    expect(irr([0, 0])).toBeNull();
  });
});
