import { describe, expect, it } from 'vitest';
import { maxPriceForDscr, maxPriceForIrr } from '../src/model/solver';
import {
  DEFAULT_INPUTS,
  SAMPLES,
  decodeDeal,
  encodeDeal,
  growthVsMargin,
  maxSpreadOverPrime,
  parseMoney,
  pmt,
  priceVsRate,
  purchaseVsExit,
  redFlags,
  runModel,
  upfrontGuarantyFee,
  type DealInputs,
  type ModelResult,
} from '../src/model';

const finite = (m: ModelResult) => {
  const bad: string[] = [];
  const walk = (o: unknown, path: string) => {
    if (typeof o === 'number' && !Number.isFinite(o)) bad.push(path);
    else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) walk(v, path + '.' + k);
  };
  walk(m, 'm');
  return bad;
};

describe('SBA rules (SOP 50 10 8.1 / FY2027 fee notice)', () => {
  it('upfront fee examples from the SOP', () => {
    expect(upfrontGuarantyFee(5_000_000)).toBeCloseTo(138_125, 6); // SOP Note 3
    expect(upfrontGuarantyFee(100_000)).toBeCloseTo(1_700, 6); // SOP Note 2 (85% guaranty)
    expect(upfrontGuarantyFee(500_000)).toBeCloseTo(0.03 * 375_000, 6);
    expect(upfrontGuarantyFee(1_000_000)).toBeCloseTo(0.035 * 750_000, 6);
    expect(upfrontGuarantyFee(2_000_000)).toBeCloseTo(0.035 * 1_000_000 + 0.0375 * 500_000, 6);
  });
  it('max spread tiers', () => {
    expect(maxSpreadOverPrime(50_000)).toBe(0.065);
    expect(maxSpreadOverPrime(250_000)).toBe(0.06);
    expect(maxSpreadOverPrime(350_000)).toBe(0.045);
    expect(maxSpreadOverPrime(350_001)).toBe(0.03);
  });
});

describe('core model', () => {
  const m = runModel(SAMPLES[0].inputs);
  it('sources equal uses', () => {
    expect(m.su.totalSources).toBeCloseTo(m.su.totalUses, 6);
  });
  it('SBA loan is a 10-year fully amortizing note', () => {
    const totalPrin = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].reduce((s, t) => s + runModel({ ...SAMPLES[0].inputs, holdYears: 10 }).years[t - 1].seniorPrincipal, 0);
    expect(totalPrin).toBeCloseTo(m.su.seniorLoan, 4);
    expect(runModel({ ...SAMPLES[0].inputs, holdYears: 10 }).years[9].seniorBalance).toBe(0);
  });
  it('annual SBA debt service = 12 x monthly PMT', () => {
    const r = m.inputs.primeRate + m.inputs.sbaSpread;
    const ds = 12 * pmt(r / 12, 120, m.su.seniorLoan);
    expect(m.years[0].seniorInterest + m.years[0].seniorPrincipal).toBeCloseTo(ds, 6);
  });
  it('DSCR = EBITDA / total debt service', () => {
    for (const y of m.years) expect(y.dscr!).toBeCloseTo(y.ebitda / y.debtService, 10);
  });
  it('guaranty fee is financed and computed on the grossed-up loan', () => {
    expect(Math.abs(m.su.seniorFee - upfrontGuarantyFee(m.su.seniorLoan))).toBeLessThan(0.5);
    expect(m.su.seniorLoan - m.su.seniorFee).toBeCloseTo(m.su.projectCostPreFee - m.su.equityRequired - m.su.sellerNote, 6);
    expect(m.su.seniorFee).toBeGreaterThan(0);
  });
  it('full-standby seller note accrues and is paid at exit', () => {
    const y5 = m.years[4];
    expect(y5.sellerPayment).toBe(0);
    expect(y5.sellerBalance).toBeCloseTo(m.su.sellerNote * Math.pow(1.06, 5), 4);
  });
  it('equity proceeds split exactly between investors and searcher', () => {
    for (const s of SAMPLES) {
      const r = runModel(s.inputs).returns;
      expect(r.investorProceeds + r.searcherProceeds).toBeCloseTo(r.equityValue, 4);
    }
  });
  it('equity value reconciles from EV', () => {
    const r = m.returns;
    expect(r.equityValue).toBeCloseTo(r.enterpriseValue - r.exitCosts - r.debtPayoff - r.sellerPayoff + r.cashAtExit, 4);
  });
  it('total-equity IRR solves NPV = 0', () => {
    const r = m.returns;
    const n = r.exitYear;
    expect(r.totalEquityIrr!).toBeCloseTo(Math.pow(r.equityValue / m.su.totalEquity, 1 / n) - 1, 8);
  });
  it('meets SBA 10% injection with the default 10% equity', () => {
    expect(m.sba!.injectionOk).toBe(true);
  });
  it('all samples produce finite numbers', () => {
    for (const s of SAMPLES) expect(finite(runModel(s.inputs))).toEqual([]);
  });
});

