import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { aggregateTexts, csvRecords, parseCsvLine, quantile, sectorOf, normStatus, type SbaData } from '../scripts/sba/aggregate';
import { DEFAULT_MC, drawAll, drawDefaults, defaultProbForHold, simulate } from '../src/model/montecarlo';
import { loanPercentile, matchNaics, NAICS_SYNONYMS, SBA_7A_NATIONAL_CHARGE_OFF, stateFromLocation } from '../src/model/industry';
import { decodeDeal, encodeDeal } from '../src/model/share';
import { redFlags } from '../src/model/flags';
import { runModel } from '../src/model/model';
import { SAMPLES } from '../src/model/samples';

const fx = (n: string) => readFileSync(new URL('./fixtures/' + n, import.meta.url), 'utf8');
const opts = { lenderWindow: [2018, 2026] as [number, number], minLoans: 1 };
const data = aggregateTexts([fx('sba-7a-a.csv'), fx('sba-7a-b.csv')], opts).finalize({ source: 't', datasetUrl: 'u', files: [], asOf: '2026-09-30', notes: [], generated: '2026-12-12' });

describe('SBA aggregation: CSV parsing', () => {
  it('handles quoted commas, escaped quotes and empty fields', () => {
    expect(parseCsvLine('"a,b","say ""hi""",,3')).toEqual(['a,b', 'say "hi"', '', '3']);
  });
  it('joins records that span lines inside quotes', () => {
    const recs = [...csvRecords(['x,y', '"1","two', 'lines"', '3,4'])];
    expect(recs).toEqual([['x', 'y'], ['1', 'two\nlines'], ['3', '4']]);
  });
  it('normalizes statuses and sectors', () => {
    expect(normStatus('P I F')).toBe('PIF');
    expect(normStatus('CHGOFF')).toBe('CHGOFF');
    expect(normStatus('weird')).toBe('OTHER');
    expect(sectorOf('238220')).toBe('23');
    expect(sectorOf('445110')).toBe('44-45');
    expect(sectorOf('332710')).toBe('31-33');
    expect(sectorOf('999999')).toBe('');
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
  });
});

describe('SBA aggregation: fixture', () => {
  it('counts rows, drops cancelled and unparseable loans', () => {
    expect(data.meta.rows).toBe(12);
    expect(data.meta.usedRows).toBe(10);
    expect(data.meta.fyRange).toEqual([2011, 2024]);
    expect(data.national.all.n).toBe(10);
  });
  it('computes size percentiles and median term per NAICS', () => {
    const h = data.naics['238220'].all;
    expect(h.n).toBe(6);
    expect(h.p50).toBe(400000);
    expect(h.p25).toBe(225000);
    expect(h.term).toBe(120);
    expect(data.naics['238220'].name).toBe('Plumbing, Heating, and Air-Conditioning Contractors');
  });
  it('charge-off rate uses resolved loans in the seasoned cohort only', () => {
    const co = data.naics['238220'].all.co!;
    expect(co.cohort).toEqual([2010, 2016]);
    expect(co.disbursed).toBe(3);
    expect(co.resolved).toBe(2);
    expect(co.chargedOff).toBe(1);
    expect(co.rate).toBe(0.5);
    expect(co.rateOfDisbursed).toBeCloseTo(1 / 3, 4);
    expect(co.lossRate).toBe(0.25);
    // Undisbursed (COMMIT) loans count toward size but not the cohort.
    const d = data.naics['621210'].all;
    expect(d.n).toBe(2);
    expect(d.co!.disbursed).toBe(1);
    expect(d.co!.rate).toBe(0);
  });
  it('builds change-of-ownership stats on their own cohort', () => {
    const a = data.naics['238220'].acq!;
    expect(a.n).toBe(3);
    expect(a.p50).toBe(900000);
    expect(a.co!.cohort).toEqual([2018, 2019]);
    expect(a.co!.resolved).toBe(2);
    expect(a.co!.rate).toBe(0.5);
    expect(a.co!.lossRate).toBeCloseTo(400000 / 1400000, 4);
    expect(data.naics['621210'].acq).toBeNull();
  });
  it('rolls up sectors and keeps invalid NAICS only in the national totals', () => {
    expect(data.sectors['23'].all.n).toBe(6);
    expect(data.sectors['62'].all.n).toBe(2);
    expect(data.sectors['81'].all.n).toBe(1);
    expect(Object.keys(data.naics).sort()).toEqual(['238220', '621210', '812310']);
  });
  it('ranks lenders overall, by state and by acquisitions in the window', () => {
    expect(data.lenders.national.map((l) => l.name)).toEqual(['Bank A', 'Bank C', 'Bank B']);
    expect(data.lenders.national[0]).toEqual({ name: 'Bank A', loans: 2, amountM: 1.5, acquisitions: 2 });
    expect(data.lenders.nationalAcq.map((l) => l.name)).toEqual(['Bank A', 'Bank C']);
    expect(data.lenders.byState.TX.all.map((l) => l.name)).toEqual(['Bank A', 'Bank C']);
    expect(data.lenders.byState.NY.all[0].name).toBe('Bank B');
    expect(data.lenders.byState.NY.acq).toEqual([]);
    expect(data.lenders.byState.CA).toBeUndefined();
  });
});

