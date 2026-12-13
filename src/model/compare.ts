import { redFlags, type Flag } from './flags';
import { runModel } from './model';
import { DEFAULT_MC, simulate, type McSummary } from './montecarlo';
import { evaluate } from './optimizer';
import type { DealInputs, ModelResult } from './types';

export interface CompareInput {
  id: string;
  name: string;
  inputs: DealInputs;
}

export interface CompareRow extends CompareInput {
  model: ModelResult;
  flags: Flag[];
  high: number;
  medium: number;
  risk: McSummary;
  sba: SbaStatus;
  /** First projected year in which cumulative cash flow to equity covers the cash put in (null: not within the hold). */
  payback: number | null;
  /** 0-100 risk-adjusted score (average rank position across SCORE_METRICS). */
  score: number;
  rank: number;
}

export type Fmt = 'usd' | 'pct' | 'pct1' | 'mult' | 'int' | 'irr' | 'year';

export interface Metric {
  key: string;
  label: string;
  better: 'high' | 'low' | null;
  fmt: Fmt;
  get: (r: Omit<CompareRow, 'score' | 'rank'>) => number | null;
  /** Counts toward the risk-adjusted score. */
  scored?: boolean;
  /** What to show when the value is missing. */
  none?: string;
}

export const METRICS: Metric[] = [
  { key: 'price', label: 'Purchase price', better: null, fmt: 'usd', get: (r) => r.inputs.purchasePrice },
  { key: 'mult', label: 'Price / adj. EBITDA', better: 'low', fmt: 'mult', get: (r) => r.model.priceToEbitda },
  { key: 'cash', label: 'Cash to close', better: 'low', fmt: 'usd', get: (r) => r.model.su.totalEquity },
  { key: 'loan', label: 'Senior loan', better: null, fmt: 'usd', get: (r) => r.model.su.seniorLoan },
  { key: 'hdscr', label: 'Historical DSCR (lender test)', better: 'high', fmt: 'mult', get: (r) => r.model.historicalDscr },
  { key: 'dscr1', label: 'Year-1 DSCR', better: 'high', fmt: 'mult', get: (r) => r.model.year1Dscr, scored: true },
  { key: 'mindscr', label: 'Lowest DSCR in hold', better: 'high', fmt: 'mult', get: (r) => r.model.minDscr },
  { key: 'irr', label: 'Buyer IRR (base)', better: 'high', fmt: 'irr', get: (r) => r.model.headlineIrr, scored: true },
  { key: 'moic', label: 'Buyer MOIC (base)', better: 'high', fmt: 'mult', get: (r) => r.model.headlineMoic },
  { key: 'payback', label: 'Payback year (cash flow to equity)', better: 'low', fmt: 'year', get: (r) => r.payback, none: 'Not in hold' },
  { key: 'chargeoff', label: 'Industry SBA charge-off rate', better: 'low', fmt: 'pct1', get: (r) => (r.inputs.histChargeOffRate > 0 ? r.inputs.histChargeOffRate : null), none: 'Not set' },
  { key: 'p50', label: 'Median IRR (simulated)', better: 'high', fmt: 'irr', get: (r) => r.risk.irr.p50 },
  { key: 'ploss', label: 'Chance of losing money', better: 'low', fmt: 'pct', get: (r) => r.risk.pLoss, scored: true },
  { key: 'pbreach', label: 'Chance DSCR breaks minimum', better: 'low', fmt: 'pct', get: (r) => r.risk.pBreach, scored: true },
  { key: 'high', label: 'High-risk red flags', better: 'low', fmt: 'int', get: (r) => r.high, scored: true },
  { key: 'medium', label: 'Watch items', better: 'low', fmt: 'int', get: (r) => r.medium },
];

