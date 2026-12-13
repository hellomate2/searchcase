import { runModel } from './model';
import { SBA } from './sba';
import type { DealInputs, ModelResult } from './types';

/**
 * Deal structure optimizer for SBA 7(a) acquisitions.
 *
 * It searches the financing mix (cash equity, seller-note size and standby length; the 7(a) loan is whatever is left of the
 * project cost) and keeps the structures that pass every hard constraint, each tested on the model's own numbers:
 *
 *  1. Equity injection (SOP 50 10 8.1, Appendix 15): at least 10% of total project cost for a change of ownership. A seller
 *     note counts toward it only on full standby for the whole 7(a) term (the 10-year maximum), and standby seller debt plus
 *     minority-investor money may supply at most half of the required injection, so at least half must be the buyer's cash.
 *  2. Loan cap (SOP 50 10 8.1, Standard 7(a)): the 7(a) loan cannot exceed $5,000,000.
 *  3. DSCR of at least 1.25x (Appendix 15, "DSC for Initial Acquisition"): the historical test and every projected year, using
 *     the model's lender basis, (EBITDA - seller consulting fees) / total debt service. A seller note not on full standby adds
 *     its payments to debt service.
 *  4. The seller-note limits the user sets: a maximum size as a share of price, and which standby lengths are acceptable.
 *  5. No earnout: SBA 7(a) does not allow seller earnouts (Appendix 15, A.8), so every structure is evaluated with the earnout
 *     removed. If the deal has one, the result says so.
 *
 * Nothing is invented: every figure comes from runModel on the structure being tested.
 */
export type Objective = 'irr' | 'cash';

export interface OptimizerSettings {
  objective: Objective;
  /** Largest seller note the user will accept, as a share of the purchase price (0-1). */
  maxSellerNotePct: number;
  /** Standby lengths (years with no payments) the user will accept. 10 = full standby for the 7(a) term. */
  allowedStandbyYears: number[];
}

export const DEFAULT_SETTINGS: OptimizerSettings = { objective: 'irr', maxSellerNotePct: 0.3, allowedStandbyYears: [0, 2, 10] };

export interface Structure {
  /** Cash equity as a share of project cost before any financed SBA fee. */
  equityPct: number;
  /** Seller note as a share of the purchase price. */
  sellerNotePct: number;
  standbyYears: number;
}

export type FailureCode = 'injection' | 'cash-share' | 'cap' | 'dscr' | 'note-size' | 'standby';

export interface Failure {
  code: FailureCode;
  message: string;
}

export interface Candidate {
  structure: Structure;
  loan: number;
  sellerNote: number;
  /** Cash the buyer puts in at closing. */
  cashIn: number;
  /** The model's headline IRR (buyer IRR; investor IRR in search-fund mode). Null when there is no meaningful IRR. */
  irr: number | null;
  moic: number | null;
  /** Lowest of the historical DSCR and every projected year. */
  worstDscr: number | null;
  historicalDscr: number | null;
  injectionCash: number;
  injectionCredit: number;
  injectionRequired: number;
  feasible: boolean;
  failures: Failure[];
}

export interface Infeasible {
  /** Plain-English reasons, most important first. */
  lines: string[];
  /** The candidate that came closest (fewest failures, then highest worst DSCR). */
  nearest: Candidate | null;
  /** If DSCR is what blocks, the highest price that would pass at the nearest structure's financing mix. */
  priceThatPasses: number | null;
  /** The best structure at that price. */
  priceStructure: Structure | null;
}

export interface OptimizerResult {
  applicable: boolean;
  /** Why the optimizer does not apply (conventional loan). */
  notApplicable?: string;
  settings: OptimizerSettings;
  candidates: Candidate[];
  /** Feasible structures, best first under the chosen objective. */
  ranked: Candidate[];
  /** The best feasible structure at each level of cash in (see efficientFrontier), sorted by cash in. */
  frontier: Candidate[];
  best: Candidate | null;
  /** The deal as currently structured, tested the same way. */
  current: Candidate | null;
  /** How many candidates fail each constraint (one candidate can fail several). */
  failureCounts: { code: FailureCode; count: number; example: string }[];
  infeasible: Infeasible | null;
  earnoutRemoved: number;
}

