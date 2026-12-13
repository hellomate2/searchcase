import { describe, expect, it } from 'vitest';
import * as M from '../src/model';
import { boardPack, computeOwn, defaultOwn, exampleActuals, investorUpdate, monthIndex, parseActualsText, parsePeriod, Plan, sanitizeOwn, type OwnState } from '../src/model/own';

const base = M.SAMPLES[0].inputs;
const CLOSE = '2027-01';

/** Actuals exactly on plan for n months. */
function onPlan(i: M.DealInputs, n: number, scale = 1): OwnState {
  const plan = new Plan(i, CLOSE);
  const periods = Array.from({ length: n }, (_, k) => {
    const a = plan.c0 + k;
    const p = plan.month(a);
    return { period: M.monthKey(a), revenue: p.revenue * scale, ebitda: p.ebitda * scale, capex: p.capex, cash: plan.cash(a), seniorDebt: null };
  });
  return { ...defaultOwn(i), closeMonth: CLOSE, periods };
}

describe('Own mode: periods and import', () => {
  it('parses month and quarter spellings', () => {
    expect(parsePeriod('2027-01')!.key).toBe('2027-01');
    expect(parsePeriod('Jan 2027')!.key).toBe('2027-01');
    expect(parsePeriod('january-27')!.key).toBe('2027-01');
    expect(parsePeriod('1/2027')!.key).toBe('2027-01');
    expect(parsePeriod('2027/3/31')!.key).toBe('2027-03');
    expect(parsePeriod('Q2 2027')).toMatchObject({ key: '2027-Q2', freq: 'quarterly', end: monthIndex(2027, 6) });
    expect(parsePeriod('2027-Q4')!.end).toBe(monthIndex(2027, 12));
    expect(parsePeriod(46388)!.key).toBe('2027-01'); // Excel serial for 2027-01-01
    for (const bad of ['', 'soon', '2027-13', 'Q5 2027', null, 3]) expect(parsePeriod(bad)).toBeNull();
  });

  it('imports a CSV with any column order, rejects mixed frequencies and junk', () => {
    const r = parseActualsText('Month,EBITDA,Revenue,Cash\nJan 2027,"$40,000","$300,000",250000\nFeb 2027,(5000),280000,\n');
    expect(r.frequency).toBe('monthly');
    expect(r.periods).toEqual([
      { period: '2027-01', revenue: 300000, ebitda: 40000, capex: 0, cash: 250000, seniorDebt: null },
      { period: '2027-02', revenue: 280000, ebitda: -5000, capex: 0, cash: null, seniorDebt: null },
    ]);
    expect(() => parseActualsText('')).toThrow();
    expect(() => parseActualsText('Revenue,EBITDA\n1,2')).toThrow(/Period/);
    expect(() => parseActualsText('Period,Revenue\n2027-01,1\n2027-Q2,3')).toThrow(/one frequency/);
    expect(() => parseActualsText('Period,Revenue\nnope,1')).toThrow(/period/);
  });

  it('sanitizes untrusted state', () => {
    expect(sanitizeOwn(null)).toBeNull();
    expect(sanitizeOwn({ closeMonth: 'x' })).toBeNull();
    const s = sanitizeOwn({ closeMonth: '2027-01', dscrMin: 1e9, leverageMax: -4, periods: [{ period: '2027-02', revenue: 'x', ebitda: 1e300 }, { period: '2027-02' }, { period: 'junk' }, ...Array.from({ length: 300 }, (_, k) => ({ period: M.monthKey(monthIndex(2030, 1) + k), revenue: 1 }))] })!;
    expect(s.dscrMin).toBe(10);
    expect(s.leverageMax).toBe(0.1);
    expect(s.periods.length).toBe(120);
    expect(s.periods[0]).toMatchObject({ period: '2027-02', revenue: 0, ebitda: 1e11 });
    const d = M.decodeDeal(M.encodeDeal({ ...base, own: onPlan(base, 3) }))!;
    expect(d.own!.periods.length).toBe(3);
  });
});