describe('Industry matching and comparisons', () => {
  const real = JSON.parse(readFileSync(new URL('../public/data/sba-7a.json', import.meta.url), 'utf8')) as SbaData;
  it('the shipped snapshot is small and matches the national constant', () => {
    expect(JSON.stringify(real).length).toBeLessThan(1_000_000);
    expect(real.meta.asOf).toBe('2026-09-30');
    expect(Math.abs(real.national.all.co!.rate! - SBA_7A_NATIONAL_CHARGE_OFF)).toBeLessThan(0.0005);
  });
  it('every synonym target exists in the snapshot', () => {
    const missing = NAICS_SYNONYMS.map(([, c]) => c).filter((c) => !real.naics[c]);
    expect(missing).toEqual([]);
  });
  it('auto-matches the four sample industries and samples carry the real rates', () => {
    for (const s of SAMPLES) {
      const m = matchNaics(s.inputs.industry, real);
      expect(m[0].code).toBe(s.inputs.naicsCode);
      expect(s.inputs.histChargeOffRate).toBeCloseTo(real.naics[s.inputs.naicsCode].all.co!.rate!, 4);
    }
  });
  it('matches exact codes and plain words', () => {
    expect(matchNaics('NAICS 722511', real)[0].code).toBe('722511');
    expect(matchNaics('veterinary clinic', real)[0].code).toBe('541940');
    expect(matchNaics('', real)).toEqual([]);
    expect(matchNaics('dentists', real).some((m) => m.code === '621210')).toBe(true);
  });
  it('places a loan within the historical distribution', () => {
    const s = { p10: 10, p25: 25, p50: 50, p75: 75, p90: 90 };
    expect(loanPercentile(50, s)).toBe(50);
    expect(loanPercentile(62.5, s)).toBe(62.5);
    expect(loanPercentile(1, s)).toBe(5);
    expect(loanPercentile(1000, s)).toBe(95);
    expect(loanPercentile(0, s)).toBe(0);
  });
  it('reads a state from free-text locations', () => {
    expect(stateFromLocation('Austin, TX')).toBe('TX');
    expect(stateFromLocation('Bay Area, California')).toBe('CA');
    expect(stateFromLocation('West Virginia')).toBe('WV');
    expect(stateFromLocation('Midwest (illustrative)')).toBe('');
    expect(stateFromLocation('OH')).toBe('OH');
  });
});

describe('Charge-off rate in flags, share links and Monte Carlo', () => {
  const hvac = SAMPLES.find((s) => s.id === 'hvac')!.inputs;
  it('pro-rates a lifetime rate to the hold period', () => {
    expect(defaultProbForHold(0, 5)).toBe(0);
    expect(defaultProbForHold(0.1, 10)).toBeCloseTo(0.1, 10);
    expect(defaultProbForHold(0.1, 5)).toBeCloseTo(1 - Math.sqrt(0.9), 10);
    expect(defaultProbForHold(0.1, 20)).toBeCloseTo(0.1, 10);
  });
  it('default overlay uses its own stream and hits about the implied share of runs', () => {
    const s = { ...DEFAULT_MC, runs: 20000 };
    const on = { ...hvac, histChargeOffRate: 0.2 };
    const off = { ...hvac, histChargeOffRate: 0 };
    expect(drawAll(on, s)).toEqual(drawAll(off, s));
    expect(drawDefaults(off, s).every((y) => y === 0)).toBe(true);
    const f = drawDefaults(on, s);
    const share = f.filter((y) => y > 0).length / f.length;
    expect(share).toBeCloseTo(defaultProbForHold(0.2, hvac.holdYears), 1.5);
    expect(Math.max(...f)).toBeLessThanOrEqual(hvac.holdYears);
    expect(drawDefaults(on, s)).toEqual(f);
  });
  it('raises loss and breach odds in the simulation', () => {
    const s = { ...DEFAULT_MC, runs: 1000 };
    const base = simulate({ ...hvac, histChargeOffRate: 0 }, s);
    const hi = simulate({ ...hvac, histChargeOffRate: 0.3 }, s);
    expect(base.pDefault).toBe(0);
    expect(hi.pDefault).toBeGreaterThan(0.1);
    expect(hi.pLoss).toBeGreaterThan(base.pLoss);
    expect(hi.pBreach).toBeGreaterThan(base.pBreach);
    expect(hi.defaultRate).toBe(0.3);
  });
  it('adds a red flag graded by the rate', () => {
    const flag = (r: number) => redFlags(runModel({ ...hvac, histChargeOffRate: r })).find((f) => f.id === 'industry-chargeoff');
    expect(flag(0)).toBeUndefined();
    expect(flag(0.03)!.severity).toBe('pass');
    expect(flag(0.12)!.severity).toBe('medium');
    expect(flag(0.08)!.severity).not.toBe('pass');
  });
  it('round-trips through share links and sanitizes hostile values', () => {
    const d = decodeDeal(encodeDeal({ ...hvac, naicsCode: '238220', histChargeOffRate: 0.0644 }))!;
    expect(d.naicsCode).toBe('238220');
    expect(d.histChargeOffRate).toBe(0.0644);
    const bad = decodeDeal(encodeDeal({ ...hvac, naicsCode: '<script>', histChargeOffRate: 7 }))!;
    expect(bad.naicsCode).toBe('');
    expect(bad.histChargeOffRate).toBe(0.6);
  });
});
