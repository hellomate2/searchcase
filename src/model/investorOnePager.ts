import { redFlags } from './flags';
import { SBA_7A_NATIONAL_CHARGE_OFF } from './industry';
import { SBA } from './sba';
import type { Candidate, Objective } from './optimizer';
import type { ModelResult } from './types';

/**
 * "Deal summary for investors": the one page a searcher sends to search-fund investors. The thesis is the searcher's own
 * words; SearchCase never writes it. Everything else (sources & uses, returns, DSCR, risks) comes from the model.
 */
export interface Thesis {
  preparedBy: string;
  thesis: string;
  whyNow: string;
  plan: string;
  operator: string;
  ask: string;
}

export const THESIS_FIELDS: { key: keyof Thesis; label: string; placeholder: string; long: boolean }[] = [
  { key: 'preparedBy', label: 'Prepared by', placeholder: 'Your name and search fund', long: false },
  { key: 'thesis', label: 'Investment thesis', placeholder: 'Why this business is worth owning, in two or three sentences.', long: true },
  { key: 'whyNow', label: 'Why it is for sale, and why now', placeholder: 'What you know about the seller\'s reasons and timing.', long: true },
  { key: 'plan', label: 'Value-creation plan', placeholder: 'What you will change in the first year and after.', long: true },
  { key: 'operator', label: 'Who runs it after close', placeholder: 'Your background, and any key staff who stay.', long: true },
  { key: 'ask', label: 'The ask', placeholder: 'What you need from investors, and by when.', long: true },
];

/** What prints for an empty thesis field: an honest blank, never a made-up claim. */
export const BLANK = 'To be written by the searcher.';

export const emptyThesis = (): Thesis => ({ preparedBy: '', thesis: '', whyNow: '', plan: '', operator: '', ask: '' });

export function sanitizeThesis(raw: unknown): Thesis {
  const t = emptyThesis();
  if (raw && typeof raw === 'object') for (const f of THESIS_FIELDS) {
    const v = (raw as Record<string, unknown>)[f.key];
    if (typeof v === 'string') t[f.key] = v.slice(0, 1200);
  }
  return t;
}

export interface OnePagerRisk {
  id: 'dscr' | 'chargeoff' | 'concentration' | string;
  level: 'high' | 'watch' | 'ok';
  title: string;
  detail: string;
}

const x2 = (n: number | null) => (n === null ? 'n/a' : n.toFixed(2) + 'x');
const p0 = (n: number) => (n * 100).toFixed(0) + '%';
const p1 = (n: number) => (n * 100).toFixed(1) + '%';

/** Key risks derived from the model: debt coverage, the industry's SBA charge-off rate, customer concentration, then up to two other high-severity flags. */
export function investorRisks(m: ModelResult): OnePagerRisk[] {
  const i = m.inputs;
  const out: OnePagerRisk[] = [];
  const min = Math.min(...[m.historicalDscr, m.minDscr].filter((x): x is number => x !== null));
  if (Number.isFinite(min)) {
    const need = SBA.minDscrInitialAcquisition;
    const cushion = 1 - need / min;
    out.push(
      min < need
        ? { id: 'dscr', level: 'high', title: 'Debt coverage below the lender\'s ' + need.toFixed(2) + 'x', detail: 'Lowest DSCR is ' + x2(min) + ' (historical ' + x2(m.historicalDscr) + ', year 1 ' + x2(m.year1Dscr) + '). The loan would not be approved as structured.' }
        : { id: 'dscr', level: min < 1.5 ? 'watch' : 'ok', title: (min < 1.5 ? 'Thin debt coverage: ' : 'Debt coverage: ') + 'lowest DSCR ' + x2(min), detail: 'EBITDA could fall ' + p0(cushion) + ' before coverage drops to ' + need.toFixed(2) + 'x (historical ' + x2(m.historicalDscr) + ', year 1 ' + x2(m.year1Dscr) + ').' },
    );
  }
  if (i.histChargeOffRate > 0) {
    const above = i.histChargeOffRate >= SBA_7A_NATIONAL_CHARGE_OFF;
    out.push({
      id: 'chargeoff',
      level: above ? 'watch' : 'ok',
      title: 'Industry SBA charge-off rate ' + p1(i.histChargeOffRate) + (above ? ', at or above the 7(a) average' : ', below the 7(a) average'),
      detail: 'Share of resolved SBA 7(a) loans in this industry (' + (i.naicsCode ? 'NAICS ' + i.naicsCode + ', ' : '') + 'FY2010-16 approvals) that were charged off; all 7(a) loans: ' + p1(SBA_7A_NATIONAL_CHARGE_OFF) + '. SBA FOIA data as of Sep 30, 2026.',
    });
  } else {
    out.push({ id: 'chargeoff', level: 'watch', title: 'Industry charge-off rate not set', detail: 'Pick the industry on the Industry data tab to bring in the SBA history for this kind of business.' });
  }
  if (i.topCustomerPct > 0) {
    const t = i.topCustomerPct;
    out.push({
      id: 'concentration',
      level: t >= 0.3 ? 'high' : t >= 0.2 ? 'watch' : 'ok',
      title: 'Top customer ' + p0(t) + ' of revenue',
      detail: t >= 0.2 ? 'Losing that one relationship would take a large share of EBITDA with it.' : 'No single customer above 20% of revenue, as entered.',
    });
  }
  const skip = new Set(['concentration', 'industry-chargeoff', 'dscr-min', 'dscr-proforma']);
  for (const f of redFlags(m).filter((f) => f.severity === 'high' && !skip.has(f.id) && !/DSCR|coverage/i.test(f.title)).slice(0, 2))
    out.push({ id: f.id, level: 'high', title: f.title, detail: f.detail.split('. ')[0].replace(/\.$/, '') + '.' });
  return out;
}

export interface OptimizerPick {
  /** encodeDeal(inputs) of the deal the optimizer ran on: the pick only shows while the deal is unchanged. */
  code: string;
  objective: Objective;
  best: Candidate | null;
}

/** One line describing a structure, e.g. "6% cash, 30% seller note on full standby". */
export function structureText(c: Candidate): string {
  const s = c.structure;
  const note = s.sellerNotePct > 0 ? (s.sellerNotePct * 100).toFixed(1).replace(/\.0$/, '') + '% seller note' + (s.standbyYears >= 10 ? ' on full standby' : s.standbyYears > 0 ? ' on a ' + s.standbyYears + '-year standby' : ', paid from year 1') : 'no seller note';
  return (s.equityPct * 100).toFixed(0) + '% cash, ' + note;
}