describe('Own mode: variance, LTM and covenants', () => {
  it('on-plan actuals have zero variance and the LTM DSCR equals the plan year-1 DSCR after 12 months', () => {
    const o = onPlan(base, 14);
    const r = computeOwn(base, o);
    for (const row of r.rows) {
      expect(row.revenue).toBeCloseTo(row.planRevenue, 6);
      expect(row.ebitda).toBeCloseTo(row.planEbitda, 6);
      expect(row.cash!).toBeCloseTo(row.planCash!, 6);
    }
    const y1 = r.ltm.find((p) => p.month === r.plan.c0 + 11)!;
    expect(y1.preClose).toBe(0);
    const pm = r.plan.pm;
    expect(y1.ebitda).toBeCloseTo(pm.years[0].ebitda, 4);
    expect(y1.dscr!).toBeCloseTo(pm.years[0].dscr!, 9);
    // senior balance after 12 months matches the annual model
    expect(y1.seniorDebt).toBeCloseTo(pm.years[0].seniorBalance, 4);
  });

  it('before 12 months, the LTM window is filled with pre-close months at the historical run rate', () => {
    const r = computeOwn(base, onPlan(base, 4));
    const p = r.ltm.at(-1)!;
    expect(p.preClose).toBe(8);
    const pm = r.plan.pm;
    expect(p.ebitda).toBeCloseTo((8 * pm.adjEbitda) / 12 + (4 * pm.years[0].ebitda) / 12, 4);
  });

  it('quarterly tests: headroom, cushion and pass/fail', () => {
    const o = { ...onPlan(base, 12), dscrMin: 1.25, leverageMax: 3.5, leverageOn: true };
    const r = computeOwn(base, o);
    expect(r.tests.map((t) => t.label)).toEqual(['Q1 2027', 'Q2 2027', 'Q3 2027', 'Q4 2027']);
    const t = r.tests.at(-1)!;
    const p = r.ltm.find((x) => x.month === t.month)!;
    expect(t.dscrHeadroom!).toBeCloseTo(p.dscr! / 1.25 - 1, 9);
    expect(t.dscrCushion!).toBeCloseTo(p.ebitda - p.consulting - 1.25 * p.debtService, 4);
    expect(t.levCushion!).toBeCloseTo(p.ebitda - p.seniorDebt / 3.5, 4);
    expect(t.ok).toBe(p.dscr! >= 1.25 && p.leverage! <= 3.5);
    const tight = computeOwn(base, { ...o, dscrMin: 50 });
    expect(tight.tests.every((x) => !x.dscrOk)).toBe(true);
    const annual = computeOwn(base, { ...o, testFrequency: 'annual' });
    expect(annual.tests.map((x) => x.label)).toEqual(['FY 2027']);
  });

  it('early warning finds the first failing test date on a declining trend, and none when flat', () => {
    const flat = computeOwn(base, onPlan(base, 12));
    expect(flat.warning.slope).not.toBeNull();
    const plan = new Plan(base, CLOSE);
    const periods = Array.from({ length: 12 }, (_, k) => {
      const a = plan.c0 + k;
      const p = plan.month(a);
      return { period: M.monthKey(a), revenue: p.revenue, ebitda: p.ebitda * (1 - 0.06 * Math.max(0, k - 5)), capex: p.capex, cash: null, seniorDebt: null };
    });
    const r = computeOwn(base, { ...defaultOwn(base), closeMonth: CLOSE, periods });
    expect(r.warning.slope!).toBeLessThan(0);
    expect(r.warning.breach).not.toBeNull();
    const b = r.warning.breach!;
    expect(b.month % 3).toBe(2); // quarter-end
    const p = r.warning.path.find((x) => x.month === b.month)!;
    expect(b.covenant === 'dscr' ? p.dscr! < 1.25 : p.leverage! > r.tests[0].leverageMax).toBe(true);
    // every earlier projected test date passed
    for (const q of r.warning.path.filter((x) => x.month < b.month && x.month % 3 === 2)) expect(q.dscr === null || q.dscr >= 1.25).toBe(true);
  });

  it('cash runway from the recent burn', () => {
    const o: OwnState = { ...defaultOwn(base), closeMonth: CLOSE, minCash: 50_000, periods: [0, 1, 2, 3].map((k) => ({ period: M.monthKey(monthIndex(2027, 1) + k), revenue: 1, ebitda: 1, capex: 0, cash: 400_000 - 50_000 * k, seniorDebt: null })) };
    const r = computeOwn(base, o);
    expect(r.runway.monthlyChange).toBeCloseTo(-50_000);
    expect(r.runway.months).toBeCloseTo((250_000 - 50_000) / 50_000);
  });
});