/** Position score in [0,1] for each row on one metric (1 = best). Ties share the average; missing values rank last. */
export function positionScores(values: (number | null)[], better: 'high' | 'low'): number[] {
  const n = values.length;
  if (n <= 1) return values.map(() => 1);
  const key = (v: number | null) => (v === null || !Number.isFinite(v) ? -Infinity : better === 'high' ? v : -v);
  const order = values.map((v, i) => ({ k: key(v), i })).sort((a, b) => b.k - a.k);
  const out = new Array<number>(n);
  for (let a = 0; a < n; ) {
    let b = a;
    while (b + 1 < n && order[b + 1].k === order[a].k) b++;
    const pos = (a + b) / 2;
    for (let c = a; c <= b; c++) out[order[c].i] = 1 - pos / (n - 1);
    a = b + 1;
  }
  return out;
}

export interface SbaStatus {
  /** False for a conventional senior loan: the SBA tests do not apply. */
  applicable: boolean;
  pass: boolean;
  failures: string[];
}

/**
 * The SBA hard constraints the optimizer uses (equity injection and its cash share, the loan cap, DSCR of 1.25x on the
 * historical test and every projected year), applied to the deal exactly as structured, plus the earnout ban.
 */
export function sbaStatus(inputs: DealInputs): SbaStatus {
  if (inputs.seniorType !== 'sba') return { applicable: false, pass: true, failures: [] };
  const c = evaluate(
    inputs,
    { equityPct: inputs.equityPct, sellerNotePct: inputs.sellerNotePct, standbyYears: inputs.sellerNoteStandbyYears },
    { objective: 'irr', maxSellerNotePct: 1, allowedStandbyYears: [inputs.sellerNoteStandbyYears] },
  );
  const failures = c.failures.map((f) => f.message);
  if (inputs.earnoutAmount > 0) failures.push('Has an earnout, which SBA 7(a) does not allow (SOP 50 10 8.1, Appendix 15, A.8).');
  return { applicable: true, pass: failures.length === 0, failures };
}

/** First year whose cumulative cash flow to equity (after debt service, capex and taxes) reaches the cash put in at closing. */
export function paybackYear(m: ModelResult): number | null {
  const cashIn = m.su.totalEquity;
  if (!(cashIn > 0)) return null;
  const y = m.years.find((r) => r.cumulativeCash >= cashIn - 0.5);
  return y ? y.year : null;
}

export function compareDeals(deals: CompareInput[], runs = 1000, seed = DEFAULT_MC.seed): CompareRow[] {
  const base = deals.map((d) => {
    const model = runModel(d.inputs);
    const flags = redFlags(model);
    return {
      ...d,
      model,
      flags,
      high: flags.filter((f) => f.severity === 'high').length,
      medium: flags.filter((f) => f.severity === 'medium').length,
      risk: simulate(d.inputs, { ...DEFAULT_MC, runs, seed }),
      sba: sbaStatus(d.inputs),
      payback: paybackYear(model),
    };
  });
  const scored = METRICS.filter((m) => m.scored);
  const totals = base.map(() => 0);
  for (const m of scored) {
    const ps = positionScores(base.map((r) => m.get(r)), m.better as 'high' | 'low');
    ps.forEach((p, i) => (totals[i] += p));
  }
  const rows = base.map((r, i) => ({ ...r, score: Math.round((totals[i] / scored.length) * 100), rank: 0 }));
  const sorted = rows.slice().sort((a, b) => b.score - a.score || (b.model.headlineIrr ?? -9) - (a.model.headlineIrr ?? -9));
  sorted.forEach((r, k) => (r.rank = k + 1));
  return sorted;
}

/** Index of the best row for a metric, or -1 when there is no clear best (all equal or no direction). */
export function bestIndex(rows: CompareRow[], m: Metric): number {
  if (!m.better || rows.length < 2) return -1;
  const vals = rows.map((r) => m.get(r));
  let best = -1;
  for (let i = 0; i < vals.length; i++) {
    const v = vals[i];
    if (v === null || !Number.isFinite(v)) continue;
    if (best < 0 || (m.better === 'high' ? v > (vals[best] as number) : v < (vals[best] as number))) best = i;
  }
  if (best < 0) return -1;
  const unique = vals.filter((v) => v === vals[best]).length === 1;
  return unique ? best : -1;
}