describe('search fund economics', () => {
  const s = SAMPLES.find((x) => x.id === 'b2b')!.inputs;
  const m = runModel(s);
  it('search capital converts at a 1.5x step-up', () => {
    const r = m.returns;
    expect(r.investorInvested).toBeCloseTo(m.su.investorCash + s.searchCapital, 6);
    expect(r.investorFlows[0]).toEqual({ year: -2, amount: -s.searchCapital });
  });
  it('searcher equity is 1/3 at close + time vesting + performance tranche, capped at 25%', () => {
    const r = m.returns;
    expect(r.searcherPctPrePerformance).toBeCloseTo(0.25 * (2 / 3), 10); // 6-yr hold > 4-yr vesting
    expect(r.performanceVest).toBeGreaterThanOrEqual(0);
    expect(r.performanceVest).toBeLessThanOrEqual(1);
    expect(r.searcherPct).toBeCloseTo(r.searcherPctPrePerformance + (0.25 / 3) * r.performanceVest, 10);
  });
  it('performance tranche follows the 20% -> 35% investor IRR line', () => {
    const r = m.returns;
    const expected = Math.min(1, Math.max(0, (r.investorIrrPrePerformance! - 0.2) / 0.15));
    expect(r.performanceVest).toBeCloseTo(expected, 10);
  });
  it('conventional loan amortizes over 7 years', () => {
    const long = runModel({ ...s, holdYears: 10 });
    expect(long.years[6].seniorBalance).toBeCloseTo(0, 4);
    expect(long.years[7].debtService - long.years[7].sellerPayment).toBeCloseTo(0, 6);
  });
  it('earnout pays only when the EBITDA target is hit', () => {
    const hit = runModel({ ...s, earnoutEbitdaTarget: 1 });
    const miss = runModel({ ...s, earnoutEbitdaTarget: 1e12 });
    expect(hit.years[1].earnout).toBe(s.earnoutAmount);
    expect(miss.years[1].earnout).toBe(0);
  });
});

describe('edge cases', () => {
  const base = SAMPLES[0].inputs;
  it('zero growth and zero margin change keep EBITDA flat', () => {
    const m = runModel({ ...base, revenueGrowth: 0, marginChange: 0 });
    for (const y of m.years) expect(y.ebitda).toBeCloseTo(m.adjEbitda, 6);
    expect(finite(m)).toEqual([]);
  });
  it('negative EBITDA: no NaN, flagged, NOLs carried forward, no taxes', () => {
    const m = runModel({ ...base, reportedEarnings: -200_000, addbacks: [] });
    expect(finite(m)).toEqual([]);
    expect(m.adjEbitda).toBeLessThan(0);
    for (const y of m.years) expect(y.taxes).toBe(0);
    expect(m.years[4].nolBalance).toBeGreaterThan(0);
    const ids = redFlags(m).map((f) => f.id);
    expect(ids).toContain('neg-ebitda');
    expect(ids).toContain('liquidity');
    expect(m.returns.equityValue).toBe(0);
    expect(purchaseVsExit(m.inputs, m)).toBeNull();
  });
  it('no seller note', () => {
    const m = runModel({ ...base, sellerNotePct: 0 });
    expect(m.su.sellerNote).toBe(0);
    expect(m.su.totalSources).toBeCloseTo(m.su.totalUses, 6);
    for (const y of m.years) expect(y.sellerPayment).toBe(0);
    expect(finite(m)).toEqual([]);
  });
  it('all-cash deal (100% equity) has no debt service and null DSCR', () => {
    const m = runModel({ ...base, equityPct: 1, sellerNotePct: 0 });
    expect(m.su.seniorLoan).toBe(0);
    expect(m.year1Dscr).toBeNull();
    expect(finite(m)).toEqual([]);
  });
  it('deal above the $5M SBA cap adds an equity gap', () => {
    const m = runModel({ ...base, purchasePrice: 9_000_000 });
    expect(m.su.seniorLoan).toBe(5_000_000);
    expect(m.su.equityGap).toBeGreaterThan(0);
    expect(m.su.totalSources).toBeCloseTo(m.su.totalUses, 6);
    expect(redFlags(m).map((f) => f.id)).toContain('sba-cap');
  });
  it('earnout with SBA is flagged as prohibited', () => {
    const m = runModel({ ...base, earnoutAmount: 100_000 });
    expect(redFlags(m).map((f) => f.id)).toContain('earnout-sba');
  });
  it('seller note on 2-year standby amortizes afterward', () => {
    const m = runModel({ ...base, sellerNoteStandbyYears: 2, sellerNoteTermYears: 3, holdYears: 6 });
    expect(m.years[0].sellerPayment).toBe(0);
    expect(m.years[2].sellerPayment).toBeGreaterThan(0);
    expect(m.years[4].sellerBalance).toBeCloseTo(0, 6);
    expect(m.years[5].sellerPayment).toBe(0);
  });
  it('equity below 10% fails the SBA injection check', () => {
    const m = runModel({ ...base, equityPct: 0.04, sellerNoteStandbyYears: 0 });
    expect(m.sba!.injectionOk).toBe(false);
  });
  it('full-standby seller note can cover up to half of the injection', () => {
    const m = runModel({ ...base, equityPct: 0.055, sellerNotePct: 0.15 });
    expect(m.sba!.standbyCredit).toBeCloseTo(0.05 * m.su.totalUses, 6);
    expect(m.sba!.injectionOk).toBe(true);
  });
  it('zero revenue does not crash', () => {
    const m = runModel({ ...DEFAULT_INPUTS, revenue: 0, reportedEarnings: 0, addbacks: [] });
    expect(finite(m)).toEqual([]);
  });
  it('scenarios move IRR in the expected direction', () => {
    const up = runModel({ ...base, scenario: 'up' }).headlineIrr!;
    const mid = runModel(base).headlineIrr!;
    const down = runModel({ ...base, scenario: 'down' });
    expect(up).toBeGreaterThan(mid);
    expect(down.returns.equityValue).toBeLessThan(runModel(base).returns.equityValue);
    if (down.headlineIrr !== null) expect(mid).toBeGreaterThan(down.headlineIrr);
  });
  it('sensitivity grids center on the base case', () => {
    const m = runModel(base);
    const g = growthVsMargin(base);
    expect(g.values[2][2]).toBeCloseTo(m.headlineIrr!, 10);
    const r = priceVsRate(base, m)!;
    expect(r.values.length).toBe(5);
  });
});

