/**
 * Financials / quality-of-earnings workbench: parse a multi-year P&L, map line items to
 * standard categories, compute trends, propose normalizing adjustments and flag anomalies.
 * Pure functions; no DOM.
 */

export type FinCategory =
  | 'revenue'
  | 'cogs'
  | 'payroll'
  | 'rent'
  | 'owner_comp'
  | 'opex'
  | 'da'
  | 'interest'
  | 'tax'
  | 'other_income'
  | 'other_expense'
  | 'ignore';

export const FIN_CATEGORIES: { id: FinCategory; label: string; group: 'revenue' | 'cogs' | 'opex' | 'below' | 'ignore' }[] = [
  { id: 'revenue', label: 'Revenue', group: 'revenue' },
  { id: 'cogs', label: 'Cost of goods sold', group: 'cogs' },
  { id: 'payroll', label: 'Payroll & benefits (staff)', group: 'opex' },
  { id: 'owner_comp', label: 'Owner / officer compensation', group: 'opex' },
  { id: 'rent', label: 'Rent & occupancy', group: 'opex' },
  { id: 'opex', label: 'Other operating expense', group: 'opex' },
  { id: 'da', label: 'Depreciation & amortization', group: 'below' },
  { id: 'interest', label: 'Interest expense', group: 'below' },
  { id: 'tax', label: 'Income taxes', group: 'below' },
  { id: 'other_income', label: 'Non-operating income', group: 'below' },
  { id: 'other_expense', label: 'Non-operating expense', group: 'below' },
  { id: 'ignore', label: 'Ignore (subtotal / memo line)', group: 'ignore' },
];

export type AdjCategory = 'owner_comp' | 'one_time' | 'related_rent' | 'discretionary' | 'other';
export const ADJ_CATEGORIES: { id: AdjCategory; label: string }[] = [
  { id: 'owner_comp', label: 'Owner compensation' },
  { id: 'one_time', label: 'One-time / non-recurring' },
  { id: 'related_rent', label: 'Related-party rent to market' },
  { id: 'discretionary', label: 'Owner discretionary' },
  { id: 'other', label: 'Other' },
];

export interface FinPeriod {
  label: string;
  kind: 'fy' | 'ttm';
}
export interface FinLine {
  id: string;
  label: string;
  category: FinCategory;
  /** Amounts as reported, one per period. Expenses may be positive or negative; we use the absolute value. */
  values: number[];
}
export interface FinAdjustment {
  id: string;
  category: AdjCategory;
  label: string;
  /** Add-back to EBITDA per period (positive raises earnings, negative lowers them). */
  values: number[];
  note: string;
  status: 'proposed' | 'accepted' | 'rejected';
  source: 'auto' | 'user';
}
export type FinBasis = 'ttm' | 'latest' | 'weighted';
export interface Financials {
  v: 1;
  periods: FinPeriod[];
  lines: FinLine[];
  adjustments: FinAdjustment[];
  /** Market salary + payroll taxes for a hired GM replacing the owner. */
  marketOwnerComp: number;
  /** Market rent for the premises (0 = not assessed). */
  marketRent: number;
  basis: FinBasis;
}

export const MAX_PERIODS = 4;
export const WEIGHTS = [1, 2, 3];
/** Same caps the share-link sanitizer uses, so an imported P&L survives a share link unchanged. */
export const MAX_LINES = 200;
export const MAX_AMOUNT = 1e11;

// ---------------------------------------------------------------- parsing

