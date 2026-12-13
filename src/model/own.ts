// Post-close "Own" mode: actuals vs. plan, rolling LTM, covenant tests with headroom and an early-warning projection,
// cash runway, a mark-to-model valuation with a value-creation bridge, and a quarterly board pack. Pure functions.
import { amortize } from './finance';
import { MAX_YEARS, runModel, waterfall } from './model';
import { parseAmount, parseDelimited } from './qoe';
import type { BridgeItem, DealInputs, ModelResult } from './types';

export type OwnFreq = 'monthly' | 'quarterly';
export type TestFreq = 'quarterly' | 'annual';

export interface ActualPeriod {
  /** 'YYYY-MM' (monthly) or 'YYYY-Qn' (calendar quarter). */
  period: string;
  revenue: number;
  ebitda: number;
  capex: number;
  /** Cash on the balance sheet at period end (optional). */
  cash: number | null;
  /** Senior debt at period end (optional; defaults to the loan schedule). */
  seniorDebt: number | null;
}

export interface OwnState {
  v: 1;
  /** First month owned, 'YYYY-MM'. */
  closeMonth: string;
  frequency: OwnFreq;
  periods: ActualPeriod[];
  /** Minimum DSCR covenant (LTM EBITDA less consulting / LTM scheduled debt service). */
  dscrMin: number;
  testFrequency: TestFreq;
  leverageOn: boolean;
  /** Maximum senior leverage (senior + add-on term debt / LTM EBITDA). */
  leverageMax: number;
  /** Minimum cash you want to keep (runway is measured down to this). */
  minCash: number;
  /** EV / LTM EBITDA used for the current mark (null = the entry multiple). */
  markMultiple: number | null;
  /** True for the generated illustrative actuals. */
  isExample: boolean;
}

export const MAX_PERIODS_OWN = 120;
const BIG = 1e11;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Absolute month index (year * 12 + month - 1). */
export const monthIndex = (year: number, month: number) => year * 12 + month - 1;
export const monthKey = (a: number) => Math.floor(a / 12) + '-' + String((a % 12) + 1).padStart(2, '0');
export const monthLabel = (a: number) => MONTHS[a % 12][0].toUpperCase() + MONTHS[a % 12].slice(1) + ' ' + Math.floor(a / 12);
export const quarterOf = (a: number) => Math.floor((a % 12) / 3) + 1;
export const quarterLabel = (a: number) => 'Q' + quarterOf(a) + ' ' + Math.floor(a / 12);

