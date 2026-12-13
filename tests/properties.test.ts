import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import * as M from '../src/model';
import { amortize, irr, npv, pmt } from '../src/model/finance';
import { structureComparison } from '../src/model/seller';

// Property-based tests: invariants that must hold for every valid input, not just the samples.
// Seeded so failures reproduce; numpy-financial cross-checks live in benchmarks.test.ts.
const RUNS = { numRuns: 300, seed: 20261212 };

describe('finance math properties', () => {
  it('npv at the IRR is ~0 whenever irr() returns a value', () => {
    fc.assert(
      fc.property(fc.double({ min: 1e3, max: 1e8, noNaN: true }), fc.array(fc.double({ min: -1e7, max: 1e8, noNaN: true }), { minLength: 1, maxLength: 12 }), (inv, rest) => {
        const flows = [-inv, ...rest];
        const r = irr(flows);
        if (r === null) return true;
        const scale = Math.max(inv, ...rest.map(Math.abs));
        return Math.abs(npv(r, flows)) <= scale * 1e-6;
      }),
      RUNS,
    );
  });

  it('amortization: payments level, principal sums to the loan, balance never rises and ends at 0', () => {
    fc.assert(
      fc.property(fc.double({ min: 1e3, max: 5e6, noNaN: true }), fc.double({ min: 0, max: 0.02, noNaN: true }), fc.integer({ min: 1, max: 360 }), (P, r, n) => {
        const rows = amortize(P, r, n);
        const pay = pmt(r, n, P);
        let prev = P;
        let sum = 0;
        for (const row of rows) {
          if (row.balance > prev + 1e-6) return false;
          if (Math.abs(row.payment - pay) > Math.max(1e-6, pay * 1e-9)) return false;
          prev = row.balance;
          sum += row.principal;
        }
        return rows.length === n && rows[n - 1].balance === 0 && Math.abs(sum - P) < 1e-6 * P;
      }),
      RUNS,
    );
  });
});

const dealArb = fc.record({
  sample: fc.integer({ min: 0, max: M.SAMPLES.length - 1 }),
  priceMult: fc.double({ min: 0.3, max: 3, noNaN: true }),
  revenueMult: fc.double({ min: 0.3, max: 3, noNaN: true }),
  equityPct: fc.double({ min: 0, max: 0.6, noNaN: true }),
  sellerNotePct: fc.double({ min: 0, max: 0.4, noNaN: true }),
  exitMultiple: fc.double({ min: 0, max: 12, noNaN: true }),
  holdYears: fc.integer({ min: 1, max: 10 }),
  revenueGrowth: fc.double({ min: -0.3, max: 0.3, noNaN: true }),
  consultingTotal: fc.integer({ min: 0, max: 300_000 }),
  consultingMonths: fc.integer({ min: 1, max: 36 }),
  seniorType: fc.constantFrom('sba', 'conventional', 'none'),
  mode: fc.constantFrom('simple', 'searchfund'),
  taxStructure: fc.constantFrom('simple', 'asset', 'stock'),
});
function deal(a: fc.infer<typeof dealArb>): M.DealInputs {
  const b = M.SAMPLES[a.sample].inputs;
  return {
    ...b,
    purchasePrice: Math.round(b.purchasePrice * a.priceMult),
    revenue: Math.round(b.revenue * a.revenueMult),
    reportedEarnings: Math.round(b.reportedEarnings * a.revenueMult),
    equityPct: a.equityPct,
    sellerNotePct: a.sellerNotePct,
    exitMultiple: a.exitMultiple,
    holdYears: a.holdYears,
    revenueGrowth: a.revenueGrowth,
    consultingTotal: a.consultingTotal,
    consultingMonths: a.consultingMonths,
    seniorType: a.seniorType as M.DealInputs['seniorType'],
    mode: a.mode as M.DealInputs['mode'],
    taxStructure: a.taxStructure as M.DealInputs['taxStructure'],
  };
}
function allFinite(x: unknown, depth = 0): boolean {
  if (depth > 5) return true;
  if (typeof x === 'number') return Number.isFinite(x);
  if (Array.isArray(x)) return x.every((v) => allFinite(v, depth + 1));
  if (x && typeof x === 'object') return Object.values(x).every((v) => allFinite(v, depth + 1));
  return true;
}

describe('model invariants on random deals', () => {
  it('sources = uses, SBA loan <= $5M, no NaN, DSCR = (EBITDA - consulting) / debt service', () => {
    fc.assert(
      fc.property(dealArb, (a) => {
        const i = deal(a);
        const m = M.runModel(i);
        expect(Math.abs(m.su.totalSources - m.su.totalUses)).toBeLessThanOrEqual(1);
        if (i.seniorType === 'sba') expect(m.su.seniorLoan).toBeLessThanOrEqual(5_000_000 + 1e-6);
        expect(allFinite({ su: m.su, years: m.years, adj: m.adjEbitda })).toBe(true);
        for (const y of m.years) {
          if (y.debtService > 0.5 && y.dscr !== null) expect(y.dscr).toBeCloseTo((y.ebitda - y.consulting) / y.debtService, 6);
        }
        if (m.historicalDscr !== null) expect(m.historicalDscr).toBeCloseTo((m.adjEbitda - m.years[0].consulting) / m.years[0].debtService, 9);
      }),
      { ...RUNS, numRuns: 200 },
    );
  });

  it('exit equity never falls as the exit multiple rises', () => {
    fc.assert(
      fc.property(dealArb, fc.double({ min: 0.1, max: 4, noNaN: true }), (a, bump) => {
        const i = deal(a);
        const lo = M.runModel(i).returns.equityValue;
        const hi = M.runModel({ ...i, exitMultiple: i.exitMultiple + bump }).returns.equityValue;
        return hi >= lo - 1e-6;
      }),
      { ...RUNS, numRuns: 150 },
    );
  });

  it('seller after-tax proceeds never exceed gross, and tax is never negative', () => {
    fc.assert(
      fc.property(dealArb, (a) => {
        for (const r of structureComparison(deal(a))) {
          if (r.seller.netNominal > r.seller.gross + 1e-6) return false;
          if (r.seller.taxTotal < -1e-6) return false;
          if (r.seller.netPV > r.seller.netNominal + 1e-6) return false;
        }
        return true;
      }),
      { ...RUNS, numRuns: 60 },
    );
  });
});
