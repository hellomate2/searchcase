/**
 * Net working capital peg: trailing-average NWC from monthly/quarterly balance sheets, and the
 * closing true-up (closing NWC − peg). Pure functions.
 */

export interface NwcRow {
  label: string;
  ar: number;
  inventory: number;
  ap: number;
  accrued: number;
}
export interface NwcState {
  v: 1;
  periods: NwcRow[];
  /** Estimated balance sheet at closing. */
  closing: NwcRow;
}

export const MAX_NWC_PERIODS = 24;

/** Operating NWC = AR + inventory − AP − accrued liabilities (cash and debt excluded: cash-free, debt-free deal). */
export function nwcOf(r: NwcRow): number {
  return r.ar + r.inventory - r.ap - r.accrued;
}

export function nwcPeg(s: NwcState): number {
  if (!s.periods.length) return 0;
  return s.periods.reduce((a, r) => a + nwcOf(r), 0) / s.periods.length;
}

export interface NwcSummary {
  peg: number;
  closingNwc: number;
  /** Positive: buyer pays the seller more at close; negative: purchase price reduced. */
  trueUp: number;
  min: number;
  max: number;
  /** Peg / annual revenue (feeds the model’s NWC % of revenue). */
  pctOfRevenue: number | null;
}

export function nwcSummary(s: NwcState, annualRevenue = 0): NwcSummary {
  const vals = s.periods.map(nwcOf);
  const peg = nwcPeg(s);
  const closingNwc = nwcOf(s.closing);
  return {
    peg,
    closingNwc,
    trueUp: closingNwc - peg,
    min: vals.length ? Math.min(...vals) : 0,
    max: vals.length ? Math.max(...vals) : 0,
    pctOfRevenue: annualRevenue > 0 ? peg / annualRevenue : null,
  };
}

/** Illustrative trailing-12-month balance sheets with seasonality, scaled to revenue. */
export function exampleNwc(annualRevenue: number): NwcState {
  const m = ['Oct-25', 'Nov-25', 'Dec-25', 'Jan-26', 'Feb-26', 'Mar-26', 'Apr-26', 'May-26', 'Jun-26', 'Jul-26', 'Aug-26', 'Sep-26'];
  const season = [0.95, 0.85, 0.8, 0.78, 0.82, 0.9, 1.0, 1.12, 1.25, 1.3, 1.2, 1.05];
  const rev = Math.max(100_000, annualRevenue);
  const r = (x: number) => Math.round(x / 100) * 100;
  const periods = m.map((label, k) => ({
    label,
    ar: r((rev / 12) * 1.1 * season[k]),
    inventory: r(rev * 0.045 * (0.9 + 0.2 * season[k])),
    ap: r((rev / 12) * 0.45 * season[k]),
    accrued: r(rev * 0.012),
  }));
  const last = periods[periods.length - 1];
  return { v: 1, periods, closing: { label: 'Est. closing', ar: r(last.ar * 0.92), inventory: last.inventory, ap: r(last.ap * 1.05), accrued: last.accrued } };
}

export function blankNwc(): NwcState {
  return { v: 1, periods: Array.from({ length: 4 }, (_, k) => ({ label: 'Q' + (k + 1), ar: 0, inventory: 0, ap: 0, accrued: 0 })), closing: { label: 'Est. closing', ar: 0, inventory: 0, ap: 0, accrued: 0 } };
}

const finite = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(-1e11, Math.min(1e11, x)) : 0);
function row(o: unknown, fallback: string): NwcRow {
  const r = (o ?? {}) as Record<string, unknown>;
  return { label: typeof r.label === 'string' ? r.label.slice(0, 24) : fallback, ar: finite(r.ar), inventory: finite(r.inventory), ap: finite(r.ap), accrued: finite(r.accrued) };
}

export function sanitizeNwc(raw: unknown): NwcState | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.periods)) return null;
  const periods = r.periods.slice(0, MAX_NWC_PERIODS).map((p, k) => row(p, 'P' + (k + 1)));
  if (!periods.length) return null;
  return { v: 1, periods, closing: row(r.closing, 'Est. closing') };
}
