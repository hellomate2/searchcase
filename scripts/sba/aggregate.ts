/**
 * Pure aggregation logic for SBA 7(a) FOIA loan-level data (data.sba.gov, dataset "7(a) & 504 FOIA").
 * No I/O here so it can be unit-tested on a small fixture (tests/sba.test.ts).
 * The CLI that streams the real files is scripts/build-sba-data.ts.
 */

export type Status = 'PIF' | 'CHGOFF' | 'EXEMPT' | 'CANCLD' | 'COMMIT' | 'OTHER';

export interface LoanRow {
  fy: number;
  naics: string;
  naicsDesc: string;
  gross: number;
  term: number;
  status: Status;
  chargeOff: number;
  bank: string;
  state: string;
  /** BusinessAge === "Change of Ownership" (field populated from FY2018). */
  acquisition: boolean;
}

export interface AggOptions {
  /** Approval-FY cohorts old enough to treat charge-off rates as near-lifetime (inclusive). */
  matureCohort: [number, number];
  /** Cohorts used for the change-of-ownership charge-off rate ("to date": not fully seasoned). */
  acqCohort: [number, number];
  /** Approval FYs used for the lender rankings (inclusive). */
  lenderWindow: [number, number];
  /** Minimum loans for a NAICS code to be published. */
  minLoans: number;
  topLenders: number;
  topStateLenders: number;
}

export const DEFAULT_AGG: AggOptions = {
  matureCohort: [2010, 2016],
  acqCohort: [2018, 2019],
  lenderWindow: [2022, 2026],
  minLoans: 10,
  topLenders: 10,
  topStateLenders: 8,
};

/** Parses one CSV record (RFC 4180 quoting, "" escapes). */
export function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line.charCodeAt(i);
    if (q) {
      if (c === 34) {
        if (line.charCodeAt(i + 1) === 34) {
          cur += '"';
          i++;
        } else q = false;
      } else cur += line[i];
    } else if (c === 34) q = true;
    else if (c === 44) {
      out.push(cur);
      cur = '';
    } else cur += line[i];
  }
  out.push(cur);
  return out;
}

/** True while a physical line leaves a quoted field open (the record continues on the next line). */
export function hasOpenQuote(text: string): boolean {
  let n = 0;
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 34) n++;
  return n % 2 === 1;
}

export function normStatus(s: string): Status {
  const t = s.replace(/\s+/g, '').toUpperCase();
  if (t === 'PIF') return 'PIF';
  if (t === 'CHGOFF') return 'CHGOFF';
  if (t === 'EXEMPT') return 'EXEMPT';
  if (t === 'CANCLD') return 'CANCLD';
  if (t === 'COMMIT') return 'COMMIT';
  return 'OTHER';
}

/** Collapses whitespace and title-cases nothing: lender names are kept as SBA publishes them. */
export const normBank = (s: string) => s.replace(/\s+/g, ' ').trim();

export function toRow(rec: Record<string, string>): LoanRow | null {
  const fy = parseInt(rec.ApprovalFY, 10);
  const naics = (rec.NaicsCode || '').trim();
  const gross = Number(rec.GrossApproval);
  if (!Number.isFinite(fy) || !Number.isFinite(gross) || gross <= 0) return null;
  return {
    fy,
    naics: /^\d{6}$/.test(naics) ? naics : '',
    naicsDesc: (rec.NaicsDescription || '').trim(),
    gross,
    term: Number(rec.TermInMonths) || 0,
    status: normStatus(rec.LoanStatus || ''),
    chargeOff: Number(rec.GrossChargeOffAmount) || 0,
    bank: normBank(rec.BankName || ''),
    state: (rec.ProjectState || rec.BorrState || '').trim().toUpperCase().slice(0, 2),
    acquisition: (rec.BusinessAge || '').trim() === 'Change of Ownership',
  };
}

/** NAICS 2-digit sectors (2022 NAICS). Manufacturing, retail and transportation span ranges. */
export const SECTORS: Record<string, string> = {
  '11': 'Agriculture, Forestry, Fishing and Hunting',
  '21': 'Mining, Quarrying, and Oil and Gas Extraction',
  '22': 'Utilities',
  '23': 'Construction',
  '31-33': 'Manufacturing',
  '42': 'Wholesale Trade',
  '44-45': 'Retail Trade',
  '48-49': 'Transportation and Warehousing',
  '51': 'Information',
  '52': 'Finance and Insurance',
  '53': 'Real Estate and Rental and Leasing',
  '54': 'Professional, Scientific, and Technical Services',
  '55': 'Management of Companies and Enterprises',
  '56': 'Administrative and Support and Waste Management and Remediation Services',
  '61': 'Educational Services',
  '62': 'Health Care and Social Assistance',
  '71': 'Arts, Entertainment, and Recreation',
  '72': 'Accommodation and Food Services',
  '81': 'Other Services (except Public Administration)',
  '92': 'Public Administration',
};

export function sectorOf(naics: string): string {
  const d = naics.slice(0, 2);
  if (d === '31' || d === '32' || d === '33') return '31-33';
  if (d === '44' || d === '45') return '44-45';
  if (d === '48' || d === '49') return '48-49';
  return SECTORS[d] ? d : '';
}

