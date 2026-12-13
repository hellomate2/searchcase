/**
 * External benchmarks. Each block reproduces a published worked example and documents the tolerance.
 *
 * 1. Stanford GSB, "A Primer on Search Funds" (May 2021), pp. 19-22, "Hypothetical example of search fund
 *    economics", Investor Capital Structure 1 (7% nonredeemable participating preferred). research/primer2021.pdf
 * 2. SBA SOP 50 10 8.1, Section A, Ch. 4, upfront fee chart Notes 2 and 3. research/sop50108_1.pdf
 * 3. IRS Pub. 537 (installment sales), gross profit percentage example (land: basis $40,000, price $100,000).
 * 4. numpy-financial reference values for PMT, IRR, monthly amortization and DSCR (scripts/npf-fixtures.py).
 */
import { describe, expect, it } from 'vitest';
import ref from './fixtures/npf-reference.json';
import {
  DEFAULT_INPUTS,
  amortize,
  irr,
  pmt,
  runModel,
  sellerAfterTax,
  seniorSchedule,
  upfrontGuarantyFee,
  waterfall,
  type DealInputs,
} from '../src/model';

// ---------------------------------------------------------------- 1. Stanford search fund primer
// Published figures ($000s). Investors put in $7,500k of acquisition equity; $300k of search capital gets a
// 50% step-up, so the preferred is on $7,950k. Senior debt $3,000k (1.0x), seller debt $4,500k (1.5x).
const PRIMER = {
  opt: { growth: 0.2, dm: 0.005, exit: 7.0, y5Sales: 37_325, y5Ebitda: 8_398, tev: 58_787, equity: 62_911, investors: 47_383, searcher: 15_528, managerPct: 0.3, roi: 6.0, irr: 0.432 },
  base: { growth: 0.125, dm: 0.0025, exit: 5.5, y5Sales: 27_030, y5Ebitda: 5_744, tev: 31_592, equity: 33_371, investors: 27_816, searcher: 5_555, managerPct: 0.25, roi: 3.5, irr: 0.288 },
  pess: { growth: 0, dm: 0, exit: 4.0, y5Sales: 15_000, y5Ebitda: 3_000, tev: 12_000, equity: 11_028, investors: 11_028, searcher: 0, managerPct: 0.2, roi: 1.4, irr: 0.07 },
} as const;

/** The primer's deal in SearchCase terms. The primer does not publish debt rates or amortization, so 6%/5-year
 * level amortization is assumed for both the senior and the seller debt. D&A is set equal to capex (SearchCase's
 * convention) where the primer uses a fixed $500k D&A margin; taxes 40% of EBT and NWC at 20% of revenue growth
 * follow the primer. */
function primerInputs(c: (typeof PRIMER)[keyof typeof PRIMER]): DealInputs {
  return {
    ...DEFAULT_INPUTS,
    mode: 'search_fund',
    seniorType: 'conventional',
    conventionalRate: 0.06,
    conventionalAmortYears: 5,
    conventionalFeePct: 0,
    revenue: 15_000_000,
    reportedEarnings: 3_000_000,
    addbacks: [],
    operatorSalary: 0,
    askingPrice: 15_000_000,
    purchasePrice: 15_000_000,
    workingCapital: 0,
    closingCosts: 0,
    equityPct: 0.5,
    sellerNotePct: 0.3,
    sellerNoteRate: 0.06,
    sellerNoteTermYears: 5,
    sellerNoteStandbyYears: 0,
    sellerNoteAccrues: false,
    holdYears: 5,
    revenueGrowth: c.growth,
    marginChange: c.dm,
    exitMultiple: c.exit,
    exitCostPct: 0,
    capexPct: 250_000 / 15_000_000,
    nwcPct: 0.2,
    taxRate: 0.4,
    intangiblePct: 0,
    searchCapital: 300_000,
    searchYears: 2,
    stepUp: 1.5,
    prefRate: 0.07,
    searcherMaxPct: 0.3,
    vestYears: 4,
    irrHurdleLow: 0.2,
    irrHurdleHigh: 0.35,
    searcherCash: 0,
  };
}