/** Parses many period spellings. Returns the canonical key, its frequency and its last month. */
export function parsePeriod(raw: unknown): { key: string; freq: OwnFreq; end: number } | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 20000 && raw < 80000) {
    // Excel serial date
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(raw) * 86400000);
    const a = monthIndex(d.getUTCFullYear(), d.getUTCMonth() + 1);
    return { key: monthKey(a), freq: 'monthly', end: a };
  }
  if (typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!s) return null;
  const yr = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));
  let mt: RegExpMatchArray | null;
  const q = (y: number, n: number) => (y >= 1990 && y <= 2100 && n >= 1 && n <= 4 ? { key: y + '-Q' + n, freq: 'quarterly' as const, end: monthIndex(y, n * 3) } : null);
  const mo = (y: number, m: number) => (y >= 1990 && y <= 2100 && m >= 1 && m <= 12 ? { key: monthKey(monthIndex(y, m)), freq: 'monthly' as const, end: monthIndex(y, m) } : null);
  if ((mt = s.match(/^(\d{4})\s*[-/ ]?\s*q([1-4])$/))) return q(Number(mt[1]), Number(mt[2]));
  if ((mt = s.match(/^q([1-4])\s*[-/ ']?\s*(?:fy)?(\d{4}|\d{2})$/))) return q(yr(mt[2]), Number(mt[1]));
  if ((mt = s.match(/^(\d{4})[-/.](\d{1,2})(?:[-/.]\d{1,2})?$/))) return mo(Number(mt[1]), Number(mt[2]));
  if ((mt = s.match(/^(\d{1,2})[-/.](\d{4}|\d{2})$/))) return mo(yr(mt[2]), Number(mt[1]));
  if ((mt = s.match(/^(\d{1,2})[-/.]\d{1,2}[-/.](\d{4})$/))) return mo(Number(mt[2]), Number(mt[1]));
  if ((mt = s.match(/^([a-z]{3,9})\.?[ \-/']*(\d{4}|\d{2})$/))) {
    const k = MONTHS.indexOf(mt[1].slice(0, 3));
    if (k >= 0) return mo(yr(mt[2]), k + 1);
  }
  return null;
}

export function periodMonths(p: string): number[] {
  const pp = parsePeriod(p);
  if (!pp) return [];
  return pp.freq === 'quarterly' ? [pp.end - 2, pp.end - 1, pp.end] : [pp.end];
}

export function periodLabel(p: string): string {
  const pp = parsePeriod(p);
  if (!pp) return p;
  return pp.freq === 'quarterly' ? quarterLabel(pp.end) : monthLabel(pp.end);
}

const fin = (v: unknown, lo = -BIG, hi = BIG) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);

export function defaultOwn(i: DealInputs, today = new Date()): OwnState {
  const m = runModel(i);
  const lev = m.adjEbitda > 0 ? m.su.seniorLoan / m.adjEbitda : 3;
  return {
    v: 1,
    closeMonth: monthKey(monthIndex(today.getFullYear(), today.getMonth() + 1)),
    frequency: 'monthly',
    periods: [],
    dscrMin: 1.25,
    testFrequency: 'quarterly',
    leverageOn: true,
    leverageMax: Math.max(3, Math.ceil((lev + 0.5) * 4) / 4),
    minCash: Math.round(Math.max(0, i.workingCapital) / 2 / 1000) * 1000,
    markMultiple: null,
    isExample: false,
  };
}

/** Untrusted input (share links, imports) to a clean OwnState, or null. */
export function sanitizeOwn(raw: unknown): OwnState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const close = parsePeriod(o.closeMonth);
  if (!close || close.freq !== 'monthly') return null;
  const seen = new Set<string>();
  const periods: ActualPeriod[] = [];
  for (const r of Array.isArray(o.periods) ? o.periods.slice(0, 400) : []) {
    if (!r || typeof r !== 'object') continue;
    const x = r as Record<string, unknown>;
    const p = parsePeriod(x.period);
    if (!p || seen.has(p.key)) continue;
    seen.add(p.key);
    periods.push({ period: p.key, revenue: fin(x.revenue) ?? 0, ebitda: fin(x.ebitda) ?? 0, capex: fin(x.capex) ?? 0, cash: fin(x.cash), seniorDebt: fin(x.seniorDebt, 0) });
    if (periods.length >= MAX_PERIODS_OWN) break;
  }
  periods.sort((a, b) => parsePeriod(a.period)!.end - parsePeriod(b.period)!.end);
  const mm = fin(o.markMultiple, 0, 50);
  return {
    v: 1,
    closeMonth: close.key,
    frequency: o.frequency === 'quarterly' ? 'quarterly' : 'monthly',
    periods,
    dscrMin: fin(o.dscrMin, 0, 10) ?? 1.25,
    testFrequency: o.testFrequency === 'annual' ? 'annual' : 'quarterly',
    leverageOn: o.leverageOn !== false,
    leverageMax: fin(o.leverageMax, 0.1, 50) ?? 3.5,
    minCash: fin(o.minCash, 0) ?? 0,
    markMultiple: mm === null || mm <= 0 ? null : mm,
    isExample: o.isExample === true,
  };
}

/** CSV/TSV/paste import: a header row with Period and any of Revenue, EBITDA, Capex, Cash, Senior debt. */
export function parseActualsTable(rows: (string | number | null)[][]): { periods: ActualPeriod[]; frequency: OwnFreq; skipped: number } {
  const clean = rows.filter((r) => r.some((c) => c !== null && String(c).trim() !== ''));
  if (clean.length < 2) throw new Error('Need a header row (Period, Revenue, EBITDA, Capex, Cash) and at least one period.');
  const head = clean[0].map((c) => String(c ?? '').trim().toLowerCase());
  const find = (...names: RegExp[]) => head.findIndex((h) => names.some((n) => n.test(h)));
  const col = {
    period: find(/^(period|month|quarter|date)/),
    revenue: find(/revenue|sales/),
    ebitda: find(/ebitda/),
    capex: find(/capex|capital ex/),
    cash: find(/^cash|cash balance|ending cash/),
    debt: find(/senior|debt|loan balance/),
  };
  if (col.period < 0) throw new Error('No "Period" column found. Put Period, Revenue, EBITDA, Capex, Cash in the first row.');
  if (col.revenue < 0 && col.ebitda < 0) throw new Error('Need at least a Revenue or an EBITDA column.');
  const periods: ActualPeriod[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  const freqs = new Set<OwnFreq>();
  const val = (r: (string | number | null)[], k: number) => (k < 0 ? null : parseAmount(r[k]));
  for (const r of clean.slice(1)) {
    const p = parsePeriod(r[col.period]);
    if (!p || seen.has(p.key)) {
      skipped++;
      continue;
    }
    seen.add(p.key);
    freqs.add(p.freq);
    periods.push({ period: p.key, revenue: val(r, col.revenue) ?? 0, ebitda: val(r, col.ebitda) ?? 0, capex: val(r, col.capex) ?? 0, cash: val(r, col.cash), seniorDebt: val(r, col.debt) });
    if (periods.length > MAX_PERIODS_OWN) throw new Error('SearchCase tracks up to ' + MAX_PERIODS_OWN + ' periods (10 years of months).');
  }
  if (!periods.length) throw new Error('No rows had a period it could read. Use 2027-01, Jan 2027 or 2027-Q1.');
  if (freqs.size > 1) throw new Error('Mixes months and quarters. Use one frequency per file.');
  periods.sort((a, b) => parsePeriod(a.period)!.end - parsePeriod(b.period)!.end);
  return { periods, frequency: [...freqs][0], skipped };
}

export function actualsCsv(o: OwnState): string {
  const q = (s: string) => (/[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);
  const rows = [['Period', 'Revenue', 'EBITDA', 'Capex', 'Cash', 'Senior debt']];
  for (const p of o.periods) rows.push([p.period, String(Math.round(p.revenue)), String(Math.round(p.ebitda)), String(Math.round(p.capex)), p.cash === null ? '' : String(Math.round(p.cash)), p.seniorDebt === null ? '' : String(Math.round(p.seniorDebt))]);
  return rows.map((r) => r.map(q).join(',')).join('\n') + '\n';
}
export const ACTUALS_TEMPLATE = 'Period,Revenue,EBITDA,Capex,Cash,Senior debt\n2027-01,,,,,\n2027-02,,,,,\n2027-03,,,,,\n';
export const parseActualsText = (text: string) => parseActualsTable(parseDelimited(text));

// ---------------------------------------------------------------- the plan, by month

export interface PlanMonth {
  revenue: number;
  ebitda: number;
  capex: number;
  consulting: number;
  debtService: number;
}

export class Plan {
  readonly pm: ModelResult;
  readonly c0: number;
  private readonly senior: number[];
  constructor(inputs: DealInputs, closeMonth: string) {
    this.pm = runModel({ ...inputs, holdYears: MAX_YEARS });
    this.c0 = parsePeriod(closeMonth)!.end;
    const m = this.pm;
    const nper = m.inputs.seniorType === 'sba' ? 120 : Math.min(30, Math.max(1, Math.round(m.inputs.conventionalAmortYears))) * 12;
    this.senior = amortize(m.su.seniorLoan, m.seniorRate / 12, nper).map((r) => r.balance);
  }
  /** Hold year (1-based) a month falls in; 0 = before close. */
  yearOf(a: number) {
    return a < this.c0 ? 0 : Math.floor((a - this.c0) / 12) + 1;
  }
  month(a: number): PlanMonth {
    const m = this.pm;
    const y = this.yearOf(a);
    if (y === 0) return { revenue: m.inputs.revenue / 12, ebitda: m.adjEbitda / 12, capex: (m.inputs.capexPct * m.inputs.revenue) / 12, consulting: 0, debtService: m.years[0].debtService / 12 };
    const Y = m.years[Math.min(y, MAX_YEARS) - 1];
    return { revenue: Y.revenue / 12, ebitda: Y.ebitda / 12, capex: Y.capex / 12, consulting: Y.consulting / 12, debtService: Y.debtService / 12 };
  }
  /** Planned cash on hand at the end of month a (working capital funded at close plus retained cash). */
  cash(a: number): number | null {
    if (a < this.c0) return null;
    const m = this.pm;
    const k = a - this.c0 + 1;
    const y = Math.min(MAX_YEARS, Math.ceil(k / 12));
    const within = Math.min(12, k - (y - 1) * 12);
    const prev = y > 1 ? m.years[y - 2].cumulativeCash : 0;
    return Math.max(0, m.inputs.workingCapital) + prev + (m.years[y - 1].fcfe * within) / 12;
  }
  /** Scheduled balances at the end of month a. */
  debt(a: number): { senior: number; seller: number; addOn: number } {
    const m = this.pm;
    if (a < this.c0) return { senior: m.su.seniorLoan, seller: m.su.sellerNote, addOn: 0 };
    const k = a - this.c0 + 1;
    const senior = k <= this.senior.length ? this.senior[k - 1] : 0;
    const y = Math.min(MAX_YEARS, Math.ceil(k / 12));
    const within = Math.min(12, k - (y - 1) * 12) / 12;
    const Y = m.years[y - 1];
    const sBeg = Y.sellerBalance + Y.sellerPrincipal;
    const aBeg = Y.addOnBalance + Y.addOnPrincipal;
    return { senior, seller: sBeg + (Y.sellerBalance - sBeg) * within, addOn: aBeg + (Y.addOnBalance - aBeg) * within };
  }
}

// ---------------------------------------------------------------- computations

export interface LtmPoint {
  month: number;
  revenue: number;
  ebitda: number;
  consulting: number;
  debtService: number;
  dscr: number | null;
  seniorDebt: number;
  totalDebt: number;
  leverage: number | null;
  /** Months in the window before close, filled at the historical run rate. */
  preClose: number;
  /** Months in the window from the trend projection (early warning only). */
  projected: number;
}

export interface CovenantTest {
  month: number;
  label: string;
  dscr: number | null;
  dscrMin: number;
  /** DSCR / minimum - 1. */
  dscrHeadroom: number | null;
  /** How much LTM EBITDA could fall before the DSCR test fails. */
  dscrCushion: number | null;
  dscrOk: boolean;
  leverage: number | null;
  leverageMax: number;
  levHeadroom: number | null;
  levCushion: number | null;
  levOk: boolean;
  ok: boolean;
  preClose: number;
}

export interface VarianceRow {
  period: string;
  label: string;
  months: number[];
  revenue: number;
  planRevenue: number;
  ebitda: number;
  planEbitda: number;
  capex: number;
  planCapex: number;
  cash: number | null;
  planCash: number | null;
}

export interface EarlyWarning {
  /** Trend in monthly EBITDA ($ per month per month) and the months it is based on. */
  slope: number | null;
  basis: number;
  /** First covenant test date that fails if the trend continues (null = none within the horizon). */
  breach: { month: number; label: string; covenant: 'dscr' | 'leverage'; value: number | null; monthsAway: number } | null;
  horizon: number;
  /** Projected LTM path (for the chart). */
  path: LtmPoint[];
  inBreachNow: boolean;
}

export interface Runway {
  cash: number | null;
  /** Average monthly change in cash over the last observations. */
  monthlyChange: number | null;
  basisMonths: number;
  /** Months until cash reaches the minimum (null = not burning). */
  months: number | null;
  minCash: number;
  path: { month: number; cash: number; projected: boolean }[];
}

export interface Mark {
  month: number;
  ltmEbitda: number;
  multiple: number;
  entryMultiple: number | null;
  ev: number;
  totalDebt: number;
  cash: number;
  netDebt: number;
  equity: number;
  invested: number;
  moic: number | null;
  bridge: BridgeItem[];
  yearsHeld: number;
  /** Add-on equity called so far and years since each call. */
  addOnCalls: { amount: number; years: number }[];
}

export interface CapRow {
  holder: string;
  instrument: string;
  invested: number | null;
  ownership: number | null;
  value: number;
  note: string;
}

export interface OwnResult {
  plan: Plan;
  months: Map<number, { revenue: number; ebitda: number; capex: number }>;
  first: number | null;
  last: number | null;
  rows: VarianceRow[];
  ltm: LtmPoint[];
  tests: CovenantTest[];
  current: CovenantTest | null;
  warning: EarlyWarning;
  runway: Runway;
  mark: Mark | null;
  cap: CapRow[];
  quarters: number[];
}

function expand(o: OwnState) {
  const months = new Map<number, { revenue: number; ebitda: number; capex: number }>();
  const cash = new Map<number, number>();
  const debt = new Map<number, number>();
  for (const p of o.periods) {
    const ms = periodMonths(p.period);
    if (!ms.length) continue;
    for (const a of ms) months.set(a, { revenue: p.revenue / ms.length, ebitda: p.ebitda / ms.length, capex: p.capex / ms.length });
    const end = ms[ms.length - 1];
    if (p.cash !== null) cash.set(end, p.cash);
    if (p.seniorDebt !== null) debt.set(end, p.seniorDebt);
  }
  return { months, cash, debt };
}

function ltmAt(plan: Plan, a: number, get: (m: number) => { revenue: number; ebitda: number } | null, debtOverride: Map<number, number>, projectedFrom = Infinity): LtmPoint | null {
  let revenue = 0;
  let ebitda = 0;
  let consulting = 0;
  let ds = 0;
  let pre = 0;
  let proj = 0;
  for (let k = a - 11; k <= a; k++) {
    const pmo = plan.month(k);
    ds += pmo.debtService;
    if (k < plan.c0) {
      revenue += pmo.revenue;
      ebitda += pmo.ebitda;
      pre++;
      continue;
    }
    const v = get(k);
    if (v === null) return null;
    ebitda += v.ebitda;
    revenue += v.revenue;
    consulting += pmo.consulting;
    if (k >= projectedFrom) proj++;
  }
  const d = plan.debt(a);
  const seniorDebt = debtOverride.has(a) ? debtOverride.get(a)! + d.addOn : d.senior + d.addOn;
  return { month: a, revenue, ebitda, consulting, debtService: ds, dscr: ds > 0.5 ? (ebitda - consulting) / ds : null, seniorDebt, totalDebt: seniorDebt + d.seller, leverage: ebitda > 0 ? seniorDebt / ebitda : null, preClose: pre, projected: proj };
}

const isTest = (a: number, f: TestFreq) => (f === 'annual' ? a % 12 === 11 : (a % 12) % 3 === 2);

function test(p: LtmPoint, o: OwnState): CovenantTest {
  const dscrOk = p.dscr === null || p.dscr >= o.dscrMin - 1e-9;
  const levOk = !o.leverageOn || p.seniorDebt <= 0.5 || (p.leverage !== null && p.leverage <= o.leverageMax + 1e-9);
  return {
    month: p.month,
    label: o.testFrequency === 'annual' ? 'FY ' + Math.floor(p.month / 12) : quarterLabel(p.month),
    dscr: p.dscr,
    dscrMin: o.dscrMin,
    dscrHeadroom: p.dscr === null ? null : p.dscr / o.dscrMin - 1,
    dscrCushion: p.debtService > 0.5 ? p.ebitda - p.consulting - o.dscrMin * p.debtService : null,
    dscrOk,
    leverage: p.leverage,
    leverageMax: o.leverageMax,
    levHeadroom: o.leverageOn && p.leverage !== null ? 1 - p.leverage / o.leverageMax : null,
    levCushion: o.leverageOn && p.seniorDebt > 0.5 ? p.ebitda - p.seniorDebt / o.leverageMax : null,
    levOk,
    ok: dscrOk && levOk,
    preClose: p.preClose,
  };
}

export function computeOwn(inputs: DealInputs, o: OwnState): OwnResult {
  const plan = new Plan(inputs, o.closeMonth);
  const { months, cash, debt } = expand(o);
  const keys = [...months.keys()].filter((a) => a >= plan.c0).sort((x, y) => x - y);
  const first = keys.length ? keys[0] : null;
  const last = keys.length ? keys[keys.length - 1] : null;
  const getA = (k: number) => months.get(k) ?? null;

  const rows: VarianceRow[] = o.periods
    .map((p) => {
      const ms = periodMonths(p.period);
      const pl = ms.map((a) => plan.month(a));
      const end = ms[ms.length - 1];
      return {
        period: p.period,
        label: periodLabel(p.period),
        months: ms,
        revenue: p.revenue,
        planRevenue: pl.reduce((s, x) => s + x.revenue, 0),
        ebitda: p.ebitda,
        planEbitda: pl.reduce((s, x) => s + x.ebitda, 0),
        capex: p.capex,
        planCapex: pl.reduce((s, x) => s + x.capex, 0),
        cash: p.cash,
        planCash: plan.cash(end),
      };
    })
    .filter((r) => r.months.length && r.months[0] >= plan.c0);

  const ltm: LtmPoint[] = [];
  if (first !== null && last !== null) for (let a = first; a <= last; a++) {
    const p = ltmAt(plan, a, getA, debt);
    if (p) ltm.push(p);
  }
  const tests = ltm.filter((p) => isTest(p.month, o.testFrequency)).map((p) => test(p, o));
  const lastPoint = ltm.length ? ltm[ltm.length - 1] : null;
  const current = lastPoint ? { ...test(lastPoint, o), label: 'Latest (' + monthLabel(lastPoint.month) + ')' } : null;

  // Early warning: linear trend in monthly EBITDA over the last 6 months of actuals, projected forward.
  const recent = keys.slice(-6);
  let slope: number | null = null;
  let intercept = 0;
  const warnPath: LtmPoint[] = [];
  let breach: EarlyWarning['breach'] = null;
  const horizon = 36;
  if (recent.length >= 3 && last !== null) {
    const xs = recent.map((a) => a - last);
    const ys = recent.map((a) => months.get(a)!.ebitda);
    const mx = xs.reduce((s, x) => s + x, 0) / xs.length;
    const my = ys.reduce((s, y) => s + y, 0) / ys.length;
    const sxx = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
    slope = sxx > 0 ? xs.reduce((s, x, k) => s + (x - mx) * (ys[k] - my), 0) / sxx : 0;
    intercept = my - slope * mx;
    const get = (k: number) => (k <= last ? getA(k) : { revenue: r0(k), ebitda: intercept + slope! * (k - last) });
    const r0 = (k: number) => plan.month(k).revenue;
    const end = Math.min(last + horizon, plan.c0 + MAX_YEARS * 12 - 1);
    for (let a = last + 1; a <= end; a++) {
      const p = ltmAt(plan, a, get, new Map(), last + 1);
      if (!p) continue;
      warnPath.push(p);
      if (!breach && isTest(a, o.testFrequency)) {
        const t = test(p, o);
        if (!t.ok) breach = { month: a, label: t.label, covenant: t.dscrOk ? 'leverage' : 'dscr', value: t.dscrOk ? t.leverage : t.dscr, monthsAway: a - last };
      }
    }
  }
  const warning: EarlyWarning = { slope, basis: recent.length >= 3 ? recent.length : 0, breach, horizon, path: warnPath, inBreachNow: current ? !current.ok : false };

  // Cash runway
  const cashObs = [...cash.entries()].filter(([a]) => a >= plan.c0).sort((x, y) => x[0] - y[0]);
  const obs = cashObs.slice(-4);
  let runway: Runway = { cash: null, monthlyChange: null, basisMonths: 0, months: null, minCash: o.minCash, path: [] };
  if (obs.length) {
    const [la, lc] = obs[obs.length - 1];
    const span = obs.length >= 2 ? la - obs[0][0] : 0;
    const chg = span > 0 ? (lc - obs[0][1]) / span : null;
    const months = chg !== null && chg < 0 ? Math.max(0, (lc - o.minCash) / -chg) : null;
    const path = cashObs.map(([a, c]) => ({ month: a, cash: c, projected: false }));
    if (chg !== null) for (let k = 1; k <= 24; k++) path.push({ month: la + k, cash: lc + chg * k, projected: true });
    runway = { cash: lc, monthlyChange: chg, basisMonths: span, months, minCash: o.minCash, path };
  }

  const mark = last !== null && lastPoint ? markAt(o, plan, lastPoint, cash, debt) : null;
  const cap = mark ? capTable(plan.pm, mark) : [];
  const quarters: number[] = [];
  if (first !== null && last !== null) for (let a = first; a <= last; a++) if (a % 3 === 2 && [a - 2, a - 1, a].every((k) => k < plan.c0 || months.has(k))) quarters.push(a);
  return { plan, months, first, last, rows, ltm, tests, current, warning, runway, mark, cap, quarters };
}

/** Mark-to-model at month a: multiple x LTM EBITDA - net debt, with a bridge from equity invested. */
export function markAt(o: OwnState, plan: Plan, p: LtmPoint, cash: Map<number, number>, debtOverride: Map<number, number>): Mark {
  const m = plan.pm;
  const a = p.month;
  const price = Math.max(0, m.inputs.purchasePrice);
  const E0 = m.adjEbitda;
  const entry = E0 > 0 ? price / E0 : null;
  const multiple = o.markMultiple ?? entry ?? m.effExitMultiple;
  const ev = multiple * p.ebitda;
  const d = plan.debt(a);
  const senior = debtOverride.has(a) ? debtOverride.get(a)! : d.senior;
  const totalDebt = senior + d.seller + d.addOn;
  let cashNow = 0;
  for (const [k, v] of cash) if (k <= a && k >= plan.c0) cashNow = v;
  if (![...cash.keys()].some((k) => k <= a && k >= plan.c0)) cashNow = plan.cash(a) ?? 0;
  const started = m.addOns.filter((x) => plan.c0 + (x.year - 1) * 12 <= a);
  const aoEq = started.reduce((s, x) => s + x.equity, 0);
  const aoCosts = started.reduce((s, x) => s + x.costs, 0);
  const aoPrice = started.reduce((s, x) => s + x.price, 0);
  const aoDebt = started.reduce((s, x) => s + x.debt, 0);
  const invested = m.su.totalEquity + aoEq;
  const leakage = m.su.totalEquity - (price - m.su.seniorLoan - m.su.sellerNote);
  const items: BridgeItem[] = [{ key: 'equity', label: 'Equity invested' + (aoEq > 0 ? ' (incl. add-ons)' : ''), amount: invested, kind: 'start' }];
  const step = (key: string, label: string, amount: number) => Math.abs(amount) >= 0.5 && items.push({ key, label, amount, kind: 'step' });
  step('leakage', 'Fees, closing costs & working capital', -leakage - aoCosts);
  step('aoPrice', 'Add-on prices paid', -aoPrice);
  step('growth', 'EBITDA growth (at entry multiple)', entry !== null ? entry * (p.ebitda - E0) : 0);
  step('multiple', 'Multiple change (mark vs. entry)', entry !== null ? (multiple - entry) * p.ebitda : ev - price);
  step('paydown', 'Debt paid down', m.su.seniorLoan + m.su.sellerNote + aoDebt - totalDebt);
  step('cash', 'Cash on hand', cashNow);
  const equity = ev - totalDebt + cashNow;
  items.push({ key: 'mark', label: 'Equity value at mark', amount: equity, kind: 'end' });
  const addOnCalls = started.filter((x) => x.equity > 0).map((x) => ({ amount: x.equity, years: Math.max(0, (a - (plan.c0 + (x.year - 1) * 12) + 1) / 12) }));
  return { month: a, ltmEbitda: p.ebitda, multiple, entryMultiple: entry, ev, totalDebt, cash: cashNow, netDebt: totalDebt - cashNow, equity, invested, moic: invested > 0 ? equity / invested : null, bridge: items, yearsHeld: Math.max(0, (a - plan.c0 + 1) / 12), addOnCalls };
}

/** Who owns what at the mark. Search fund: close and time tranches vested to date; the performance tranche vests only at exit. */
export function capTable(m: ModelResult, mk: Mark): CapRow[] {
  const i = m.inputs;
  const sf = i.mode === 'search_fund';
  const searchCap = sf ? Math.max(0, i.searchCapital) : 0;
  const invCred = m.su.investorCash + (sf ? i.stepUp * searchCap : 0);
  const sCred = m.su.searcherCash;
  const third = Math.min(Math.max(i.searcherMaxPct, 0), 1) / 3;
  const vested = sf ? third + third * Math.min(mk.yearsHeld / Math.max(1, i.vestYears), 1) : Math.min(Math.max(i.searcherCommonPct, 0), 1);
  const sShare = m.su.totalEquity > 0 ? m.su.searcherCash / m.su.totalEquity : 0;
  const aoEq = mk.invested - m.su.totalEquity;
  const extra = mk.addOnCalls.map((c) => ({ inv: c.amount * (1 - sShare), s: c.amount * sShare, years: c.years }));
  const wf = waterfall(Math.max(0, mk.equity), mk.yearsHeld, invCred, sCred, i.prefRate, vested, extra);
  const rows: CapRow[] = [
    { holder: sf ? 'Investors' : 'Outside investors', instrument: 'Participating preferred' + (i.prefRate > 0 ? ' (' + (i.prefRate * 100).toFixed(0) + '% pref)' : '') + ' + common', invested: m.su.investorCash + searchCap + aoEq * (1 - sShare), ownership: 1 - vested, value: wf.investor, note: sf ? 'Includes search capital with a ' + i.stepUp.toFixed(1) + 'x step-up' : '' },
    { holder: sf ? 'Searcher' : 'You (buyer)', instrument: sf ? 'Common (vested to date)' : 'Common', invested: m.su.searcherCash + aoEq * sShare, ownership: vested, value: wf.searcher, note: sf ? 'Up to ' + (third * 100).toFixed(1) + '% more vests on investor IRR at exit' : '' },
    { holder: 'Lenders', instrument: (i.seniorType === 'sba' ? 'SBA 7(a) loan' : 'Senior term loan') + (m.su.sellerNote > 0 ? ', seller note' : '') + (mk.addOnCalls.length ? ', add-on loans' : ''), invested: null, ownership: null, value: mk.totalDebt, note: 'Balance outstanding; repaid before equity' },
  ];
  return rows.filter((r) => (r.invested === null ? r.value > 0 : r.invested > 0 || r.ownership));
}

// ---------------------------------------------------------------- board pack

export interface BoardMetric {
  label: string;
  actual: number | null;
  plan: number | null;
  kind: 'usd' | 'pct' | 'mult';
}

export interface BoardPack {
  quarter: number;
  label: string;
  quarterRows: BoardMetric[];
  ytdRows: BoardMetric[];
  ltm: LtmPoint | null;
  test: CovenantTest | null;
  mark: Mark | null;
  cap: CapRow[];
  prompts: string[];
  cash: number | null;
}

const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

export function boardPack(o: OwnState, r: OwnResult, quarterEnd: number): BoardPack {
  const plan = r.plan;
  const qm = [quarterEnd - 2, quarterEnd - 1, quarterEnd].filter((a) => a >= plan.c0);
  const ytd: number[] = [];
  for (let a = Math.max(plan.c0, quarterEnd - (quarterEnd % 12)); a <= quarterEnd; a++) ytd.push(a);
  const act = (ms: number[], f: 'revenue' | 'ebitda' | 'capex') => (ms.every((a) => r.months.has(a)) ? sum(ms.map((a) => r.months.get(a)![f])) : null);
  const pl = (ms: number[], f: 'revenue' | 'ebitda' | 'capex') => sum(ms.map((a) => plan.month(a)[f]));
  const block = (ms: number[]): BoardMetric[] => {
    const rv = act(ms, 'revenue');
    const eb = act(ms, 'ebitda');
    const prv = pl(ms, 'revenue');
    const peb = pl(ms, 'ebitda');
    return [
      { label: 'Revenue', actual: rv, plan: prv, kind: 'usd' },
      { label: 'Adj. EBITDA', actual: eb, plan: peb, kind: 'usd' },
      { label: 'EBITDA margin', actual: rv && eb !== null ? eb / rv : null, plan: prv ? peb / prv : null, kind: 'pct' },
      { label: 'Capex', actual: act(ms, 'capex'), plan: pl(ms, 'capex'), kind: 'usd' },
    ];
  };
  const quarterRows = block(qm);
  const ltm = r.ltm.find((p) => p.month === quarterEnd) ?? null;
  const t = ltm ? test(ltm, o) : null;
  const { cash, debt } = expand(o);
  let cashQ: number | null = null;
  for (const [k, v] of cash) if (k <= quarterEnd && k >= plan.c0 && k > quarterEnd - 3) cashQ = v;
  const mark = ltm ? markAt(o, plan, ltm, cash, debt) : null;
  const cap = mark ? capTable(plan.pm, mark) : [];
  const planCash = plan.cash(quarterEnd);
  const prompts: string[] = [];
  const pctv = (a: number, b: number) => (b !== 0 ? (a - b) / Math.abs(b) : 0);
  const fmt$ = (x: number) => (x < 0 ? '-' : '') + '$' + Math.abs(Math.round(x)).toLocaleString('en-US');
  const [rv, eb, mg, cx] = quarterRows;
  if (rv.actual !== null && rv.plan) {
    const v = pctv(rv.actual, rv.plan);
    if (v <= -0.05) prompts.push('Revenue was ' + (Math.abs(v) * 100).toFixed(0) + '% (' + fmt$(rv.plan - rv.actual) + ') below plan. Was it volume, price, mix or timing, and how much comes back next quarter?');
    else if (v >= 0.05) prompts.push('Revenue beat plan by ' + (v * 100).toFixed(0) + '% (' + fmt$(rv.actual - rv.plan) + '). Is it repeatable, or pulled forward from next quarter?');
  }
  if (eb.actual !== null && eb.plan) {
    const v = pctv(eb.actual, eb.plan);
    if (v <= -0.05) prompts.push('Adj. EBITDA missed plan by ' + fmt$(eb.plan - eb.actual) + ' (' + (Math.abs(v) * 100).toFixed(0) + '%). Which cost lines drove it, and what is the fix and its timing?');
    else if (v >= 0.05) prompts.push('Adj. EBITDA beat plan by ' + fmt$(eb.actual - eb.plan) + '. Which drivers, and should the plan be raised?');
  }
  if (mg.actual !== null && mg.plan !== null && Math.abs(mg.actual - mg.plan) >= 0.01) prompts.push('Margin was ' + (mg.actual * 100).toFixed(1) + '% vs. ' + (mg.plan * 100).toFixed(1) + '% planned. Pricing, labor, materials or one-offs?');
  if (cx.actual !== null && cx.plan && pctv(cx.actual, cx.plan) >= 0.25) prompts.push('Capex ran ' + fmt$(cx.actual - cx.plan) + ' over plan. Growth or maintenance, and is more coming?');
  if (cashQ !== null && planCash !== null && cashQ < planCash * 0.9) prompts.push('Cash ended at ' + fmt$(cashQ) + ' vs. ' + fmt$(planCash) + ' planned. Working capital, timing of payments, or earnings?');
  if (t && !t.ok) prompts.push('A covenant failed this quarter. What is the plan with the lender (cure, waiver or amendment)?');
  else if (t && t.dscrHeadroom !== null && t.dscrHeadroom < 0.15) prompts.push('DSCR headroom is only ' + (t.dscrHeadroom * 100).toFixed(0) + '%. What would it take to rebuild a cushion?');
  if (r.warning.breach && r.warning.breach.month > quarterEnd) prompts.push('At the current EBITDA trend, the ' + (r.warning.breach.covenant === 'dscr' ? 'DSCR' : 'leverage') + ' covenant would fail at ' + r.warning.breach.label + '. What changes the trend?');
  prompts.push('Top three priorities for next quarter, and the one metric that shows each is on track.');
  prompts.push('Key hires, departures, customers won or lost, and anything the board should help with.');
  return { quarter: quarterEnd, label: quarterLabel(quarterEnd), quarterRows, ytdRows: block(ytd), ltm, test: t, mark, cap, prompts, cash: cashQ };
}

/** Plain-text investor update for the user to copy (SearchCase never sends anything). */
export function investorUpdate(inputs: DealInputs, bp: BoardPack): { subject: string; body: string } {
  const fmt$ = (x: number | null) => (x === null ? 'n/a' : (x < 0 ? '-' : '') + '$' + Math.abs(Math.round(x)).toLocaleString('en-US'));
  const pc = (x: number | null) => (x === null ? 'n/a' : (x * 100).toFixed(1) + '%');
  const vs = (mt: BoardMetric) => (mt.actual === null || mt.plan === null || mt.plan === 0 ? '' : ' (' + (mt.actual >= mt.plan ? '+' : '') + (((mt.actual - mt.plan) / Math.abs(mt.plan)) * 100).toFixed(0) + '% vs. plan)');
  const name = (inputs.name || 'the company').replace(/^Example: /, '');
  const [rv, eb, mg] = bp.quarterRows;
  const t = bp.test;
  const lines = [
    'Hi all,',
    '',
    'Here is the ' + bp.label + ' update for ' + name + '.',
    '',
    'Headlines',
    '- Revenue: ' + fmt$(rv.actual) + vs(rv),
    '- Adj. EBITDA: ' + fmt$(eb.actual) + vs(eb) + ', margin ' + pc(mg.actual),
    '- LTM adj. EBITDA: ' + fmt$(bp.ltm?.ebitda ?? null),
    '- Cash at quarter end: ' + fmt$(bp.cash),
    t ? '- Lender covenants: DSCR ' + (t.dscr === null ? 'n/a' : t.dscr.toFixed(2) + 'x') + ' vs. ' + t.dscrMin.toFixed(2) + 'x minimum' + (t.leverage !== null ? '; senior leverage ' + t.leverage.toFixed(2) + 'x' : '') + ' — ' + (t.ok ? 'in compliance' : 'NOT in compliance') : '- Lender covenants: not enough history to test yet',
    bp.mark ? '- Mark: ' + bp.mark.multiple.toFixed(1) + 'x LTM EBITDA less net debt = ' + fmt$(bp.mark.equity) + ' of equity value' + (bp.mark.moic !== null ? ' (' + bp.mark.moic.toFixed(2) + 'x invested capital)' : '') + '. Internal estimate, not an appraisal.' : '',
    '',
    'What went well',
    '- [add]',
    '',
    'What did not',
    '- [add]',
    '',
    'Priorities next quarter',
    '- [add]',
    '',
    'Where you can help',
    '- [add]',
    '',
    'The full board pack is attached. Happy to walk through any of it.',
    '',
    'Best,',
    '[your name]',
  ].filter((l, k, a) => !(l === '' && a[k - 1] === ''));
  return { subject: name + ': ' + bp.label + ' investor update', body: lines.join('\n') };
}

/** Illustrative actuals for a sample deal: on plan, then a soft patch so the early warning has something to show. */
export function exampleActuals(inputs: DealInputs, closeMonth: string, months = 15): OwnState {
  const o = { ...defaultOwn(inputs), closeMonth, isExample: true };
  const plan = new Plan(inputs, closeMonth);
  let seed = 20261212;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) - 0.5;
  const periods: ActualPeriod[] = [];
  let cashBal = Math.max(0, inputs.workingCapital);
  for (let k = 0; k < months; k++) {
    const a = plan.c0 + k;
    const p = plan.month(a);
    const season = 1 + 0.08 * Math.sin(((a % 12) / 12) * 2 * Math.PI);
    const soft = k >= months - 6 ? 1 - 0.07 * (k - (months - 7)) : 1;
    const revenue = p.revenue * season * (1 + 0.04 * rnd()) * (soft > 0 ? 0.5 + soft / 2 : 0.5);
    const ebitda = p.ebitda * season * (1 + 0.1 * rnd()) * Math.max(0.2, soft);
    const capex = p.capex * (1 + 0.3 * rnd());
    cashBal += ebitda - capex - p.debtService - p.consulting - 0.15 * Math.max(0, ebitda - p.debtService);
    periods.push({ period: monthKey(a), revenue: Math.round(revenue), ebitda: Math.round(ebitda), capex: Math.round(capex), cash: Math.round(cashBal), seniorDebt: null });
  }
  return { ...o, periods };
}