describe('listing parser', () => {
  it('parses money formats', () => {
    expect(parseMoney('$1.2M')).toBe(1_200_000);
    expect(parseMoney('$850K')).toBe(850_000);
    expect(parseMoney('1,250,000')).toBe(1_250_000);
    expect(parseMoney('2.5 million')).toBe(2_500_000);
  });
  // Extraction from whole listings is covered in tests/listingImport.test.ts.
});

describe('share links', () => {
  it('round-trips every sample', () => {
    for (const s of SAMPLES) expect(decodeDeal(encodeDeal(s.inputs))).toEqual(s.inputs);
  });
  it('rejects junk and sanitizes types', () => {
    expect(decodeDeal('not-a-deal')).toBeNull();
    const evil = { ...DEFAULT_INPUTS, purchasePrice: 'lots', mode: 'hack', extra: 1 } as unknown as DealInputs;
    const d = decodeDeal(encodeDeal(evil))!;
    expect(d.purchasePrice).toBe(DEFAULT_INPUTS.purchasePrice);
    expect(d.mode).toBe('self_funded');
    expect((d as unknown as Record<string, unknown>).extra).toBeUndefined();
  });
});

describe('walk-away price solver', () => {
  const base = SAMPLES[0].inputs;
  it('max price for DSCR lands exactly on the lender minimum', () => {
    const s = maxPriceForDscr(base);
    expect(s.price).not.toBeNull();
    const at = runModel({ ...base, purchasePrice: s.price! });
    const above = runModel({ ...base, purchasePrice: s.price! + 5_000 });
    expect(at.adjEbitda / at.years[0].debtService).toBeGreaterThanOrEqual(1.25);
    expect(above.adjEbitda / above.years[0].debtService).toBeLessThan(1.25);
  });
  it('max price for IRR is consistent with the IRR it targets', () => {
    const s = maxPriceForIrr(base, 0.3);
    expect(runModel({ ...base, purchasePrice: s.price! }).headlineIrr!).toBeGreaterThanOrEqual(0.3);
    expect(runModel({ ...base, purchasePrice: s.price! + 5_000 }).headlineIrr!).toBeLessThan(0.3);
  });
  it('returns null for a business with negative EBITDA', () => {
    expect(maxPriceForDscr({ ...base, reportedEarnings: -1e6, addbacks: [] }).price).toBeNull();
  });
});

describe('QoE haircut', () => {
  it('removes the given share of addbacks from SDE', () => {
    const base = runModel({ ...DEFAULT_INPUTS });
    const cut = runModel({ ...DEFAULT_INPUTS, addbackHaircut: 0.5 });
    expect(base.addbackTotal - cut.addbackTotal).toBeCloseTo(base.addbackTotal / 2, 6);
    expect(cut.sde).toBeCloseTo(base.sde - base.addbackTotal / 2, 6);
  });
});
