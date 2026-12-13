import { describe, expect, it } from 'vitest';
import { SAMPLES, SBA, runModel } from '../src/model';
import { DEFAULT_SETTINGS, applyStructure, defaultGrid, dscrMessage, evaluate, optimize, type OptimizerSettings, type Structure } from '../src/model/optimizer';
import type { DealInputs } from '../src/model';

const hvac = SAMPLES.find((s) => s.id === 'hvac')!.inputs;
const settings = (over: Partial<OptimizerSettings> = {}): OptimizerSettings => ({ ...DEFAULT_SETTINGS, ...over });
const st = (equityPct: number, sellerNotePct: number, standbyYears: number): Structure => ({ equityPct, sellerNotePct, standbyYears });

/** Feasibility written out from the SOP rules and the model's raw outputs, independent of the optimizer's own checks. */
function feasibleByHand(i: DealInputs, s: Structure, set: OptimizerSettings): boolean {
  const m = runModel(applyStructure(i, s));
  const required = 0.1 * m.su.totalUses;
  const cash = m.su.totalEquity;
  const credit = s.standbyYears >= 10 ? Math.min(m.su.sellerNote, 0.5 * required) : 0;
  if (cash + credit < required - 0.5) return false;
  if (cash < 0.5 * required - 0.5) return false;
  if (m.su.seniorLoan > 5_000_000 + 0.5) return false;
  if (m.historicalDscr !== null && m.historicalDscr < 1.25 - 1e-9) return false;
  if (m.years.some((y) => y.dscr !== null && y.dscr < 1.25 - 1e-9)) return false;
  if (s.sellerNotePct > set.maxSellerNotePct + 1e-9) return false;
  if (s.sellerNotePct > 0 && !set.allowedStandbyYears.includes(s.standbyYears)) return false;
  return true;
}

describe('optimizer: constraints', () => {
  it('feasibility matches an independent hand check on every point of the default grid (HVAC)', () => {
    const set = settings();
    const grid = defaultGrid(set);
    expect(grid.length).toBeGreaterThan(1000);
    for (const g of grid) expect(evaluate(hvac, g, set).feasible, JSON.stringify(g)).toBe(feasibleByHand(hvac, g, set));
  });

  it('a seller note earns equity credit only on full standby, and at most half of the required injection', () => {
    const set = settings();
    const full = evaluate(hvac, st(0.06, 0.3, 10), set);
    expect(full.feasible).toBe(true);
    expect(full.injectionCredit).toBeCloseTo(0.5 * full.injectionRequired, 6);
    expect(full.injectionCash + full.injectionCredit).toBeGreaterThanOrEqual(full.injectionRequired - 0.5);
    const partial = evaluate(hvac, st(0.06, 0.3, 2), set);
    expect(partial.injectionCredit).toBe(0);
    expect(partial.failures.map((f) => f.code)).toContain('injection');
    expect(partial.failures.find((f) => f.code === 'injection')!.message).toMatch(/not on full standby/);
    expect(evaluate(hvac, st(0.05, 0, 0), set).failures.map((f) => f.code)).toContain('injection');
    expect(evaluate(hvac, st(0.1, 0, 0), set).failures.map((f) => f.code)).toContain('injection'); // 10% of cost before the financed fee is less than 10% of cost including it
    expect(evaluate(hvac, st(0.11, 0, 0), set).failures.map((f) => f.code)).not.toContain('injection');
  });

  it('enforces the $5M loan cap', () => {
    const big: DealInputs = { ...hvac, purchasePrice: 9_000_000, askingPrice: 9_000_000, revenue: 24_000_000, reportedEarnings: 3_000_000, addbacks: [] };
    const c = evaluate(big, st(0.1, 0, 0), settings());
    expect(c.loan).toBeCloseTo(SBA.maxLoan, 6);
    expect(c.failures.find((f) => f.code === 'cap')!.message).toMatch(/over the \$5,000,000 cap/);
    expect(c.failures.map((f) => f.code)).toContain('cap');
    expect(evaluate(hvac, st(0.11, 0, 0), settings()).failures.map((f) => f.code)).not.toContain('cap');
  });

  it('enforces DSCR >= 1.25x in every year, not only the first', () => {
    const rich: DealInputs = { ...hvac, purchasePrice: 4_500_000, askingPrice: 4_500_000 };
    const c = evaluate(rich, st(0.11, 0, 0), settings());
    expect(c.failures.map((f) => f.code)).toContain('dscr');
    expect(c.failures.find((f) => f.code === 'dscr')!.message).toMatch(/1\.25x the lender needs every year/);
    // A structure whose year-1 DSCR passes but a later year dips below must still fail: shrink margins so EBITDA falls.
    const fading: DealInputs = { ...hvac, marginChange: -0.005, revenueGrowth: -0.03 };
    const m = runModel(applyStructure(fading, st(0.11, 0, 0)));
    const later = m.years.some((y, k) => k > 0 && y.dscr !== null && y.dscr < 1.25);
    const first = (m.years[0].dscr ?? 9) >= 1.25 && (m.historicalDscr ?? 9) >= 1.25;
    expect(first && later).toBe(true);
    expect(evaluate(fading, st(0.1, 0, 0), settings()).feasible).toBe(false);
  });

  it('applies the seller-note limits the user sets', () => {
    const tight = settings({ maxSellerNotePct: 0.1, allowedStandbyYears: [10] });
    const r = optimize(hvac, tight);
    expect(r.ranked.length).toBeGreaterThan(0);
    for (const c of r.ranked) {
      expect(c.structure.sellerNotePct).toBeLessThanOrEqual(0.1 + 1e-9);
      if (c.structure.sellerNotePct > 0) expect(c.structure.standbyYears).toBe(10);
    }
    const none = optimize(hvac, settings({ maxSellerNotePct: 0 }));
    expect(none.best!.structure.sellerNotePct).toBe(0);
    expect(none.best!.structure.equityPct).toBeGreaterThanOrEqual(0.1 - 1e-9);
    const over = evaluate(hvac, st(0.1, 0.3, 10), settings({ maxSellerNotePct: 0.2 }));
    expect(over.failures.map((f) => f.code)).toContain('note-size');
    const badStandby = evaluate(hvac, st(0.1, 0.1, 5), settings());
    expect(badStandby.failures.map((f) => f.code)).toContain('standby');
  });

  it('removes any earnout and says so (SBA 7(a) does not allow one)', () => {
    const withEarnout: DealInputs = { ...hvac, earnoutAmount: 250_000, earnoutYear: 2, earnoutEbitdaTarget: 500_000 };
    const r = optimize(withEarnout);
    expect(r.earnoutRemoved).toBe(250_000);
    expect(applyStructure(withEarnout, r.best!.structure).earnoutAmount).toBe(0);
  });

  it('does not apply to a conventional loan', () => {
    const r = optimize({ ...hvac, seniorType: 'conventional' });
    expect(r.applicable).toBe(false);
    expect(r.notApplicable).toMatch(/SBA 7\(a\)/);
    expect(r.candidates).toHaveLength(0);
  });
});