describe('benchmark: Stanford search fund primer (2021), Structure 1', () => {
  for (const [name, c] of Object.entries(PRIMER)) {
    it(name + ': capitalization matches the primer exactly', () => {
      const r = runModel(primerInputs(c));
      expect(r.su.seniorLoan).toBeCloseTo(3_000_000, 0);
      expect(r.su.sellerNote).toBeCloseTo(4_500_000, 0);
      expect(r.su.investorCash).toBeCloseTo(7_500_000, 0);
    });

    it(name + ': year-5 sales, EBITDA and exit TEV within $1k (rounding in the primer)', () => {
      const r = runModel(primerInputs(c));
      const y5 = r.years[4];
      expect(Math.abs(y5.revenue / 1000 - c.y5Sales)).toBeLessThanOrEqual(1);
      expect(Math.abs(y5.ebitda / 1000 - c.y5Ebitda)).toBeLessThanOrEqual(1);
      expect(Math.abs(r.returns.enterpriseValue / 1000 - c.tev)).toBeLessThanOrEqual(1);
    });

    it(name + ': the waterfall on the primer\'s own exit equity reproduces its payouts within $1k', () => {
      // Participating 7% preferred on $7,950k compounding 5 years, then the common split.
      // Base case: the primer's table says 27.5% manager ownership, but its payout ($5,555k) is 25.0% of the
      // common ($22,221k), so 25% is used here. That inconsistency is in the source.
      const w = waterfall(c.equity * 1000, 5, 7_950_000, 0, 0.07, c.managerPct);
      expect(w.prefOwed / 1000).toBeCloseTo(11_150, -1);
      expect(Math.abs(w.investor / 1000 - c.investors)).toBeLessThanOrEqual(1);
      expect(Math.abs(w.searcher / 1000 - c.searcher)).toBeLessThanOrEqual(1);
      expect(Math.round((w.investor / 7_950_000) * 10) / 10).toBe(c.roi);
    });

    it(name + ': investor IRR on the primer\'s payouts within 0.5 pt of the published IRR', () => {
      // A single 5-year bullet gives 42.9% / 28.5% / 6.8% vs the published 43.2% / 28.8% / 7.0%; the primer's
      // Exhibit 12 timing conventions are not published. Tolerance: 0.5 percentage points.
      const v = irr([-7_950, 0, 0, 0, 0, c.investors]) as number;
      expect(Math.abs(v - c.irr)).toBeLessThan(0.005);
    });

    it(name + ': full SearchCase model lands within 10% of exit equity and 2 pts of investor IRR', () => {
      // Debt terms are assumed (see primerInputs), so net debt can differ; documented tolerance.
      const r = runModel(primerInputs(c));
      expect(Math.abs(r.returns.equityValue / 1000 / c.equity - 1)).toBeLessThan(0.1);
      expect(Math.abs((r.returns.investorIrr as number) - c.irr)).toBeLessThan(0.02);
      expect(r.returns.searcherPct).toBeGreaterThanOrEqual(0.2 - 1e-9);
      expect(r.returns.searcherPct).toBeLessThanOrEqual(0.3 + 1e-9);
    });
  }

  it('performance vesting follows the primer\'s straight line: 0% at 20% IRR, 50% at 27.5%, 100% at 35%', () => {
    // Optimistic case IRR > 35% -> the full 30%; pessimistic < 20% -> 20% (time + acquisition tranches only).
    expect(runModel(primerInputs(PRIMER.opt)).returns.searcherPct).toBeCloseTo(0.3, 6);
    expect(runModel(primerInputs(PRIMER.pess)).returns.searcherPct).toBeCloseTo(0.2, 6);
    const b = runModel(primerInputs(PRIMER.base)).returns;
    const pre = b.investorIrrPrePerformance as number;
    expect(b.searcherPct).toBeCloseTo(0.2 + 0.1 * Math.min(1, Math.max(0, (pre - 0.2) / 0.15)), 6);
  });
});

// ---------------------------------------------------------------- 2. SBA SOP fee examples
describe('benchmark: SOP 50 10 8.1 upfront fee examples (Section A, Ch. 4)', () => {
  it('Note 2: $100,000 loan, 85% guaranty -> 2% of $85,000 = $1,700', () => {
    expect(upfrontGuarantyFee(100_000)).toBeCloseTo(1_700, 6);
  });
  it('Note 3: $5,000,000 loan, 75% guaranty -> $35,000 + $103,125 = $138,125', () => {
    expect(upfrontGuarantyFee(5_000_000)).toBeCloseTo(138_125, 6);
  });
});

