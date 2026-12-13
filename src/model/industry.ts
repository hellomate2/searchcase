import type { LenderRow, SbaData, Stats } from '../../scripts/sba/aggregate';

export type { LenderRow, SbaData, Stats };

/**
 * All-7(a) charge-off rate (charged off / resolved, FY2010-2016 approval cohorts) in the bundled
 * SBA FOIA snapshot as of 2026-09-30. A test checks this against public/data/sba-7a.json.
 */
export const SBA_7A_NATIONAL_CHARGE_OFF = 0.0729;
export const SBA_DATA_URL = 'https://data.sba.gov/dataset/7a-504-foia';

/** Common search-fund industries mapped to the NAICS code most SBA lenders file them under. */
export const NAICS_SYNONYMS: [RegExp, string][] = [
  [/\bhvac\b|heating|air[- ]?condition|plumb/i, '238220'],
  [/electric(al|ian)/i, '238210'],
  [/roof/i, '238160'],
  [/landscap|lawn|tree (care|service)/i, '561730'],
  [/pest|extermin/i, '561710'],
  [/janitor|commercial clean|cleaning service|maid/i, '561720'],
  [/dental|dentist|orthodont/i, '621210'],
  [/veterinar|\bvet\b|animal hospital/i, '541940'],
  [/physical therap|occupational therap|speech therap/i, '621340'],
  [/home health|home care|hospice/i, '621610'],
  [/chiropract/i, '621310'],
  [/optometr|eye care/i, '621320'],
  [/day ?care|child ?care|preschool/i, '624410'],
  [/laundromat|laundr|coin[- ]op/i, '812310'],
  [/dry ?clean/i, '812320'],
  [/car ?wash/i, '811192'],
  [/collision|body shop/i, '811121'],
  [/auto(motive)? repair|mechanic|oil change/i, '811111'],
  [/managed it|\bmsp\b|it services|it support|computer services|cyber/i, '541512'],
  [/software|saas/i, '541511'],
  [/restaurant|diner/i, '722511'],
  [/coffee|cafe|smoothie|juice bar|ice cream|frozen yogurt/i, '722515'],
  [/bakery/i, '311811'],
  [/gym|fitness|yoga|pilates/i, '713940'],
  [/salon|barber|hair/i, '812112'],
  [/\bspa\b|nail|massage|med ?spa/i, '812199'],
  [/accounting|bookkeep|\bcpa\b|tax prep/i, '541211'],
  [/insurance agen/i, '524210'],
  [/marketing agency|advertising|digital marketing/i, '541810'],
  [/staffing|recruit/i, '561320'],
  [/trucking|freight|hauling/i, '484121'],
  [/moving compan|movers/i, '484210'],
  [/logistics|3pl/i, '488510'],
  [/pharmac|drug ?store/i, '446110'],
  [/funeral/i, '812210'],
  [/hotel|motel|\binn\b/i, '721110'],
  [/gas station|fuel/i, '447110'],
  [/liquor/i, '445310'],
  [/convenience store/i, '445120'],
  [/grocery|supermarket/i, '445110'],
  [/print(ing|shop)/i, '323111'],
  [/machine shop|machining|cnc/i, '332710'],
  [/security guard|alarm/i, '561621'],
  [/pool (service|cleaning)/i, '561790'],
  [/e-?commerce|online store|amazon/i, '454110'],
  [/engineering/i, '541330'],
  [/architect/i, '541310'],
  [/law firm|legal/i, '541110'],
  [/real estate agen|brokerage/i, '531210'],
  [/property manag/i, '531311'],
];

const STOP = new Set(['and', 'or', 'the', 'of', 'for', 'a', 'an', 'services', 'service', 'except', 'other', 'all', 'business', 'company', 'businesses', 'b2b', 'consumer', 'related', 'stores', 'store', 'offices', 'office', 'contractors', 'example', 'general']);

const tokens = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2 && !STOP.has(t))
    .map((t) => t.replace(/(ies)$/, 'y').replace(/(es|s)$/, ''));

export interface NaicsMatch {
  code: string;
  name: string;
  score: number;
  /** Why it matched: a synonym rule, the exact code, or word overlap with the NAICS title. */
  via: 'code' | 'synonym' | 'words';
}