/** Parse "$1,234", "(1,234)", "-1234.5", "1.2k", "—" and blanks. Returns null for non-numbers. */
export function parseAmount(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (raw == null) return null;
  let s = String(raw).trim();
  if (!s) return null;
  if (/^[-–—]+$/.test(s)) return 0;
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/[$€£\s,]/g, '').replace(/^[–—−]/, '-');
  if (s.startsWith('-')) {
    neg = !neg;
    s = s.slice(1);
  }
  if (s.endsWith('-')) {
    neg = !neg;
    s = s.slice(0, -1);
  }
  let mult = 1;
  // Plain, thousands-suffixed and scientific notation (Excel writes 1.2E+06 in some CSV exports).
  const m = /^([0-9]*\.?[0-9]+(?:[eE][+-]?[0-9]{1,3})?)([kKmM])?$/.exec(s);
  if (!m) return null;
  if (m[2]) mult = /k/i.test(m[2]) ? 1e3 : 1e6;
  const v = Number(m[1]) * mult;
  // Anything above $100B is a typo or junk, and would overflow the sums; treat it as not a number.
  return Number.isFinite(v) && v <= MAX_AMOUNT ? (neg ? -v : v) : null;
}

function splitLine(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let k = 0; k < line.length; k++) {
    const ch = line[k];
    if (q) {
      if (ch === '"') {
        if (line[k + 1] === '"') {
          cur += '"';
          k++;
        } else q = false;
      } else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

/** Split pasted text or a CSV file into rows. Tabs win (spreadsheet paste), then commas, then semicolons. */
export function parseDelimited(text: string): string[][] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim() !== '');
  if (!lines.length) return [];
  const head = lines.slice(0, 5).join('\n');
  const delim = head.includes('\t') ? '\t' : head.includes(',') ? ',' : head.includes(';') ? ';' : ',';
  return lines.map((l) => splitLine(l, delim));
}

const TTM_RE = /\b(ttm|ltm|t-?12|trailing)\b/i;
const TOTAL_RE = /^(total\b|gross (profit|margin)|net (income|profit|loss|operating income)|ebitda|operating (income|profit)|income before|profit before|net ordinary income|ebit\b|sde\b)/i;

