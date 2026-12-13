import { runModel } from './model';
import { SBA } from './sba';
import { SCENARIOS } from './scenarios';
import type { DealInputs, ModelResult } from './types';

/** Lender DSCR minimum used for risk tests: SOP 50 10 8.1 initial-acquisition minimum for SBA, a common 1.25x covenant otherwise. */
export function dscrThreshold(i: Pick<DealInputs, 'seniorType'>): number {
  return i.seniorType === 'sba' ? SBA.minDscrInitialAcquisition : 1.25;
}

export interface McSettings {
  runs: number;
  seed: number;
  /** Standard deviation of annual revenue growth (decimal, 0.04 = 4 pts). */
  growthSd: number;
  /** Standard deviation of the yearly EBITDA margin change (decimal points per year). */
  marginSd: number;
  /** Standard deviation of the exit multiple (turns of EBITDA). */
  exitSd: number;
  /** Standard deviation of a parallel shift in the senior interest rate (decimal). */
  rateSd: number;
  /** Correlation between the growth and margin draws (-0.9 to 0.9). */
  growthMarginCorr: number;
}

export const DEFAULT_MC: McSettings = {
  runs: 2000,
  seed: 20270101,
  growthSd: 0.04,
  marginSd: 0.0075,
  exitSd: 0.75,
  rateSd: 0.01,
  growthMarginCorr: 0.5,
};

export const MC_LIMITS = { minRuns: 100, maxRuns: 20000 };

/** mulberry32: small, fast, deterministic 32-bit PRNG. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard normal pairs via Box-Muller. */
export function normals(next: () => number): () => number {
  let spare: number | null = null;
  return () => {
    if (spare !== null) {
      const s = spare;
      spare = null;
      return s;
    }
    let u = 0;
    while (u <= 1e-12) u = next();
    const v = next();
    const r = Math.sqrt(-2 * Math.log(u));
    spare = r * Math.sin(2 * Math.PI * v);
    return r * Math.cos(2 * Math.PI * v);
  };
}

export interface McDraw {
  growth: number;
  marginChange: number;
  exitMultiple: number;
  rateShift: number;
}

export interface McPath extends McDraw {
  irr: number | null;
  moic: number | null;
  equityValue: number;
  minDscr: number | null;
  minCash: number;
  breach: boolean;
  /** Hold year in which the industry default overlay failed this run (0 = no default). */
  failYear: number;
  /** DSCR for each hold year (null when there is no debt service). */
  dscr: (number | null)[];
  ebitda: number[];
}

export interface Pctl {
  p10: number;
  p50: number;
  p90: number;
  mean: number;
}

export interface McSummary {
  runs: number;
  seed: number;
  threshold: number;
  holdYears: number;
  /** Share of runs where DSCR falls below the lender threshold in any hold year. */
  pBreach: number;
  /** Share of runs that return less than the money invested (MOIC < 1). */
  pLoss: number;
  /** Share of runs where equity is wiped out (equity value at exit <= 0). */
  pWipeout: number;
  /** Share of runs where cumulative free cash flow dips below zero (a cash call). */
  pCashShort: number;
  /** Share of runs reaching a 25%+ IRR (a common search fund investor target). */
  pTarget: number;
  irr: Pctl;
  moic: Pctl;
  equityValue: Pctl;
  minDscr: Pctl | null;
  /** Per-year P10/P50/P90 of DSCR and EBITDA. */
  byYear: { year: number; dscr: Pctl | null; ebitda: Pctl }[];
  /** IRR histogram. 'loss' collects runs with no IRR (total loss) or IRR <= -100%. */
  histogram: { from: number; to: number; count: number; label: string }[];
  /** Spearman rank correlation of each driver with IRR. */
  drivers: { key: keyof McDraw; label: string; corr: number }[];
  baseIrr: number | null;
  /** Industry charge-off rate used for the default overlay (0 = off). */
  defaultRate: number;
  /** Probability of a default within the hold period implied by defaultRate. */
  defaultProb: number;
  /** Share of runs where the overlay forced a default. */
  pDefault: number;
}

/** Applies one draw to a deal. The draw is absolute (already includes the scenario overlay), so scenario is reset to base. */
export function applyDraw(i: DealInputs, d: McDraw): DealInputs {
  const out: DealInputs = { ...i, scenario: 'base', revenueGrowth: d.growth, marginChange: d.marginChange, exitMultiple: d.exitMultiple };
  if (i.seniorType === 'sba') out.primeRate = Math.max(0, i.primeRate + d.rateShift);
  else out.conventionalRate = Math.max(0, i.conventionalRate + d.rateShift);
  return out;
}