// ---------------------------------------------------------------- 3. IRS Pub. 537 installment example
describe('benchmark: IRS Pub. 537 gross profit percentage', () => {
  it('basis $40,000, price $100,000, $20,000 down: 60% of every principal dollar is gain ($12,000 on the down payment)', () => {
    const r = sellerAfterTax(
      { structure: 'stock', price: 100_000, inventory: 0, equipment: 0, nonCompete: 0, equipBasis: 0, stockBasis: 40_000,
        noteAmount: 80_000, noteRate: 0.08, noteStandby: 0, noteTerm: 4, noteAccrues: false, consultingTotal: 0, consultingMonths: 12 },
      { ordRate: 0.3, cgRate: 0.15, niit: false, stateRate: 0, seTax: false, discountRate: 0 },
    );
    expect(r.capitalGain).toBe(60_000);
    expect(r.years[0].capitalGain).toBeCloseTo(12_000, 6);
    for (const y of r.years) expect(y.capitalGain).toBeCloseTo(0.6 * y.pricePrincipal, 6);
    expect(r.years.reduce((a, y) => a + y.capitalGain, 0)).toBeCloseTo(60_000, 6);
    // Interest is ordinary income on the outstanding balance (8% of $80,000 in the first note year).
    expect(r.years[1].interest).toBeCloseTo(6_400, 6);
  });
});

// ---------------------------------------------------------------- 4. numpy-financial cross-check
describe('cross-check against numpy-financial (' + ref.generator + ')', () => {
  it('PMT matches on ' + ref.pmt.length + ' random loans (relative error < 1e-9)', () => {
    for (const c of ref.pmt) {
      const v = pmt(c.rate, c.nper, c.pv);
      expect(Math.abs(v - c.pmt) / c.pmt).toBeLessThan(1e-9);
    }
  });
  it('IRR matches on ' + ref.irr.length + ' random cash-flow streams (abs error < 1e-7)', () => {
    for (const c of ref.irr) {
      const v = irr(c.flows);
      expect(v).not.toBeNull();
      expect(Math.abs((v as number) - c.irr)).toBeLessThan(1e-7);
    }
  });
  it('monthly amortization aggregated by year matches IPMT/PPMT on ' + ref.loans.length + ' random loans', () => {
    for (const c of ref.loans) {
      const rows = amortize(c.principal, c.annualRate / 12, c.years * 12);
      expect(Math.abs(rows[0].payment - c.monthlyPmt)).toBeLessThan(1e-6);
      const s = seniorSchedule({ ...DEFAULT_INPUTS, seniorType: 'conventional', conventionalRate: c.annualRate, conventionalAmortYears: c.years }, c.principal);
      c.rows.forEach((row, y) => {
        expect(Math.abs(s.years[y].interest - row.interest)).toBeLessThan(1e-4);
        expect(Math.abs(s.years[y].principal - row.principal)).toBeLessThan(1e-4);
        expect(Math.abs(s.years[y].balance - row.balance)).toBeLessThan(1e-3);
      });
    }
  });
  it('year-by-year DSCR matches an independent model on ' + ref.dscr.length + ' random deals (relative error < 1e-9)', () => {
    for (const c of ref.dscr) {
      const r = runModel({
        ...DEFAULT_INPUTS, seniorType: 'conventional', conventionalRate: c.rate, conventionalAmortYears: c.amortYears, conventionalFeePct: 0,
        revenue: c.revenue, reportedEarnings: c.revenue * c.margin, addbacks: [], operatorSalary: 0, addbackHaircut: 0,
        purchasePrice: c.price, workingCapital: 0, closingCosts: 0, equityPct: c.equityPct, sellerNotePct: 0,
        revenueGrowth: c.growth, marginChange: c.marginChange, holdYears: c.holdYears,
      });
      c.dscr.forEach((d, t) => {
        const got = r.years[t].dscr;
        if (d === null) expect(got).toBeNull();
        else expect(Math.abs((got as number) / d - 1)).toBeLessThan(1e-9);
      });
    }
  });
});
