import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import * as M from '../src/model';
import { addOnSchedule, defaultAddOn, sanitizeAddOns } from '../src/model/addons';

const base = M.SAMPLES[0].inputs;
const bridgeSum = (m: M.ModelResult) => m.returns.bridge.filter((b) => b.kind !== 'end').reduce((s, b) => s + b.amount, 0);

describe('add-on acquisitions', () => {
  it('no add-ons: results unchanged, bridge ties to exit equity', () => {
    const m = M.runModel(base);
    expect(m.standalone).toBeNull();
    expect(m.addOns).toEqual([]);
    for (const y of m.years) {
      expect(y.revenue).toBe(y.platformRevenue);
      expect(y.ebitda).toBeCloseTo(y.platformEbitda, 6);
      expect(y.addOnBalance).toBe(0);
    }
    expect(bridgeSum(m)).toBeCloseTo(m.returns.equityValue, 4);
    expect(m.returns.bridge.at(-1)!.amount).toBe(m.returns.equityValue);
  });

  it('one add-on: EBITDA, synergy phase-in, term loan, DSCR, equity call and arbitrage', () => {
    const a = { ...defaultAddOn(0), year: 2, ebitda: 300_000, revenue: 2_000_000, multiple: 3, growth: 0.05, synergies: 60_000, synergyYears: 3, debtPct: 0.5, debtRate: 0.1, debtTermYears: 5, costsPct: 0.04 };
    const i: M.DealInputs = { ...base, addOns: [a], holdYears: 5 };
    const m = M.runModel(i);
    const price = 900_000;
    const costs = 36_000;
    const debt = 0.5 * (price + costs);
    expect(m.addOns[0]).toMatchObject({ price, costs, debt, equity: price + costs - debt, inHold: true });
    const y1 = m.years[0];
    const y2 = m.years[1];
    const y4 = m.years[3];
    expect(y1.addOnEbitda).toBe(0);
    expect(y2.addOnEbitda).toBeCloseTo(300_000 * 1.05, 6);
    expect(y2.synergies).toBeCloseTo(20_000, 6);
    expect(y4.synergies).toBeCloseTo(60_000, 6);
    expect(y2.ebitda).toBeCloseTo(y2.platformEbitda + y2.addOnEbitda + y2.synergies, 6);
    expect(y2.addOnEquity).toBeCloseTo(price + costs - debt, 6);
    // Annual level payment: interest on the opening balance, principal = pmt - interest.
    const pay = M.pmt(0.1, 5, debt);
    expect(y2.addOnInterest).toBeCloseTo(debt * 0.1, 6);
    expect(y2.addOnPrincipal).toBeCloseTo(pay - debt * 0.1, 6);
    expect(y2.debtService).toBeCloseTo(y2.seniorInterest + y2.seniorPrincipal + y2.sellerPayment + pay, 6);
    expect(y2.dscr!).toBeCloseTo((y2.ebitda - y2.consulting) / y2.debtService, 9);
    expect(y2.seniorLeverage!).toBeCloseTo((y2.seniorBalance + y2.addOnBalance) / y2.ebitda, 9);
    // Exit: add-on debt repaid; arbitrage = (exit multiple - 3) x 300k.
    expect(m.returns.addOnDebtPayoff).toBeCloseTo(m.years[4].addOnBalance, 6);
    expect(m.addOns[0].arbitrage).toBeCloseTo((m.effExitMultiple - 3) * 300_000, 4);
    expect(m.addOns[0].arbitrage).toBeGreaterThan(0);
    expect(m.returns.bridge.find((b) => b.key === 'arbitrage')!.amount).toBeCloseTo(m.addOns[0].arbitrage, 4);
    expect(bridgeSum(m)).toBeCloseTo(m.returns.equityValue, 3);
    expect(m.returns.addOnEquityInvested).toBeCloseTo(price + costs - debt, 6);
    expect(m.returns.totalEquityMoic!).toBeCloseTo(m.returns.equityValue / (m.su.totalEquity + m.returns.addOnEquityInvested), 9);
    expect(m.standalone).not.toBeNull();
  });

  it('the add-on loan is fully repaid after its term', () => {
    const s = addOnSchedule([{ ...defaultAddOn(0), year: 1, debtTermYears: 4 }], 10);
    expect(s.years[3].each[0].balance).toBe(0);
    expect(s.years.slice(0, 4).reduce((t, y) => t + y.principal, 0)).toBeCloseTo(s.deals[0].debt, 6);
  });

  it('an add-on after the exit year is ignored in returns', () => {
    const i: M.DealInputs = { ...base, holdYears: 3, addOns: [{ ...defaultAddOn(0), year: 5 }] };
    const m = M.runModel(i);
    const s = M.runModel({ ...i, addOns: [] });
    expect(m.addOns[0].inHold).toBe(false);
    expect(m.returns.equityValue).toBeCloseTo(s.returns.equityValue, 6);
    expect(m.headlineIrr).toBeCloseTo(s.headlineIrr!, 9);
  });

  it('search fund: add-on equity earns the preference and is split like the equity at close', () => {
    const sf = M.SAMPLES.find((x) => x.inputs.mode === 'search_fund')!.inputs;
    const i: M.DealInputs = { ...sf, addOns: [{ ...defaultAddOn(0), year: 2, debtPct: 0 }] };
    const m = M.runModel(i);
    const eq = m.addOns[0].equity;
    const sShare = m.su.totalEquity > 0 ? m.su.searcherCash / m.su.totalEquity : 0;
    expect(m.returns.investorInvested).toBeCloseTo(m.su.investorCash + Math.max(0, sf.searchCapital) + eq * (1 - sShare), 4);
    expect(m.returns.investorFlows.find((f) => f.year === 1)!.amount).toBeCloseTo(-eq * (1 - sShare), 4);
    expect(m.returns.investorProceeds + m.returns.searcherProceeds).toBeCloseTo(m.returns.equityValue, 4);
  });

  it('sanitizes add-ons from untrusted input', () => {
    const a = sanitizeAddOns([{ name: 'x'.repeat(500), year: 99, multiple: 1e9, debtPct: -3, ebitda: Number.NaN }, null, 5, {}, {}, {}]);
    expect(a.length).toBe(3);
    expect(a[0].name.length).toBe(60);
    expect(a[0].year).toBe(10);
    expect(a[0].multiple).toBe(50);
    expect(a[0].debtPct).toBe(0);
    expect(Number.isFinite(a[0].ebitda)).toBe(true);
    expect(sanitizeAddOns('nope')).toEqual([]);
    const d = M.decodeDeal(M.encodeDeal({ ...base, addOns: [defaultAddOn(0)] }))!;
    expect(d.addOns).toEqual([defaultAddOn(0)]);
  });

  it('property: the bridge always ties to exit equity and nothing is NaN', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: M.SAMPLES.length - 1 }),
        fc.array(
          fc.record({ year: fc.integer({ min: 1, max: 10 }), ebitda: fc.integer({ min: -200_000, max: 2_000_000 }), multiple: fc.double({ min: 0, max: 10, noNaN: true }), debtPct: fc.double({ min: 0, max: 1, noNaN: true }), synergies: fc.integer({ min: -50_000, max: 300_000 }), growth: fc.double({ min: -0.2, max: 0.3, noNaN: true }) }),
          { maxLength: 3 },
        ),
        fc.integer({ min: 1, max: 10 }),
        (k, aos, hold) => {
          const i: M.DealInputs = { ...M.SAMPLES[k].inputs, holdYears: hold, addOns: aos.map((a, j) => ({ ...defaultAddOn(j), ...a })) };
          const m = M.runModel(i);
          expect(Math.abs(bridgeSum(m) - m.returns.equityValue)).toBeLessThan(1e-3 * Math.max(1, m.returns.equityValue));
          for (const y of m.years) for (const v of [y.ebitda, y.debtService, y.addOnBalance, y.fcfe]) expect(Number.isFinite(v)).toBe(true);
        },
      ),
      { numRuns: 200, seed: 20261212 },
    );
  });
});