const usd = (n: number) => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US');
const x2 = (n: number | null) => (n === null ? 'n/a' : n.toFixed(2) + 'x');

/** The search grid: cash equity from 5% to 40% of project cost in 1-point steps, seller note from 0 up to the user's limit in 2.5-point steps, and each allowed standby length. */
/**
 * The DSCR failure in one clean sentence. When the historical test is the low point it is named once; when a projected
 * year is lower, that year leads and the historical figure follows for context.
 */
export function dscrMessage(worst: number | null, worstYear: number, historical: number | null): string {
  const need = 'below the ' + SBA.minDscrInitialAcquisition.toFixed(2) + 'x the lender needs every year.';
  if (!worstYear) return 'Historical DSCR is ' + x2(worst) + ', ' + need;
  return 'DSCR falls to ' + x2(worst) + ' in year ' + worstYear + (historical !== null ? ' (historical ' + x2(historical) + ')' : '') + ', ' + need;
}

export function defaultGrid(s: OptimizerSettings): Structure[] {
  const out: Structure[] = [];
  const standby = s.allowedStandbyYears.length ? s.allowedStandbyYears : [0];
  const steps = Math.round(Math.max(0, Math.min(1, s.maxSellerNotePct)) / 0.025);
  for (let e = 5; e <= 40; e++) {
    for (let k = 0; k <= steps; k++) {
      for (const y of standby) {
        // A zero note has no standby period, so list it once.
        if (k === 0 && y !== standby[0]) continue;
        out.push({ equityPct: e / 100, sellerNotePct: +(k * 0.025).toFixed(4), standbyYears: y });
      }
    }
  }
  return out;
}

export function applyStructure(inputs: DealInputs, st: Structure): DealInputs {
  return { ...inputs, equityPct: st.equityPct, sellerNotePct: st.sellerNotePct, sellerNoteStandbyYears: st.standbyYears, earnoutAmount: 0 };
}

/** Tests one structure against every constraint and returns the numbers and the reasons it fails. */
export function evaluate(inputs: DealInputs, st: Structure, s: OptimizerSettings): Candidate {
  const m: ModelResult = runModel(applyStructure(inputs, st));
  const sba = m.sba!;
  const failures: Failure[] = [];
  const fullStandby = st.standbyYears >= SBA.changeOfOwnershipMaxAmortYears;

  const have = sba.cashInjection + sba.standbyCredit;
  if (have < sba.requiredInjection - 0.5) {
    failures.push({
      code: 'injection',
      message:
        'Equity injection is short by ' + usd(sba.requiredInjection - have) + ': ' + usd(sba.cashInjection) + ' cash' +
        (sba.standbyCredit > 0 ? ' + ' + usd(sba.standbyCredit) + ' seller-note credit' : st.sellerNotePct > 0 && !fullStandby ? ' (the seller note earns no credit because it is not on full standby for ' + SBA.changeOfOwnershipMaxAmortYears + ' years)' : '') +
        ' against ' + usd(sba.requiredInjection) + ' required (10% of total project cost).',
    });
  } else if (sba.cashInjection < SBA.maxLimitedSourceShare * sba.requiredInjection - 0.5) {
    failures.push({
      code: 'cash-share',
      message: 'Cash is only ' + usd(sba.cashInjection) + '; at least half of the required injection (' + usd(SBA.maxLimitedSourceShare * sba.requiredInjection) + ') has to be the buyer\'s own cash. Standby seller debt can supply at most the other half.',
    });
  }
  // The model never lets the loan pass the cap: whatever does not fit is pushed into cash equity (su.equityGap). A structure that
  // relies on a bigger loan than the cap allows is not the structure it claims to be, so it fails.
  if (m.su.equityGap > 0.5) {
    failures.push({ code: 'cap', message: 'This mix needs a 7(a) loan of ' + usd(m.su.seniorLoan + m.su.equityGap) + ', over the ' + usd(SBA.maxLoan) + ' cap; ' + usd(m.su.equityGap) + ' of it would have to be extra cash.' });
  }
  let worst: number | null = m.historicalDscr;
  let worstYear = 0;
  for (const y of m.years) {
    if (y.dscr !== null && (worst === null || y.dscr < worst)) {
      worst = y.dscr;
      worstYear = y.year;
    }
  }
  if (worst !== null && worst < SBA.minDscrInitialAcquisition - 1e-9) {
    failures.push({
      code: 'dscr',
      message: dscrMessage(worst, worstYear, m.historicalDscr),
    });
  }
  if (st.sellerNotePct > s.maxSellerNotePct + 1e-9) {
    failures.push({ code: 'note-size', message: 'Seller note is ' + (st.sellerNotePct * 100).toFixed(1) + '% of price, above your ' + (s.maxSellerNotePct * 100).toFixed(1) + '% limit.' });
  }
  if (st.sellerNotePct > 0 && !s.allowedStandbyYears.includes(st.standbyYears)) {
    failures.push({ code: 'standby', message: 'A ' + st.standbyYears + '-year standby is not one of the standby lengths you allow.' });
  }

  return {
    structure: st,
    loan: m.su.seniorLoan,
    sellerNote: m.su.sellerNote,
    cashIn: m.su.totalEquity,
    irr: m.headlineIrr,
    moic: m.headlineMoic,
    worstDscr: worst,
    historicalDscr: m.historicalDscr,
    injectionCash: sba.cashInjection,
    injectionCredit: sba.standbyCredit,
    injectionRequired: sba.requiredInjection,
    feasible: failures.length === 0,
    failures,
  };
}