export function clampSettings(s: Partial<McSettings>): McSettings {
  const f = (v: unknown, d: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
  return {
    runs: Math.round(f(s.runs, DEFAULT_MC.runs, MC_LIMITS.minRuns, MC_LIMITS.maxRuns)),
    seed: Math.round(f(s.seed, DEFAULT_MC.seed, 0, 4294967295)),
    growthSd: f(s.growthSd, DEFAULT_MC.growthSd, 0, 0.5),
    marginSd: f(s.marginSd, DEFAULT_MC.marginSd, 0, 0.1),
    exitSd: f(s.exitSd, DEFAULT_MC.exitSd, 0, 5),
    rateSd: f(s.rateSd, DEFAULT_MC.rateSd, 0, 0.1),
    growthMarginCorr: f(s.growthMarginCorr, DEFAULT_MC.growthMarginCorr, -0.9, 0.9),
  };
}

/**
 * Converts a seasoned-cohort SBA charge-off rate (roughly a lifetime rate over a ~10-year
 * acquisition loan) into the probability of a default within the hold period, pro-rated
 * geometrically: 1 - (1 - rate)^(min(hold, 10) / 10).
 */
export function defaultProbForHold(rate: number, holdYears: number): number {
  const r = Math.min(0.95, Math.max(0, Number.isFinite(rate) ? rate : 0));
  const h = Math.min(10, Math.max(0, holdYears || 0));
  return r <= 0 || h <= 0 ? 0 : 1 - Math.pow(1 - r, h / 10);
}

/**
 * Default overlay: for each run, the hold year in which the business defaults (0 = none).
 * Uses its own PRNG stream so turning the overlay on or off never changes the other draws.
 */
export function drawDefaults(inputs: DealInputs, settings: McSettings): number[] {
  const s = clampSettings(settings);
  const hold = Math.max(1, Math.round(inputs.holdYears || 1));
  const p = defaultProbForHold(inputs.histChargeOffRate || 0, hold);
  const out = new Array<number>(s.runs).fill(0);
  if (p <= 0) return out;
  const u = rng((s.seed ^ 0x5bd1e995) >>> 0);
  for (let n = 0; n < s.runs; n++) {
    const hit = u() < p;
    const when = u();
    if (hit) out[n] = 1 + Math.min(hold - 1, Math.floor(when * hold));
  }
  return out;
}

/** Generates every draw up front so results do not depend on how the work is chunked. */
export function drawAll(inputs: DealInputs, settings: McSettings): McDraw[] {
  const s = clampSettings(settings);
  const sc = SCENARIOS[inputs.scenario] ?? SCENARIOS.base;
  const g0 = (inputs.revenueGrowth || 0) + sc.growth;
  const m0 = (inputs.marginChange || 0) + sc.margin;
  const x0 = Math.max(0, (inputs.exitMultiple || 0) + sc.exit);
  const z = normals(rng(s.seed));
  const rho = s.growthMarginCorr;
  const k = Math.sqrt(1 - rho * rho);
  const out: McDraw[] = [];
  for (let n = 0; n < s.runs; n++) {
    const z1 = z();
    const z2 = z();
    const z3 = z();
    const z4 = z();
    out.push({
      growth: Math.max(-0.5, g0 + s.growthSd * z1),
      marginChange: m0 + s.marginSd * (rho * z1 + k * z2),
      // Truncated at 3 sd and never below 1.0x: small businesses rarely trade for less.
      exitMultiple: Math.max(1, Math.min(x0 + 3 * s.exitSd, Math.max(x0 - 3 * s.exitSd, x0 + s.exitSd * z3))),
      rateShift: Math.max(-0.05, Math.min(0.08, s.rateSd * z4)),
    });
  }
  return out;
}

export function runPath(inputs: DealInputs, d: McDraw, threshold: number, failYear = 0): McPath {
  const m: ModelResult = runModel(applyDraw(inputs, d));
  const dscr = m.years.map((y) => y.dscr);
  if (failYear > 0) {
    // A charged-off SBA loan means the lender lost money, so the equity behind it is treated as gone:
    // cash flow stops from the default year, coverage fails, and the equity returns nothing.
    const ebitda = m.years.map((y, t) => (t + 1 >= failYear ? 0 : y.ebitda));
    return {
      ...d,
      irr: null,
      moic: 0,
      equityValue: 0,
      minDscr: 0,
      minCash: Math.min(m.minCash, -1),
      breach: true,
      failYear,
      dscr: dscr.map((v, t) => (t + 1 >= failYear ? 0 : v)),
      ebitda,
    };
  }
  return {
    failYear: 0,
    ...d,
    irr: m.headlineIrr,
    moic: m.headlineMoic,
    equityValue: m.returns.equityValue,
    minDscr: m.minDscr,
    minCash: m.minCash,
    breach: dscr.some((v) => v !== null && v < threshold),
    dscr,
    ebitda: m.years.map((y) => y.ebitda),
  };
}

/** Linear-interpolated quantile of a sorted array. */
export function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

function pctl(values: number[]): Pctl {
  const s = values.slice().sort((a, b) => a - b);
  return { p10: quantile(s, 0.1), p50: quantile(s, 0.5), p90: quantile(s, 0.9), mean: s.reduce((a, b) => a + b, 0) / (s.length || 1) };
}

function ranks(v: number[]): number[] {
  const idx = v.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
  const r = new Array<number>(v.length);
  for (let i = 0; i < idx.length; ) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    const avg = (i + j) / 2;
    for (let k = i; k <= j; k++) r[idx[k][1]] = avg;
    i = j + 1;
  }
  return r;
}

