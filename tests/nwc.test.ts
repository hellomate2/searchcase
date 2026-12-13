import { describe, expect, it } from 'vitest';
import { blankNwc, decodeDeal, encodeDeal, exampleNwc, nwcOf, nwcPeg, nwcSummary, redFlags, runModel, sanitizeNwc, SAMPLES } from '../src/model';

describe('NWC peg', () => {
  const s = {
    v: 1 as const,
    periods: [
      { label: 'Q1', ar: 100, inventory: 50, ap: 40, accrued: 10 },
      { label: 'Q2', ar: 120, inventory: 60, ap: 50, accrued: 10 },
      { label: 'Q3', ar: 80, inventory: 40, ap: 30, accrued: 10 },
    ],
    closing: { label: 'Close', ar: 90, inventory: 50, ap: 45, accrued: 10 },
  };
  it('operating NWC = AR + inventory - AP - accrued', () => {
    expect(nwcOf(s.periods[0])).toBe(100);
  });
  it('peg is the trailing average; true-up = closing - peg', () => {
    expect(nwcPeg(s)).toBeCloseTo((100 + 120 + 80) / 3);
    const sm = nwcSummary(s, 1000);
    expect(sm.closingNwc).toBe(85);
    expect(sm.trueUp).toBeCloseTo(85 - 100);
    expect(sm.min).toBe(80);
    expect(sm.max).toBe(120);
    expect(sm.pctOfRevenue).toBeCloseTo(0.1);
    expect(nwcSummary(s, 0).pctOfRevenue).toBeNull();
    expect(nwcPeg({ ...s, periods: [] })).toBe(0);
  });
  it('example scales with revenue and blank starts at zero', () => {
    const e = exampleNwc(3_000_000);
    expect(e.periods).toHaveLength(12);
    const pct = nwcSummary(e, 3_000_000).pctOfRevenue!;
    expect(pct).toBeGreaterThan(0.03);
    expect(pct).toBeLessThan(0.2);
    expect(nwcSummary(blankNwc()).peg).toBe(0);
  });
  it('true-up flows into project cost, uses and cash needed at close', () => {
    const base = SAMPLES[0].inputs;
    const a = runModel(base);
    const b = runModel({ ...base, nwcTrueUp: 50_000 });
    expect(b.su.projectCostPreFee - a.su.projectCostPreFee).toBeCloseTo(50_000);
    expect(b.su.uses.find((u) => /NWC true-up/.test(u.label))?.amount).toBe(50_000);
    expect(b.su.totalEquity).toBeGreaterThan(a.su.totalEquity);
    expect(Math.abs(b.su.totalSources - b.su.totalUses)).toBeLessThan(0.01);
    const c = runModel({ ...base, nwcTrueUp: -30_000 });
    expect(c.su.projectCostPreFee - a.su.projectCostPreFee).toBeCloseTo(-30_000);
    // a true-up can't push project cost below zero
    const d = runModel({ ...base, nwcTrueUp: -1e9 });
    expect(d.su.projectCostPreFee).toBe(0);
  });
  it('flags a peg that was not applied, sanitizes shared data', () => {
    const base = SAMPLES[0].inputs;
    expect(redFlags(runModel({ ...base, nwc: s })).find((f) => f.id === 'nwc-not-applied')).toBeTruthy();
    expect(redFlags(runModel({ ...base, nwc: s, nwcTrueUp: -15 })).find((f) => f.id === 'nwc-not-applied')).toBeFalsy();
    const d = decodeDeal(encodeDeal({ ...base, nwc: s, nwcTrueUp: -15 }));
    expect(d?.nwc?.periods).toHaveLength(3);
    expect(d?.nwcTrueUp).toBe(-15);
    expect(sanitizeNwc({ periods: [] })).toBeNull();
    expect(sanitizeNwc({ periods: [{ ar: 'x', inventory: 5 }] })?.periods[0]).toMatchObject({ ar: 0, inventory: 5, label: 'P1' });
  });
});