export function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export interface ChargeOff {
  /** Approval-FY cohort range the rate is measured on. */
  cohort: [number, number];
  /** Loans disbursed (not cancelled or undisbursed) in the cohort. */
  disbursed: number;
  /** Paid in full + charged off. */
  resolved: number;
  chargedOff: number;
  /** chargedOff / resolved: the headline rate. */
  rate: number | null;
  /** chargedOff / disbursed: a floor (treats every still-active loan as performing). */
  rateOfDisbursed: number | null;
  /** Gross charge-off dollars / gross approval dollars of disbursed loans. */
  lossRate: number | null;
}

export interface Stats {
  /** Approved loans, excluding cancelled ones. */
  n: number;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
  /** Median term in months. */
  term: number;
  co: ChargeOff | null;
}

interface Bucket {
  gross: number[];
  terms: number[];
  coh: { disb: number; res: number; chg: number; grossDisb: number; chgAmt: number };
}

const bucket = (): Bucket => ({ gross: [], terms: [], coh: { disb: 0, res: 0, chg: 0, grossDisb: 0, chgAmt: 0 } });
const round100 = (x: number) => Math.round(x / 100) * 100;
const r4 = (x: number) => Math.round(x * 10000) / 10000;

function finishStats(b: Bucket, cohort: [number, number]): Stats {
  const g = b.gross.slice().sort((a, c) => a - c);
  const t = b.terms.slice().sort((a, c) => a - c);
  const c = b.coh;
  return {
    n: g.length,
    p10: round100(quantile(g, 0.1)),
    p25: round100(quantile(g, 0.25)),
    p50: round100(quantile(g, 0.5)),
    p75: round100(quantile(g, 0.75)),
    p90: round100(quantile(g, 0.9)),
    term: t.length ? Math.round(quantile(t, 0.5)) : 0,
    co: c.disb > 0
      ? {
          cohort,
          disbursed: c.disb,
          resolved: c.res,
          chargedOff: c.chg,
          rate: c.res > 0 ? r4(c.chg / c.res) : null,
          rateOfDisbursed: r4(c.chg / c.disb),
          lossRate: c.grossDisb > 0 ? r4(c.chgAmt / c.grossDisb) : null,
        }
      : null,
  };
}

type LenderTally = { n: number; amt: number; acq: number };

export interface LenderRow {
  name: string;
  /** Loans approved in the lender window. */
  loans: number;
  /** Gross approval dollars, millions. */
  amountM: number;
  /** Change-of-ownership loans in the window. */
  acquisitions: number;
}

export interface SbaData {
  meta: {
    source: string;
    datasetUrl: string;
    files: { name: string; url: string; rows: number }[];
    asOf: string;
    fyRange: [number, number];
    matureCohort: [number, number];
    acqCohort: [number, number];
    lenderWindow: [number, number];
    rows: number;
    usedRows: number;
    generated: string;
    notes: string[];
  };
  national: { all: Stats; acq: Stats };
  sectors: Record<string, { name: string; all: Stats; acq: Stats | null }>;
  naics: Record<string, { name: string; all: Stats; acq: Stats | null }>;
  lenders: {
    national: LenderRow[];
    nationalAcq: LenderRow[];
    byState: Record<string, { all: LenderRow[]; acq: LenderRow[] }>;
  };
}

export class SbaAggregator {
  readonly opt: AggOptions;
  rows = 0;
  used = 0;
  minFy = Infinity;
  maxFy = -Infinity;
  private all = new Map<string, Bucket>();
  private acq = new Map<string, Bucket>();
  private desc = new Map<string, Map<string, number>>();
  private lend = new Map<string, Map<string, LenderTally>>();

  constructor(opt: Partial<AggOptions> = {}) {
    this.opt = { ...DEFAULT_AGG, ...opt };
  }

  private add1(map: Map<string, Bucket>, key: string, r: LoanRow, cohort: [number, number]) {
    let b = map.get(key);
    if (!b) map.set(key, (b = bucket()));
    b.gross.push(r.gross);
    if (r.term > 0) b.terms.push(r.term);
    if (r.fy >= cohort[0] && r.fy <= cohort[1] && r.status !== 'COMMIT') {
      b.coh.disb++;
      b.coh.grossDisb += r.gross;
      if (r.status === 'PIF' || r.status === 'CHGOFF') b.coh.res++;
      if (r.status === 'CHGOFF') {
        b.coh.chg++;
        b.coh.chgAmt += r.chargeOff;
      }
    }
  }