const irrKey = (c: Candidate) => (c.irr === null ? -Infinity : c.irr);

export function rank(list: Candidate[], objective: Objective): Candidate[] {
  const out = [...list];
  if (objective === 'irr') out.sort((a, b) => irrKey(b) - irrKey(a) || a.cashIn - b.cashIn);
  else out.sort((a, b) => a.cashIn - b.cashIn || irrKey(b) - irrKey(a));
  return out;
}

/**
 * The efficient frontier: for each level of cash in (each whole-point equity share), the feasible structure with the highest
 * IRR, sorted by cash in. It shows what each extra dollar of your own money costs in return. Equity share is the grid's
 * cash-in axis, so two structures at the same equity share compete and the better IRR is kept.
 */
export function efficientFrontier(feasible: Candidate[]): Candidate[] {
  const byEquity = new Map<number, Candidate>();
  for (const c of feasible) {
    const k = Math.round(c.structure.equityPct * 1000);
    const cur = byEquity.get(k);
    if (!cur || irrKey(c) > irrKey(cur) + 1e-12 || (Math.abs(irrKey(c) - irrKey(cur)) <= 1e-12 && c.cashIn < cur.cashIn)) byEquity.set(k, c);
  }
  return [...byEquity.values()].sort((x, y) => x.cashIn - y.cashIn);
}

/**
 * The highest price (below the current one) at which some structure passes every constraint, found by bisection on a coarse
 * grid (cash in 5-point steps, seller note in 10-point steps), then confirmed on the full grid. A lower bound: a finer
 * structure might squeeze a little more out. Null if even a $1,000 price fails.
 */
export function priceThatPasses(inputs: DealInputs, s: OptimizerSettings): { price: number; multiple: number | null; structure: Structure; irr: number | null } | null {
  const coarse = defaultGrid(s).filter((g) => Math.round(g.equityPct * 100) % 5 === 0 && Math.round(g.sellerNotePct * 1000) % 100 === 0);
  const at = (p: number) => ({ ...inputs, purchasePrice: p, askingPrice: Math.max(inputs.askingPrice, p) });
  const ok = (p: number) => coarse.some((g) => evaluate(at(p), g, s).feasible);
  if (!ok(1000)) return null;
  let lo = 1000;
  let hi = inputs.purchasePrice;
  for (let k = 0; k < 40 && hi - lo > 1000; k++) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) lo = mid;
    else hi = mid;
  }
  const price = Math.floor(lo / 1000) * 1000;
  const best = optimize(at(price), s).best;
  if (!best) return null;
  const e = runModel({ ...inputs, purchasePrice: price }).adjEbitda;
  return { price, multiple: e > 0 ? price / e : null, structure: best.structure, irr: best.irr };
}

