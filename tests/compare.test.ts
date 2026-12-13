import { describe, expect, it } from 'vitest';
import { SAMPLES, runModel } from '../src/model';
import { CASES } from '../src/model/cases';
import { bestIndex, compareDeals, METRICS, paybackYear, sbaStatus, verdict } from '../src/model/compare';
import { applyStructure } from '../src/model/optimizer';
import type { DealInputs } from '../src/model';

const hvac = SAMPLES.find((s) => s.id === 'hvac')!.inputs;
const variant = (key: string) => {
  const [c, v] = key.split('.');
  return CASES.find((x) => x.id === c)!.variants.find((x) => x.id === v)!.inputs;
};
const four = () => [
  { id: 'pest', name: 'Pest', inputs: variant('pest.listed') },
  { id: 'grill', name: 'Grill (after QoE)', inputs: variant('grill.qoe') },
  { id: 'collision', name: 'Collision (restructured)', inputs: variant('collision.restructured') },
  { id: 'hvac', name: 'HVAC', inputs: hvac },
];

describe('compare: SBA constraints as structured', () => {
  it('passes or fails each deal the way a hand check of the SOP rules does', () => {
    for (const d of four()) {
      const m = runModel({ ...d.inputs, earnoutAmount: 0 });
      const sba = m.sba!;
      const dscrs = [m.historicalDscr, ...m.years.map((y) => y.dscr)].filter((x): x is number => x !== null);
      const byHand =
        sba.cashInjection + sba.standbyCredit >= sba.requiredInjection - 0.5 &&
        sba.cashInjection >= 0.5 * sba.requiredInjection - 0.5 &&
        m.su.equityGap <= 0.5 &&
        Math.min(...dscrs) >= 1.25 - 1e-9 &&
        d.inputs.earnoutAmount === 0;
      expect(sbaStatus(d.inputs).pass, d.name).toBe(byHand);
    }
    expect(sbaStatus(variant('grill.qoe')).failures).toEqual(['Historical DSCR is 1.09x, below the 1.25x the lender needs every year.']);
  });

  it('fails an earnout, does not apply to a conventional loan, and catches a short injection', () => {
    const e = sbaStatus({ ...hvac, earnoutAmount: 100_000 });
    expect(e.pass).toBe(false);
    expect(e.failures.join(' ')).toMatch(/earnout/);
    expect(sbaStatus({ ...hvac, seniorType: 'conventional' })).toEqual({ applicable: false, pass: true, failures: [] });
    const short = sbaStatus(applyStructure(hvac, { equityPct: 0.06, sellerNotePct: 0.3, standbyYears: 2 }));
    expect(short.pass).toBe(false);
    expect(short.failures[0]).toMatch(/injection/i);
  });
});

describe('compare: payback year', () => {
  it('is the first year cumulative cash flow to equity covers the cash in', () => {
    for (const d of four()) {
      const m = runModel(d.inputs);
      let cum = 0;
      let byHand: number | null = null;
      for (const y of m.years) {
        cum += y.fcfe;
        if (byHand === null && cum >= m.su.totalEquity - 0.5) byHand = y.year;
      }
      expect(paybackYear(m), d.name).toBe(byHand);
    }
    expect(paybackYear(runModel(hvac))).toBe(2);
    expect(paybackYear(runModel(variant('grill.qoe')))).toBeNull();
  });
});

describe('compare: the four-deal table and verdict', () => {
  const rows = compareDeals(four(), 1000);
  const byId = (id: string) => rows.find((r) => r.id === id)!;
  it('highlights the best value in each row', () => {
    const at = (k: string) => METRICS.find((m) => m.key === k)!;
    expect(rows[bestIndex(rows, at('hdscr'))].id).toBe('pest');
    expect(rows[bestIndex(rows, at('irr'))].id).toBe('pest');
    expect(rows[bestIndex(rows, at('cash'))].id).toBe('grill');
    expect(rows[bestIndex(rows, at('chargeoff'))].id).toBe('pest');
    expect(bestIndex(rows, at('loan'))).toBe(-1);
    expect(bestIndex(rows, at('payback'))).toBe(-1); // pest and HVAC tie at year 2
    expect(byId('hvac').inputs.histChargeOffRate).toBeCloseTo(0.0644, 4);
  });
  it('names the strongest deal from the numbers alone and explains the failures', () => {
    const v = verdict(rows);
    expect(v.winnerId).toBe('pest');
    expect(v.lines[0]).toBe('Pest is the strongest of these 4 deals on the computed numbers: it passes every SBA test and has the best historical DSCR (1.82x), buyer IRR (57.5%), chance of losing money (6%) and purchase multiple (3.77x).');
    expect(v.lines).toContain('Grill (after QoE) fails the SBA tests: Historical DSCR is 1.09x, below the 1.25x the lender needs every year.');
  });
  it('explains why a higher-IRR deal is not the pick when it fails the SBA tests', () => {
    const levered = applyStructure(hvac, { equityPct: 0.05, sellerNotePct: 0.3, standbyYears: 2 });
    const r2 = compareDeals([{ id: 'safe', name: 'HVAC as shipped', inputs: hvac }, { id: 'lev', name: 'HVAC levered', inputs: levered }], 300);
    const v = verdict(r2);
    expect(v.winnerId).toBe('safe');
    expect(v.lines.some((l) => /^HVAC levered has the higher buyer IRR .* but it fails the SBA tests\.$/.test(l))).toBe(true);
  });
  it('says so when no deal passes', () => {
    const bad = (i: DealInputs, n: string) => ({ id: n, name: n, inputs: { ...i, earnoutAmount: 50_000 } });
    const v = verdict(compareDeals([bad(hvac, 'A'), bad(variant('pest.listed'), 'B')], 200));
    expect(v.lines[0]).toMatch(/^None of these 2 deals passes every SBA test as structured\./);
  });
});