export function spearman(a: number[], b: number[]): number {
  const ra = ranks(a);
  const rb = ranks(b);
  const n = a.length;
  const ma = ra.reduce((s, x) => s + x, 0) / n;
  const mb = rb.reduce((s, x) => s + x, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (ra[i] - ma) * (rb[i] - mb);
    da += (ra[i] - ma) ** 2;
    db += (rb[i] - mb) ** 2;
  }
  return da > 0 && db > 0 ? num / Math.sqrt(da * db) : 0;
}

/** IRR used for ranking and percentiles: a run with no IRR (nothing comes back) counts as -100%. */
export const irrOrLoss = (p: Pick<McPath, 'irr' | 'moic'>) => (p.irr === null || !Number.isFinite(p.irr) ? -1 : Math.max(-1, p.irr));

export function summarize(inputs: DealInputs, settings: McSettings, paths: McPath[]): McSummary {
  const s = clampSettings(settings);
  const n = paths.length || 1;
  const threshold = dscrThreshold(inputs);
  const irrs = paths.map(irrOrLoss);
  const holdYears = paths[0]?.dscr.length ?? 0;
  const share = (f: (p: McPath) => boolean) => paths.filter(f).length / n;
  const dscrMins = paths.map((p) => p.minDscr).filter((v): v is number => v !== null && Number.isFinite(v));
  const byYear = Array.from({ length: holdYears }, (_, t) => {
    const ds = paths.map((p) => p.dscr[t]).filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v));
    return { year: t + 1, dscr: ds.length ? pctl(ds) : null, ebitda: pctl(paths.map((p) => p.ebitda[t])) };
  });
  const histogram: McSummary['histogram'] = [{ from: -Infinity, to: -1, count: 0, label: 'Total loss' }];
  for (let lo = -1; lo < 1; lo += 0.1) {
    const a = Math.round(lo * 10) / 10;
    const b = Math.round((lo + 0.1) * 10) / 10;
    histogram.push({ from: a, to: b, count: 0, label: Math.round(a * 100) + '%' });
  }
  histogram.push({ from: 1, to: Infinity, count: 0, label: '100%+' });
  for (const v of irrs) {
    if (v <= -1) histogram[0].count++;
    else if (v >= 1) histogram[histogram.length - 1].count++;
    else histogram[1 + Math.min(19, Math.floor((v + 1) * 10 + 1e-9))].count++;
  }
  const labels: Record<keyof McDraw, string> = { growth: 'Revenue growth', marginChange: 'Margin change', exitMultiple: 'Exit multiple', rateShift: 'Interest rate' };
  const drivers = (Object.keys(labels) as (keyof McDraw)[])
    .map((key) => ({ key, label: labels[key], corr: spearman(paths.map((p) => p[key]), irrs) }))
    .sort((a, b) => Math.abs(b.corr) - Math.abs(a.corr));
  return {
    runs: paths.length,
    seed: s.seed,
    threshold,
    holdYears,
    pBreach: share((p) => p.breach),
    pLoss: share((p) => p.moic === null || p.moic < 1),
    pWipeout: share((p) => p.equityValue <= 0),
    pCashShort: share((p) => p.minCash < 0),
    pTarget: share((p) => irrOrLoss(p) >= 0.25),
    irr: pctl(irrs),
    moic: pctl(paths.map((p) => p.moic ?? 0)),
    equityValue: pctl(paths.map((p) => p.equityValue)),
    minDscr: dscrMins.length ? pctl(dscrMins) : null,
    byYear,
    histogram,
    drivers,
    baseIrr: runModel(inputs).headlineIrr,
    defaultRate: Math.max(0, inputs.histChargeOffRate || 0),
    defaultProb: defaultProbForHold(inputs.histChargeOffRate || 0, Math.max(1, Math.round(inputs.holdYears || 1))),
    pDefault: share((p) => p.failYear > 0),
  };
}

/** Runs the whole simulation synchronously. onProgress fires every chunk (used by the worker). */
export function simulate(inputs: DealInputs, settings: McSettings, onProgress?: (done: number, total: number) => void): McSummary {
  const s = clampSettings(settings);
  const draws = drawAll(inputs, s);
  const fails = drawDefaults(inputs, s);
  const th = dscrThreshold(inputs);
  const paths: McPath[] = [];
  for (let k = 0; k < draws.length; k++) {
    paths.push(runPath(inputs, draws[k], th, fails[k]));
    if (onProgress && (k + 1) % 250 === 0) onProgress(k + 1, draws.length);
  }
  return summarize(inputs, s, paths);
}