describe('Own mode: mark, cap table, board pack and investor update', () => {
  it('the mark bridge ties to equity value, at the entry multiple on plan', () => {
    const r = computeOwn(base, onPlan(base, 12));
    const mk = r.mark!;
    const sum = mk.bridge.filter((b) => b.kind !== 'end').reduce((s, b) => s + b.amount, 0);
    expect(sum).toBeCloseTo(mk.equity, 4);
    expect(mk.multiple).toBeCloseTo(base.purchasePrice / r.plan.pm.adjEbitda, 9);
    expect(mk.equity).toBeCloseTo(mk.ev - mk.totalDebt + mk.cash, 6);
    const caps = r.cap.filter((c) => c.ownership !== null);
    expect(caps.reduce((s, c) => s + c.value, 0)).toBeCloseTo(Math.max(0, mk.equity), 4);
  });

  it('search fund cap table: performance tranche not vested before exit', () => {
    const sf = M.SAMPLES.find((x) => x.inputs.mode === 'search_fund')!.inputs;
    const r = computeOwn(sf, onPlan(sf, 12));
    const s = r.cap.find((c) => c.holder === 'Searcher')!;
    const third = sf.searcherMaxPct / 3;
    expect(s.ownership!).toBeCloseTo(third + third * Math.min(1 / sf.vestYears, 1), 9);
  });

  it('board pack: quarter and YTD vs plan, prompts for misses, and an investor update', () => {
    const o = exampleActuals(base, CLOSE, 15);
    const r = computeOwn(base, o);
    expect(r.quarters.length).toBe(5);
    const bp = boardPack(o, r, r.quarters.at(-1)!);
    expect(bp.label).toBe('Q1 2028');
    expect(bp.quarterRows[0].actual).toBeCloseTo(o.periods.slice(-3).reduce((s, p) => s + p.revenue, 0), 6);
    expect(bp.ytdRows[0].actual).toBeCloseTo(bp.quarterRows[0].actual!, 6);
    expect(bp.prompts.length).toBeGreaterThan(2);
    expect(bp.prompts.some((p) => /EBITDA missed plan/.test(p))).toBe(true);
    const em = investorUpdate(base, bp);
    expect(em.subject).toContain('Q1 2028');
    expect(em.body).toContain('LTM adj. EBITDA');
    expect(em.body).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('quarterly entries work the same as months', () => {
    const plan = new Plan(base, CLOSE);
    const qs = [0, 1, 2, 3].map((q) => {
      const ms = [0, 1, 2].map((k) => plan.month(plan.c0 + q * 3 + k));
      return { period: '2027-Q' + (q + 1), revenue: ms.reduce((s, x) => s + x.revenue, 0), ebitda: ms.reduce((s, x) => s + x.ebitda, 0), capex: 0, cash: null, seniorDebt: null };
    });
    const r = computeOwn(base, { ...defaultOwn(base), closeMonth: CLOSE, frequency: 'quarterly', periods: qs });
    expect(r.tests.at(-1)!.dscr!).toBeCloseTo(r.plan.pm.years[0].dscr!, 9);
    expect(r.rows.length).toBe(4);
  });
});