  add(r: LoanRow | null) {
    this.rows++;
    if (!r || r.status === 'CANCLD') return;
    this.used++;
    if (r.fy < this.minFy) this.minFy = r.fy;
    if (r.fy > this.maxFy) this.maxFy = r.fy;
    const keys = ['*'];
    const sec = r.naics ? sectorOf(r.naics) : '';
    if (sec) keys.push('s:' + sec);
    if (r.naics) {
      keys.push(r.naics);
      let d = this.desc.get(r.naics);
      if (!d) this.desc.set(r.naics, (d = new Map()));
      if (r.naicsDesc) d.set(r.naicsDesc, (d.get(r.naicsDesc) ?? 0) + 1);
    }
    for (const k of keys) {
      this.add1(this.all, k, r, this.opt.matureCohort);
      if (r.acquisition) this.add1(this.acq, k, r, this.opt.acqCohort);
    }
    const w = this.opt.lenderWindow;
    if (r.bank && r.fy >= w[0] && r.fy <= w[1]) {
      for (const st of ['*', r.state]) {
        if (!st) continue;
        let m = this.lend.get(st);
        if (!m) this.lend.set(st, (m = new Map()));
        let t = m.get(r.bank);
        if (!t) m.set(r.bank, (t = { n: 0, amt: 0, acq: 0 }));
        t.n++;
        t.amt += r.gross;
        if (r.acquisition) t.acq++;
      }
    }
  }

  private topLenders(st: string, k: number, by: 'n' | 'acq'): LenderRow[] {
    const m = this.lend.get(st);
    if (!m) return [];
    return [...m.entries()]
      .filter(([, t]) => (by === 'acq' ? t.acq > 0 : true))
      .sort((a, b) => b[1][by] - a[1][by] || b[1].amt - a[1].amt || a[0].localeCompare(b[0]))
      .slice(0, k)
      .map(([name, t]) => ({ name, loans: t.n, amountM: Math.round(t.amt / 1e4) / 100, acquisitions: t.acq }));
  }

  finalize(meta: Pick<SbaData['meta'], 'source' | 'datasetUrl' | 'files' | 'asOf' | 'notes'> & { generated?: string }): SbaData {
    const o = this.opt;
    const stat = (map: Map<string, Bucket>, k: string, c: [number, number]) => {
      const b = map.get(k);
      return b ? finishStats(b, c) : null;
    };
    const emptyStats = finishStats(bucket(), o.matureCohort);
    const sectors: SbaData['sectors'] = {};
    for (const [code, name] of Object.entries(SECTORS)) {
      const all = stat(this.all, 's:' + code, o.matureCohort);
      if (!all) continue;
      const acq = stat(this.acq, 's:' + code, o.acqCohort);
      sectors[code] = { name, all, acq: acq && acq.n >= o.minLoans ? acq : null };
    }
    const naics: SbaData['naics'] = {};
    const codes = [...this.all.keys()].filter((k) => /^\d{6}$/.test(k)).sort();
    for (const code of codes) {
      const all = stat(this.all, code, o.matureCohort)!;
      if (all.n < o.minLoans) continue;
      const acq = stat(this.acq, code, o.acqCohort);
      const d = this.desc.get(code);
      const name = d && d.size ? [...d.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0] : '';
      naics[code] = { name, all, acq: acq && acq.n >= o.minLoans ? acq : null };
    }
    const byState: SbaData['lenders']['byState'] = {};
    for (const st of [...this.lend.keys()].filter((s) => s !== '*' && /^[A-Z]{2}$/.test(s)).sort()) {
      byState[st] = { all: this.topLenders(st, o.topStateLenders, 'n'), acq: this.topLenders(st, 5, 'acq') };
    }
    return {
      meta: {
        ...meta,
        fyRange: [Number.isFinite(this.minFy) ? this.minFy : 0, Number.isFinite(this.maxFy) ? this.maxFy : 0],
        matureCohort: o.matureCohort,
        acqCohort: o.acqCohort,
        lenderWindow: o.lenderWindow,
        rows: this.rows,
        usedRows: this.used,
        generated: meta.generated ?? new Date().toISOString().slice(0, 10),
      },
      national: { all: stat(this.all, '*', o.matureCohort) ?? emptyStats, acq: stat(this.acq, '*', o.acqCohort) ?? finishStats(bucket(), o.acqCohort) },
      sectors,
      naics,
      lenders: { national: this.topLenders('*', o.topLenders, 'n'), nationalAcq: this.topLenders('*', o.topLenders, 'acq'), byState },
    };
  }
}

/** Splits CSV text into records, joining physical lines inside quoted fields. */
export function* csvRecords(lines: Iterable<string>): Generator<string[]> {
  let buf = '';
  for (const line of lines) {
    buf = buf ? buf + '\n' + line : line;
    if (hasOpenQuote(buf)) continue;
    if (buf.trim()) yield parseCsvLine(buf);
    buf = '';
  }
  if (buf.trim()) yield parseCsvLine(buf);
}

/** Convenience for tests and small inputs: aggregates whole CSV texts (each with its own header). */
export function aggregateTexts(texts: string[], opt: Partial<AggOptions> = {}): SbaAggregator {
  const a = new SbaAggregator(opt);
  for (const text of texts) {
    let header: string[] | null = null;
    for (const rec of csvRecords(text.replace(/^\uFEFF/, '').split(/\r?\n/))) {
      if (!header) {
        header = rec;
        continue;
      }
      const o: Record<string, string> = {};
      header.forEach((h, i) => (o[h] = rec[i] ?? ''));
      a.add(toRow(o));
    }
  }
  return a;
}