describe('optimizer: optimality on a small brute-force grid', () => {
  const grid: Structure[] = [];
  for (const e of [0.04, 0.06, 0.08, 0.1, 0.15, 0.2, 0.3]) for (const n of [0, 0.1, 0.2, 0.3]) for (const y of n === 0 ? [0] : [0, 10]) grid.push(st(e, n, y));

  for (const sample of ['hvac', 'dental', 'laundromat']) {
    const inputs = SAMPLES.find((s) => s.id === sample)!.inputs;
    it(sample + ': best by IRR and best by minimum cash equal the brute-force optimum', () => {
      const set = settings({ allowedStandbyYears: [0, 10] });
      const ok = grid.filter((g) => feasibleByHand(inputs, g, set)).map((g) => ({ g, m: runModel(applyStructure(inputs, g)) }));
      expect(ok.length).toBeGreaterThan(0);
      const maxIrr = Math.max(...ok.map((o) => o.m.headlineIrr ?? -Infinity));
      const minCash = Math.min(...ok.map((o) => o.m.su.totalEquity));
      const byIrr = optimize(inputs, { ...set, objective: 'irr' }, grid);
      const byCash = optimize(inputs, { ...set, objective: 'cash' }, grid);
      expect(byIrr.ranked).toHaveLength(ok.length);
      expect(byIrr.best!.irr).toBeCloseTo(maxIrr, 12);
      expect(byCash.best!.cashIn).toBeCloseTo(minCash, 6);
      // Nothing infeasible sneaks into the ranking, and the ranking is sorted.
      for (const c of byIrr.ranked) expect(feasibleByHand(inputs, c.structure, set)).toBe(true);
      for (let k = 1; k < byIrr.ranked.length; k++) expect(byIrr.ranked[k - 1].irr!).toBeGreaterThanOrEqual(byIrr.ranked[k].irr! - 1e-12);
      for (let k = 1; k < byCash.ranked.length; k++) expect(byCash.ranked[k - 1].cashIn).toBeLessThanOrEqual(byCash.ranked[k].cashIn + 1e-9);
    });
  }

  it('the frontier is the best IRR at each cash level, with cash rising and nothing beaten at its own level', () => {
    const r = optimize(hvac, settings(), grid);
    expect(r.frontier.length).toBeGreaterThan(2);
    for (let k = 1; k < r.frontier.length; k++) expect(r.frontier[k].cashIn).toBeGreaterThan(r.frontier[k - 1].cashIn);
    for (const f of r.frontier) {
      const same = r.ranked.filter((c) => Math.abs(c.structure.equityPct - f.structure.equityPct) < 1e-9);
      expect(Math.max(...same.map((c) => c.irr ?? -Infinity))).toBeCloseTo(f.irr!, 12);
    }
    // More of your own money never raises the best IRR.
    for (let k = 1; k < r.frontier.length; k++) expect(r.frontier[k].irr!).toBeLessThanOrEqual(r.frontier[k - 1].irr! + 1e-9);
  });

  it('applying the best structure reproduces its numbers in the model', () => {
    const r = optimize(hvac);
    const m = runModel(applyStructure(hvac, r.best!.structure));
    expect(m.su.totalEquity).toBeCloseTo(r.best!.cashIn, 6);
    expect(m.su.seniorLoan).toBeCloseTo(r.best!.loan, 6);
    expect(m.headlineIrr).toBeCloseTo(r.best!.irr!, 12);
    expect(m.sba!.injectionOk).toBe(true);
    expect(m.minDscr!).toBeGreaterThanOrEqual(1.25);
    expect(m.historicalDscr!).toBeGreaterThanOrEqual(1.25);
  });
});