/** Smart default category for a P&L line label. */
export function guessCategory(label: string): FinCategory {
  const l = label.trim().toLowerCase();
  if (!l || TOTAL_RE.test(l)) return 'ignore';
  if (/\bpayroll tax/.test(l)) return 'payroll';
  if (/(owner|officer|shareholder|member|partner)(?:'?s'?)?\s*(comp|salar|wage|draw|guaranteed)/.test(l) || /officers?'? comp/.test(l)) return 'owner_comp';
  if (/interest income|other income|gain on|ppp|forgiv|employee retention|\berc\b|insurance proceeds|dividend income/.test(l)) return 'other_income';
  if (/interest/.test(l)) return 'interest';
  if (/depreciation|amortization|\bd&a\b/.test(l)) return 'da';
  if (/income tax|federal tax|state tax|franchise tax|tax provision/.test(l)) return 'tax';
  if (/loss on|non-?operating|other (income and|non)/.test(l)) return 'other_expense';
  if (/cost of (goods|sales|revenue|services)|\bcogs\b|materials|subcontract|direct labor|job cost|merchant fees|freight in|parts/.test(l)) return 'cogs';
  if (/\brent\b|lease|occupancy/.test(l)) return 'rent';
  if (/wage|salar|payroll|employee|benefit|401|bonus|health insurance|workers'? comp/.test(l)) return 'payroll';
  if (/revenue|sales|fees? (income|revenue)|service income|contract income|^income$|gross receipts/.test(l)) return 'revenue';
  return 'opex';
}

function periodSortKey(label: string): number {
  const y = /(19|20)\d{2}/.exec(label);
  return y ? Number(y[0]) : 0;
}

/** Build financials from a parsed table (first row = header with period labels; first column = line labels). */
export function tableToFinancials(rows: (string | number | null)[][], prev?: Financials | null): Financials {
  if (rows.length < 2) throw new Error('Need a header row with period labels and at least one line item.');
  const header = rows[0].map((c) => (c == null ? '' : String(c).trim()));
  const cols: { idx: number; label: string; kind: 'fy' | 'ttm' }[] = [];
  for (let k = 1; k < header.length; k++) {
    if (!header[k]) continue;
    const anyNum = rows.slice(1).some((r) => parseAmount(r[k]) !== null);
    if (!anyNum) continue;
    cols.push({ idx: k, label: header[k], kind: TTM_RE.test(header[k]) ? 'ttm' : 'fy' });
  }
  if (!cols.length) throw new Error('No numeric period columns found. Put period labels (e.g. FY2023, FY2024, FY2025, TTM) in the first row.');
  let fys = cols.filter((c) => c.kind === 'fy');
  const ttm = cols.filter((c) => c.kind === 'ttm').slice(-1);
  if (fys.every((c) => periodSortKey(c.label) > 0)) fys = [...fys].sort((a, b) => periodSortKey(a.label) - periodSortKey(b.label));
  fys = fys.slice(-3);
  const use = [...fys, ...ttm];
  const lines: FinLine[] = [];
  const seen = new Map<string, number>();
  for (const r of rows.slice(1)) {
    const label = r[0] == null ? '' : String(r[0]).trim();
    if (!label) continue;
    const vals = use.map((c) => parseAmount(r[c.idx]));
    if (vals.every((v) => v === null)) continue;
    const base = 'l-' + label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    lines.push({ id: n ? base + '-' + n : base, label: label.slice(0, 80), category: guessCategory(label), values: vals.map((v) => v ?? 0) });
  }
  if (!lines.length) throw new Error('No line items with numbers found.');
  if (lines.length > MAX_LINES) throw new Error('This P&L has ' + lines.length + ' line items; SearchCase supports up to ' + MAX_LINES + '. Roll minor lines into "Other operating expenses" and try again.');
  // Lines right after a revenue line that look like generic operating items are usually more revenue
  // ("Maintenance agreements", "Installation"), until the first cost line appears.
  let inRevenue = false;
  for (const l of lines) {
    if (l.category === 'revenue') inRevenue = true;
    else if (inRevenue && l.category === 'opex' && !/expense|cost|fee|supplies|insurance|utilities|repairs|marketing|advertising|software|office|travel|fuel|vehicle/i.test(l.label)) l.category = 'revenue';
    else if (l.category !== 'ignore') inRevenue = false;
  }
  const fin: Financials = {
    v: 1,
    periods: use.map((c) => ({ label: c.label.slice(0, 24), kind: c.kind })),
    lines,
    adjustments: [],
    marketOwnerComp: prev?.marketOwnerComp ?? 0,
    marketRent: prev?.marketRent ?? 0,
    basis: ttm.length ? 'ttm' : 'latest',
  };
  return withProposals(fin);
}

// ---------------------------------------------------------------- analysis

export interface PeriodCalc {
  label: string;
  kind: 'fy' | 'ttm';
  revenue: number;
  cogs: number;
  grossProfit: number;
  grossMargin: number | null;
  payroll: number;
  ownerComp: number;
  rent: number;
  otherOpex: number;
  opex: number;
  /** Reported EBITDA (before owner add-backs): revenue − COGS − all operating expense incl. owner pay. */
  reportedEbitda: number;
  ebitdaMargin: number | null;
  da: number;
  interest: number;
  tax: number;
  otherIncome: number;
  otherExpense: number;
  netIncome: number;
  acceptedAdj: number;
  /** Reported EBITDA + accepted adjustments (seller's discretionary earnings when owner comp is added back). */
  adjustedEarnings: number;
  /** Adjusted earnings less a market owner/GM salary. */
  adjustedEbitda: number;
}

const amt = (v: number, cat: FinCategory) => (cat === 'revenue' ? v : Math.abs(v));

export function sumCategory(fin: Financials, cat: FinCategory, p: number): number {
  let s = 0;
  for (const l of fin.lines) if (l.category === cat) s += amt(l.values[p] ?? 0, cat);
  return s;
}

export function acceptedAdjustments(fin: Financials): FinAdjustment[] {
  return fin.adjustments.filter((a) => a.status === 'accepted');
}

export function computeFinancials(fin: Financials): PeriodCalc[] {
  return fin.periods.map((per, p) => {
    const s = (c: FinCategory) => sumCategory(fin, c, p);
    const revenue = s('revenue');
    const cogs = s('cogs');
    const grossProfit = revenue - cogs;
    const payroll = s('payroll');
    const ownerComp = s('owner_comp');
    const rent = s('rent');
    const otherOpex = s('opex');
    const opex = payroll + ownerComp + rent + otherOpex;
    const reportedEbitda = grossProfit - opex;
    const da = s('da');
    const interest = s('interest');
    const tax = s('tax');
    const otherIncome = s('other_income');
    const otherExpense = s('other_expense');
    const acceptedAdj = acceptedAdjustments(fin).reduce((a, x) => a + (x.values[p] ?? 0), 0);
    const adjustedEarnings = reportedEbitda + acceptedAdj;
    return {
      label: per.label,
      kind: per.kind,
      revenue,
      cogs,
      grossProfit,
      grossMargin: revenue > 0 ? grossProfit / revenue : null,
      payroll,
      ownerComp,
      rent,
      otherOpex,
      opex,
      reportedEbitda,
      ebitdaMargin: revenue > 0 ? reportedEbitda / revenue : null,
      da,
      interest,
      tax,
      otherIncome,
      otherExpense,
      netIncome: reportedEbitda - da - interest - tax + otherIncome - otherExpense,
      acceptedAdj,
      adjustedEarnings,
      adjustedEbitda: adjustedEarnings - Math.max(0, fin.marketOwnerComp),
    };
  });
}

/** Indexes of fiscal-year periods in order, and the TTM period if any. */
export function periodIndexes(fin: Financials) {
  const fy: number[] = [];
  let ttm = -1;
  fin.periods.forEach((p, k) => (p.kind === 'ttm' ? (ttm = k) : fy.push(k)));
  return { fy, ttm };
}

/** Weights by period for a basis (sum to 1). Weighted = 1/2/3 on the last three fiscal years, latest heaviest. */
export function basisWeights(fin: Financials, basis: FinBasis = fin.basis): number[] {
  const w = fin.periods.map(() => 0);
  const { fy, ttm } = periodIndexes(fin);
  if (basis === 'ttm' && ttm >= 0) w[ttm] = 1;
  else if (basis === 'weighted' && fy.length > 1) {
    const use = fy.slice(-3);
    const ws = WEIGHTS.slice(-use.length);
    const tot = ws.reduce((a, b) => a + b, 0);
    use.forEach((k, j) => (w[k] = ws[j] / tot));
  } else if (fy.length) w[fy[fy.length - 1]] = 1;
  else if (ttm >= 0) w[ttm] = 1;
  return w;
}

export function basisValue(values: number[], weights: number[]): number {
  return weights.reduce((a, w, k) => a + w * (values[k] ?? 0), 0);
}

export function basisLabel(fin: Financials, basis: FinBasis = fin.basis): string {
  const { fy, ttm } = periodIndexes(fin);
  if (basis === 'ttm' && ttm >= 0) return fin.periods[ttm].label;
  if (basis === 'weighted' && fy.length > 1) return 'Weighted avg (' + WEIGHTS.slice(-Math.min(3, fy.length)).join('/') + ')';
  if (fy.length) return fin.periods[fy[fy.length - 1]].label;
  return ttm >= 0 ? fin.periods[ttm].label : '—';
}

// ---------------------------------------------------------------- adjustments

const ONE_TIME_RE = /one[- ]?time|non[- ]?recurring|settlement|lawsuit|litigation|legal - |relocat|moving|disaster|storm|flood|fire|covid|severance|recruit(ing)? fee|bad debt write|write[- ]?off/i;
const DISCRETIONARY_RE = /personal|owner'?s? (auto|vehicle|car|travel|meal|phone|insurance)|family|charit|donation|country club|club dues|life insurance/i;
const RELATED_RE = /related|owner|affiliate|shareholder|landlord/i;

/** Auto-proposed normalizing adjustments (all start as 'proposed' so a human accepts each one). */
export function proposeAdjustments(fin: Financials): FinAdjustment[] {
  const n = fin.periods.length;
  const out: FinAdjustment[] = [];
  const revByPeriod = fin.periods.map((_, p) => sumCategory(fin, 'revenue', p));
  const owner = fin.lines.filter((l) => l.category === 'owner_comp');
  if (owner.length) {
    out.push({
      id: 'auto-owner-comp',
      category: 'owner_comp',
      label: 'Add back owner compensation (' + owner.map((l) => l.label).join(', ') + ')',
      values: fin.periods.map((_, p) => owner.reduce((a, l) => a + Math.abs(l.values[p] ?? 0), 0)),
      note: 'Replaced by the market GM salary below / operator salary in the model.',
      status: 'proposed',
      source: 'auto',
    });
  }
  const rent = fin.lines.filter((l) => l.category === 'rent');
  if (rent.length && fin.marketRent > 0) {
    const vals = fin.periods.map((_, p) => rent.reduce((a, l) => a + Math.abs(l.values[p] ?? 0), 0) - fin.marketRent);
    if (vals.some((v) => Math.abs(v) > 1)) {
      const rel = rent.some((l) => RELATED_RE.test(l.label));
      out.push({
        id: 'auto-related-rent',
        category: 'related_rent',
        label: 'Normalize rent to market (' + (rel ? 'related-party lease' : 'confirm landlord') + ')',
        values: vals,
        note: 'Positive = seller pays above market (add back); negative = below-market rent the buyer will lose.',
        status: 'proposed',
        source: 'auto',
      });
    }
  }
  for (const l of fin.lines) {
    if (l.category === 'revenue' || l.category === 'ignore' || l.category === 'owner_comp') continue;
    const opexLike = l.category === 'cogs' || l.category === 'payroll' || l.category === 'rent' || l.category === 'opex';
    if (!opexLike) continue;
    if (ONE_TIME_RE.test(l.label)) {
      out.push({ id: 'auto-1x-' + l.id, category: 'one_time', label: 'One-time: ' + l.label, values: l.values.map((v) => Math.abs(v)), note: 'Get invoices / settlement docs before accepting.', status: 'proposed', source: 'auto' });
      continue;
    }
    if (DISCRETIONARY_RE.test(l.label)) {
      out.push({ id: 'auto-disc-' + l.id, category: 'discretionary', label: 'Owner discretionary: ' + l.label, values: l.values.map((v) => Math.abs(v)), note: 'Only the personal portion is a valid add-back; get statements.', status: 'proposed', source: 'auto' });
      continue;
    }
    // spike: one period more than 2x the average of the others and material (> 1% of that period's revenue)
    if (n >= 3) {
      const abs = l.values.map((v) => Math.abs(v));
      for (let p = 0; p < n; p++) {
        const others = abs.filter((_, k) => k !== p);
        const avg = others.reduce((a, b) => a + b, 0) / others.length;
        const rev = revByPeriod[p];
        if (avg > 0 && abs[p] > 2 * avg && abs[p] - avg > 0.01 * rev) {
          out.push({
            id: 'auto-spike-' + l.id + '-' + p,
            category: 'one_time',
            label: 'Possible one-time spike: ' + l.label + ' (' + fin.periods[p].label + ')',
            values: fin.periods.map((_, k) => (k === p ? Math.round(abs[p] - avg) : 0)),
            note: 'Excess over the other periods’ average. Accept only if the seller can show it will not recur.',
            status: 'proposed',
            source: 'auto',
          });
        }
      }
    }
  }
  return out;
}

/** Merge fresh auto proposals with the existing ledger, keeping user decisions and user-added items. */
export function withProposals(fin: Financials): Financials {
  const prev = new Map(fin.adjustments.map((a) => [a.id, a]));
  const auto = proposeAdjustments(fin).map((a) => {
    const old = prev.get(a.id);
    return old ? { ...a, status: old.status, note: old.note || a.note } : a;
  });
  const autoIds = new Set(auto.map((a) => a.id));
  const user = fin.adjustments.filter((a) => a.source === 'user' || (!autoIds.has(a.id) && a.status === 'accepted' && a.source !== 'auto'));
  return { ...fin, adjustments: [...auto, ...user] };
}

// ---------------------------------------------------------------- anomalies

export interface FinAnomaly {
  id: string;
  level: 'low' | 'medium' | 'high';
  title: string;
  detail: string;
}

const pct = (x: number) => (x * 100).toFixed(1) + '%';

export function finAnomalies(fin: Financials, calc: PeriodCalc[] = computeFinancials(fin)): FinAnomaly[] {
  const out: FinAnomaly[] = [];
  const { fy, ttm } = periodIndexes(fin);
  const f = fy.map((k) => calc[k]);
  for (let j = 1; j < f.length; j++) {
    const a = f[j - 1];
    const b = f[j];
    if (a.grossMargin != null && b.grossMargin != null && Math.abs(b.grossMargin - a.grossMargin) > 0.05)
      out.push({ id: 'gm-swing-' + j, level: 'medium', title: 'Gross margin swing ' + a.label + ' → ' + b.label, detail: pct(a.grossMargin) + ' → ' + pct(b.grossMargin) + '. Check pricing, cost cut-offs and inventory counts.' });
    if (a.ebitdaMargin != null && b.ebitdaMargin != null && Math.abs(b.ebitdaMargin - a.ebitdaMargin) > 0.05)
      out.push({ id: 'em-swing-' + j, level: b.ebitdaMargin > a.ebitdaMargin ? 'medium' : 'low', title: 'EBITDA margin ' + (b.ebitdaMargin > a.ebitdaMargin ? 'spike' : 'drop') + ' ' + a.label + ' → ' + b.label, detail: pct(a.ebitdaMargin) + ' → ' + pct(b.ebitdaMargin) + (b.ebitdaMargin > a.ebitdaMargin ? '. A pre-sale jump often means deferred spending (maintenance, hiring, marketing).' : '.') });
  }
  if (f.length >= 2) {
    const g = f.slice(1).map((b, j) => (f[j].revenue > 0 ? b.revenue / f[j].revenue - 1 : 0));
    const declines = g.filter((x) => x < 0).length;
    if (g[g.length - 1] < 0)
      out.push({ id: 'rev-decline', level: declines >= 2 ? 'high' : 'medium', title: declines >= 2 ? 'Revenue declining two years running' : 'Revenue declined in the latest year', detail: 'Year-over-year growth: ' + g.map(pct).join(', ') + '.' });
    if (g.length >= 2) {
      const last = g[g.length - 1];
      const prior = g.slice(0, -1).reduce((a, b) => a + b, 0) / (g.length - 1);
      const totalGrowth = f[f.length - 1].revenue - f[0].revenue;
      const lastGrowth = f[f.length - 1].revenue - f[f.length - 2].revenue;
      if (last > 0.1 && last > 2 * Math.max(prior, 0.0001) && totalGrowth > 0 && lastGrowth / totalGrowth > 0.75)
        out.push({ id: 'rev-hockey', level: 'medium', title: 'Growth concentrated in the last year', detail: pct(lastGrowth / totalGrowth) + ' of the multi-year revenue gain came in ' + f[f.length - 1].label + ' (' + pct(last) + ' vs. ' + pct(prior) + ' before). Ask what changed and whether it repeats; check for one large customer or pulled-forward work.' });
    }
  }
  if (ttm >= 0 && fy.length) {
    const a = calc[fy[fy.length - 1]];
    const t = calc[ttm];
    if (a.revenue > 0 && Math.abs(t.revenue / a.revenue - 1) > 0.1)
      out.push({ id: 'ttm-diverge', level: t.revenue < a.revenue ? 'medium' : 'low', title: 'TTM revenue diverges from ' + a.label, detail: 'TTM ' + pct(t.revenue / a.revenue - 1) + ' vs. the last fiscal year. Use the basis that reflects the run-rate, and confirm with monthly data.' });
  }
  const basisW = basisWeights(fin);
  const rep = basisValue(calc.map((c) => c.reportedEbitda), basisW);
  const adj = basisValue(calc.map((c) => c.acceptedAdj), basisW);
  if (rep > 0 && adj / rep > 0.3)
    out.push({ id: 'adj-heavy', level: adj / rep > 0.5 ? 'high' : 'medium', title: 'Adjustments are ' + pct(adj / rep) + ' of reported EBITDA', detail: 'Lenders and QoE providers scrutinize add-backs above ~30% of reported earnings. Document each one.' });
  if (rep <= 0 && calc.length) out.push({ id: 'neg-ebitda', level: 'high', title: 'Reported EBITDA is not positive on the chosen basis', detail: 'Earnings depend entirely on add-backs.' });
  if (!fin.lines.some((l) => l.category === 'owner_comp') && !fin.adjustments.some((a) => a.category === 'owner_comp'))
    out.push({ id: 'no-owner-comp', level: 'low', title: 'No owner compensation line', detail: 'If the owner is paid via distributions, the P&L overstates earnings a buyer will keep: subtract a market GM salary.' });
  if (!fin.lines.some((l) => l.category === 'revenue')) out.push({ id: 'no-revenue', level: 'high', title: 'No line mapped to Revenue', detail: 'Map at least one line to Revenue.' });
  return out;
}

// ---------------------------------------------------------------- push into the model

export interface FinancialsPatch {
  revenue: number;
  reportedEarnings: number;
  addbacks: { label: string; amount: number }[];
  operatorSalary?: number;
}

export function financialsPatch(fin: Financials, basis: FinBasis = fin.basis): FinancialsPatch {
  const calc = computeFinancials(fin);
  const w = basisWeights(fin, basis);
  const r = (x: number) => Math.round(x);
  const patch: FinancialsPatch = {
    revenue: r(basisValue(calc.map((c) => c.revenue), w)),
    reportedEarnings: r(basisValue(calc.map((c) => c.reportedEbitda), w)),
    addbacks: acceptedAdjustments(fin)
      .map((a) => ({ label: a.label.slice(0, 80), amount: r(basisValue(a.values, w)) }))
      .filter((a) => a.amount !== 0),
  };
  if (fin.marketOwnerComp > 0) patch.operatorSalary = r(fin.marketOwnerComp);
  return patch;
}

// ---------------------------------------------------------------- templates, examples, sanitizing

export const TEMPLATE_ROWS: (string | number)[][] = [
  ['Line item', 'FY2023', 'FY2024', 'FY2025', 'TTM Sep-2026'],
  ['Revenue', 0, 0, 0, 0],
  ['Cost of goods sold', 0, 0, 0, 0],
  ['Wages & salaries (staff)', 0, 0, 0, 0],
  ['Payroll taxes & benefits', 0, 0, 0, 0],
  ["Officer compensation (owner)", 0, 0, 0, 0],
  ['Rent', 0, 0, 0, 0],
  ['Insurance', 0, 0, 0, 0],
  ['Marketing', 0, 0, 0, 0],
  ['Vehicles & fuel', 0, 0, 0, 0],
  ['Other operating expenses', 0, 0, 0, 0],
  ['Depreciation', 0, 0, 0, 0],
  ['Interest expense', 0, 0, 0, 0],
];

export function templateCsv(): string {
  return TEMPLATE_ROWS.map((r) => r.map((c) => (typeof c === 'string' && /[",]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : String(c))).join(',')).join('\n') + '\n';
}

/** Illustrative 3-year + TTM P&L for an HVAC services business (made-up numbers). */
export const EXAMPLE_PNL: (string | number)[][] = [
  ['Line item', 'FY2023', 'FY2024', 'FY2025', 'TTM Sep-2026'],
  ['Service revenue', 2_330_000, 2_430_000, 2_840_000, 2_880_000],
  ['Maintenance agreements', 300_000, 330_000, 360_000, 370_000],
  ['Equipment & parts (COGS)', 1_085_000, 1_150_000, 1_210_000, 1_235_000],
  ['Subcontractors', 140_000, 150_000, 162_000, 166_000],
  ['Technician wages', 610_000, 640_000, 690_000, 700_000],
  ['Payroll taxes & benefits', 120_000, 126_000, 135_000, 138_000],
  ["Officer compensation", 165_000, 170_000, 175_000, 175_000],
  ['Rent - building owned by shareholder', 96_000, 96_000, 96_000, 96_000],
  ['Vehicles & fuel', 118_000, 124_000, 131_000, 133_000],
  ['Owner personal auto', 14_000, 15_000, 16_000, 16_000],
  ['Insurance', 52_000, 55_000, 58_000, 59_000],
  ['Marketing', 40_000, 45_000, 26_000, 27_000],
  ['Legal settlement (one-time)', 0, 38_000, 0, 0],
  ['Office & software', 45_000, 47_000, 49_000, 50_000],
  ['Repairs & maintenance', 22_000, 21_000, 64_000, 30_000],
  ['Total operating expenses', 0, 0, 0, 0],
  ['Depreciation', 48_000, 50_000, 55_000, 56_000],
  ['Interest expense', 18_000, 16_000, 14_000, 13_000],
  ['PPP loan forgiveness', 0, 0, 0, 0],
];

export function exampleFinancials(): Financials {
  const fin = tableToFinancials(EXAMPLE_PNL.map((r) => r.map((c) => (typeof c === 'number' ? c : c))));
  fin.marketOwnerComp = 120_000;
  fin.marketRent = 84_000;
  fin.basis = 'ttm';
  const withRent = withProposals(fin);
  // accept the well-documented ones; leave the rest for the user
  withRent.adjustments = withRent.adjustments.map((a) => (['auto-owner-comp', 'auto-related-rent'].includes(a.id) || a.id.startsWith('auto-1x-') ? { ...a, status: 'accepted' } : a));
  return withRent;
}

const finite = (x: unknown, d = 0) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(-MAX_AMOUNT, Math.min(MAX_AMOUNT, x)) : d);
const str = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '');
const CAT_IDS = new Set<string>(FIN_CATEGORIES.map((c) => c.id));
const ADJ_IDS = new Set<string>(ADJ_CATEGORIES.map((c) => c.id));

/** Validate untrusted (shared-link / saved) financials. Returns null if unusable. */
export function sanitizeFinancials(raw: unknown): Financials | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.periods) || !Array.isArray(r.lines)) return null;
  const periods: FinPeriod[] = r.periods.slice(0, MAX_PERIODS).map((p) => {
    const o = (p ?? {}) as Record<string, unknown>;
    return { label: str(o.label, 24) || 'Period', kind: o.kind === 'ttm' ? 'ttm' : 'fy' };
  });
  if (!periods.length) return null;
  const n = periods.length;
  const vals = (x: unknown) => Array.from({ length: n }, (_, k) => finite(Array.isArray(x) ? x[k] : 0));
  const lines: FinLine[] = r.lines.slice(0, MAX_LINES).map((l, k) => {
    const o = (l ?? {}) as Record<string, unknown>;
    return { id: str(o.id, 60) || 'l' + k, label: str(o.label, 80), category: (CAT_IDS.has(o.category as string) ? o.category : 'opex') as FinCategory, values: vals(o.values) };
  });
  const adjustments: FinAdjustment[] = (Array.isArray(r.adjustments) ? r.adjustments : []).slice(0, 100).map((a, k) => {
    const o = (a ?? {}) as Record<string, unknown>;
    return {
      id: str(o.id, 80) || 'a' + k,
      category: (ADJ_IDS.has(o.category as string) ? o.category : 'other') as AdjCategory,
      label: str(o.label, 120),
      values: vals(o.values),
      note: str(o.note, 240),
      status: o.status === 'accepted' || o.status === 'rejected' ? o.status : 'proposed',
      source: o.source === 'auto' ? 'auto' : 'user',
    };
  });
  return {
    v: 1,
    periods,
    lines,
    adjustments,
    marketOwnerComp: Math.max(0, finite(r.marketOwnerComp)),
    marketRent: Math.max(0, finite(r.marketRent)),
    basis: r.basis === 'ttm' || r.basis === 'weighted' ? r.basis : 'latest',
  };
}