export function optimize(inputs: DealInputs, settings: OptimizerSettings = DEFAULT_SETTINGS, grid?: Structure[]): OptimizerResult {
  const empty: OptimizerResult = { applicable: true, settings, candidates: [], ranked: [], frontier: [], best: null, current: null, failureCounts: [], infeasible: null, earnoutRemoved: 0 };
  if (inputs.seniorType !== 'sba') return { ...empty, applicable: false, notApplicable: 'The optimizer applies the SBA 7(a) rules, and this deal uses a conventional senior loan. Switch the senior loan to SBA 7(a) to use it.' };

  const candidates = (grid ?? defaultGrid(settings)).map((st) => evaluate(inputs, st, settings));
  const feasible = candidates.filter((c) => c.feasible);
  const ranked = rank(feasible, settings.objective);
  const current = evaluate(inputs, { equityPct: inputs.equityPct, sellerNotePct: inputs.sellerNotePct, standbyYears: inputs.sellerNoteStandbyYears }, settings);

  const counts = new Map<FailureCode, { count: number; example: string }>();
  for (const c of candidates) for (const f of c.failures) {
    const e = counts.get(f.code);
    if (e) e.count++;
    else counts.set(f.code, { count: 1, example: f.message });
  }
  const failureCounts = [...counts.entries()].map(([code, v]) => ({ code, ...v })).sort((a, b) => b.count - a.count);

  let infeasible: Infeasible | null = null;
  if (ranked.length === 0 && candidates.length > 0) {
    const nearest = [...candidates].sort((a, b) => a.failures.length - b.failures.length || (b.worstDscr ?? 99) - (a.worstDscr ?? 99))[0];
    const lines: string[] = ['No structure on the search grid meets every constraint (' + candidates.length.toLocaleString('en-US') + ' tested).'];
    for (const f of failureCounts.slice(0, 3)) lines.push(f.count.toLocaleString('en-US') + ' fail on: ' + f.example);
    let passPrice: number | null = null;
    let passStructure: Structure | null = null;
    const dscrBlocks = failureCounts.some((f) => f.code === 'dscr' && f.count === candidates.length);
    if (dscrBlocks) {
      const best = [...candidates].sort((a, b) => (b.worstDscr ?? 99) - (a.worstDscr ?? 99))[0];
      lines.push('The binding constraint is DSCR: the best any tested structure reaches is ' + x2(best.worstDscr) + ', short of ' + SBA.minDscrInitialAcquisition.toFixed(2) + 'x. Financing mix alone cannot fix it; the earnings do not carry this much debt at this price.');
      const solved = priceThatPasses(inputs, settings);
      passPrice = solved ? solved.price : null;
      passStructure = solved ? solved.structure : null;
      if (solved) lines.push('The highest price at which any tested structure passes every constraint is about ' + usd(solved.price) + (solved.multiple ? ' (' + solved.multiple.toFixed(2) + 'x EBITDA)' : '') + ', where the best structure returns ' + (solved.irr === null ? 'no IRR (the equity is lost at exit)' : (solved.irr * 100).toFixed(1) + '% IRR') + '. Passing the lender\'s tests is not the same as being a good deal. The button below sets that price with the best structure at it.');
    }
    infeasible = { lines, nearest, priceThatPasses: passPrice, priceStructure: passStructure };
  }

  return {
    applicable: true,
    settings,
    candidates,
    ranked,
    frontier: efficientFrontier(feasible),
    best: ranked[0] ?? null,
    current,
    failureCounts,
    infeasible,
    earnoutRemoved: inputs.earnoutAmount,
  };
}