describe('optimizer: an infeasible case is explained', () => {
  const rich: DealInputs = { ...hvac, purchasePrice: 9_000_000, askingPrice: 9_000_000 };
  it('no structure passes, DSCR is named as the binding constraint, and the price that would pass really does', () => {
    const r = optimize(rich);
    expect(r.ranked).toHaveLength(0);
    expect(r.best).toBeNull();
    expect(r.infeasible).not.toBeNull();
    const text = r.infeasible!.lines.join(' ');
    expect(text).toMatch(/No structure on the search grid meets every constraint/);
    expect(text).toMatch(/binding constraint is DSCR/);
    expect(r.failureCounts[0].code).toBe('dscr');
    expect(r.failureCounts[0].count).toBe(r.candidates.length);
    const price = r.infeasible!.priceThatPasses!;
    expect(price).toBeGreaterThan(0);
    expect(price).toBeLessThan(9_000_000);
    expect(text).toContain(Math.round(price).toLocaleString('en-US'));
    // Re-run at the suggested price: the same financing mix now clears the DSCR test.
    const ok = runModel(applyStructure({ ...rich, purchasePrice: price }, r.infeasible!.nearest!.structure));
    expect(ok.historicalDscr!).toBeGreaterThan(0);
    const fixed = optimize({ ...rich, purchasePrice: price });
    expect(fixed.best).not.toBeNull();
    expect(r.infeasible!.priceStructure).toEqual(fixed.best!.structure);
    // And the price really is a ceiling: well above it nothing passes.
    expect(optimize({ ...rich, purchasePrice: Math.round(price * 1.25) }).best).toBeNull();
  });

  it('a deal that is infeasible only for equity says how much is short', () => {
    const r = optimize(hvac, settings(), [st(0.05, 0, 0), st(0.07, 0, 0)]);
    expect(r.ranked).toHaveLength(0);
    expect(r.failureCounts[0].code).toBe('injection');
    expect(r.failureCounts[0].example).toMatch(/short by \$/);
    expect(r.infeasible!.lines.join(' ')).toMatch(/fail on: Equity injection is short/);
  });

  it('words the DSCR failure cleanly: the historical figure is named once', () => {
    expect(dscrMessage(0.61, 0, 0.61)).toBe('Historical DSCR is 0.61x, below the 1.25x the lender needs every year.');
    expect(dscrMessage(1.1, 3, 1.4)).toBe('DSCR falls to 1.10x in year 3 (historical 1.40x), below the 1.25x the lender needs every year.');
    const rich = optimize({ ...hvac, purchasePrice: 9_000_000, askingPrice: 9_000_000 });
    const msgs = rich.candidates.flatMap((c) => c.failures.filter((f) => f.code === 'dscr').map((f) => f.message));
    expect(msgs.length).toBe(1332);
    for (const s of msgs) expect(s).not.toMatch(/historical test \(historical/);
    expect(rich.infeasible!.lines.join(' ')).toContain('1,332 fail on: Historical DSCR is 0.61x, below the 1.25x the lender needs every year.');
  });
});