/** The rows a verdict may cite, in order of importance, with the short name used in the sentence. */
const VERDICT_KEYS: [string, string][] = [
  ['hdscr', 'historical DSCR'],
  ['irr', 'buyer IRR'],
  ['ploss', 'chance of losing money'],
  ['mult', 'purchase multiple'],
  ['cash', 'cash to close'],
  ['payback', 'payback'],
  ['chargeoff', 'industry charge-off rate'],
  ['mindscr', 'lowest DSCR'],
];

export function fmtMetric(v: number | null, f: Fmt, none = '–'): string {
  if (v === null || !Number.isFinite(v)) return none;
  const p = (x: number, d: number) => (x * 100).toFixed(d) + '%';
  if (f === 'usd') return '$' + Math.round(v).toLocaleString('en-US');
  if (f === 'pct') return p(v, 0);
  if (f === 'pct1') return p(v, 1);
  if (f === 'mult') return v.toFixed(2) + 'x';
  if (f === 'irr') return v <= -1 ? 'a total loss' : p(v, 1);
  if (f === 'year') return 'year ' + Math.round(v);
  return String(Math.round(v));
}

/**
 * A short plain-English verdict built only from the computed rows: the strongest deal is the highest risk-adjusted score
 * among the deals that pass every SBA test (or among all deals when none passes), with the rows it leads on as reasons.
 */
export function verdict(rows: CompareRow[]): { winnerId: string | null; lines: string[] } {
  if (rows.length < 2) return { winnerId: null, lines: [] };
  const passing = rows.filter((r) => r.sba.pass);
  const pool = passing.length ? passing : rows;
  const w = pool.slice().sort((a, b) => a.rank - b.rank)[0];
  const wi = rows.indexOf(w);
  const lines: string[] = [];
  const leads = VERDICT_KEYS.map(([k, name]) => ({ m: METRICS.find((x) => x.key === k)!, name }))
    .filter(({ m }) => bestIndex(rows, m) === wi)
    .slice(0, 4)
    .map(({ m, name }) => name + ' (' + fmtMetric(m.get(w), m.fmt) + ')');
  if (passing.length === 0) {
    lines.push('None of these ' + rows.length + ' deals passes every SBA test as structured. ' + w.name + ' scores best on the risk-adjusted numbers, but it still fails: ' + w.sba.failures[0]);
  } else {
    lines.push(
      w.name + ' is the strongest of these ' + rows.length + ' deals on the computed numbers' + (w.sba.applicable ? ': it passes every SBA test' : ' (conventional loan; SBA tests do not apply)') +
        (leads.length ? (w.sba.applicable ? ' and has the best ' : ': it has the best ') + joinList(leads) : '') + '.',
    );
  }
  const irrM = METRICS.find((m) => m.key === 'irr')!;
  const top = bestIndex(rows, irrM);
  if (top >= 0 && top !== wi) {
    const o = rows[top];
    const why = !o.sba.pass && w.sba.pass ? 'it fails the SBA tests' : (o.model.minDscr ?? 0) < (w.model.minDscr ?? 0) ? 'its lowest DSCR is thinner (' + fmtMetric(o.model.minDscr, 'mult') + ' against ' + fmtMetric(w.model.minDscr, 'mult') + ')' : 'it scores lower on risk (chance of loss ' + fmtMetric(o.risk.pLoss, 'pct') + ' against ' + fmtMetric(w.risk.pLoss, 'pct') + ')';
    lines.push(o.name + ' has the higher buyer IRR (' + fmtMetric(o.model.headlineIrr, 'irr') + ' against ' + fmtMetric(w.model.headlineIrr, 'irr') + '), but ' + why + '.');
  }
  for (const r of rows) if (r !== w && !r.sba.pass) lines.push(r.name + ' fails the SBA tests: ' + r.sba.failures[0]);
  return { winnerId: w.id, lines };
}

function joinList(a: string[]): string {
  return a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
}