/** Ranks NAICS codes for free-text industry input. Pure: pass the loaded data. */
export function matchNaics(text: string, data: Pick<SbaData, 'naics'>, limit = 6): NaicsMatch[] {
  const q = (text || '').trim();
  if (!q) return [];
  const out = new Map<string, NaicsMatch>();
  const code = q.match(/\b(\d{6})\b/);
  if (code && data.naics[code[1]]) out.set(code[1], { code: code[1], name: data.naics[code[1]].name, score: 100, via: 'code' });
  for (const [re, c] of NAICS_SYNONYMS) {
    if (re.test(q) && data.naics[c] && !out.has(c)) out.set(c, { code: c, name: data.naics[c].name, score: 50 - out.size, via: 'synonym' });
  }
  const qt = tokens(q);
  if (qt.length) {
    const scored: NaicsMatch[] = [];
    for (const [c, v] of Object.entries(data.naics)) {
      if (out.has(c)) continue;
      const nt = new Set(tokens(v.name));
      let hit = 0;
      for (const t of qt) if (nt.has(t) || [...nt].some((n) => n.length > 4 && t.length > 4 && (n.startsWith(t) || t.startsWith(n)))) hit++;
      if (!hit) continue;
      const score = (10 * hit) / Math.sqrt(nt.size || 1) + Math.log10(v.all.n + 1);
      scored.push({ code: c, name: v.name, score, via: 'words' });
    }
    scored.sort((a, b) => b.score - a.score || a.code.localeCompare(b.code));
    for (const m of scored) out.set(m.code, m);
  }
  return [...out.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}

/**
 * Approximate percentile (0-100) of a loan amount within a distribution described by its
 * P10/P25/P50/P75/P90, interpolating linearly between knots. Below P10 or above P90 the
 * result is clamped to 5 / 95 because the tails are not published.
 */
export function loanPercentile(amount: number, s: Pick<Stats, 'p10' | 'p25' | 'p50' | 'p75' | 'p90'>): number {
  const k: [number, number][] = [
    [s.p10, 10],
    [s.p25, 25],
    [s.p50, 50],
    [s.p75, 75],
    [s.p90, 90],
  ];
  if (!(amount > 0)) return 0;
  if (amount <= k[0][0]) return 5;
  if (amount >= k[4][0]) return 95;
  for (let j = 0; j < 4; j++) {
    const [a, pa] = k[j];
    const [b, pb] = k[j + 1];
    if (amount <= b) return b > a ? pa + ((amount - a) / (b - a)) * (pb - pa) : pb;
  }
  return 95;
}

const STATES: Record<string, string> = {
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA', colorado: 'CO', connecticut: 'CT', delaware: 'DE', florida: 'FL', georgia: 'GA',
  hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA', kansas: 'KS', kentucky: 'KY', louisiana: 'LA', maine: 'ME', maryland: 'MD',
  massachusetts: 'MA', michigan: 'MI', minnesota: 'MN', mississippi: 'MS', missouri: 'MO', montana: 'MT', nebraska: 'NE', nevada: 'NV', 'new hampshire': 'NH',
  'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY', 'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK', oregon: 'OR',
  pennsylvania: 'PA', 'rhode island': 'RI', 'south carolina': 'SC', 'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT',
  virginia: 'VA', washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI', wyoming: 'WY', 'district of columbia': 'DC', 'puerto rico': 'PR',
};
export const STATE_CODES = Object.values(STATES).sort();

/** Pulls a US state out of a free-text location ("Austin, TX", "Ohio", "Bay Area, California"). */
export function stateFromLocation(loc: string): string {
  const s = (loc || '').trim();
  if (!s) return '';
  const lower = s.toLowerCase();
  const names = Object.keys(STATES).sort((a, b) => b.length - a.length);
  for (const n of names) if (new RegExp('\\b' + n + '\\b').test(lower)) return STATES[n];
  const m = s.match(/(?:,|\s)\s*([A-Z]{2})\b(?!.*\b[A-Z]{2}\b)/);
  if (m && STATE_CODES.includes(m[1])) return m[1];
  if (/^[A-Z]{2}$/.test(s) && STATE_CODES.includes(s)) return s;
  return '';
}

/** The headline rate the app feeds into flags and the Monte Carlo: the seasoned all-loan cohort rate. */
export function headlineChargeOff(entry: { all: Stats } | undefined): number | null {
  return entry?.all.co?.rate ?? null;
}

let cache: Promise<SbaData> | null = null;
/** Loads the bundled snapshot once (public/data/sba-7a.json, ~450 KB, ~80 KB gzipped). The modeler lives at /app/, hence '../'. */
export function loadSbaData(url = '../data/sba-7a.json'): Promise<SbaData> {
  if (!cache)
    cache = fetch(url).then((r) => {
      if (!r.ok) throw new Error('SBA data failed to load (' + r.status + ')');
      return r.json() as Promise<SbaData>;
    });
  cache.catch(() => (cache = null));
  return cache;
}
