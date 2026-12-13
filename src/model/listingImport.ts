import { DEFAULT_INPUTS } from './defaults';
import type { DealInputs } from './types';

/**
 * Deterministic broker-listing parser: no network, no model, no scraping. It reads the text a person pasted (from BizBuySell,
 * a broker teaser or an email), finds the headline numbers by label, then by sentence, and says how sure it is of each:
 *
 *  - high:   an exact label with one clear value ("Asking Price: $1,250,000", or the value on the next line)
 *  - medium: a looser label ("Price", "Net Sales"), a stated-in-prose figure with its own label ("priced at $1.2M"), or an
 *            exact label that appears more than once with different values
 *  - low:    a figure inferred from a sentence or guessed from the title, a range, or a number that fails a sanity check
 *
 * Nothing is invented: a field that is not in the text stays empty and the review screen asks the user to fill it.
 */
export type Confidence = 'high' | 'medium' | 'low';
export type MoneyKey = 'askingPrice' | 'revenue' | 'sde' | 'ebitda' | 'inventory' | 'ffe' | 'realEstate';
export type TextKey = 'name' | 'industry' | 'location';
export type FieldKey = MoneyKey | TextKey | 'established';
/** Whether a listed asset (inventory, FF&E, real estate) is part of the asking price. */
export type Inclusion = 'included' | 'excluded' | 'leased' | 'unknown';

export interface ListingField {
  key: FieldKey;
  label: string;
  /** Dollars for money fields, the year for 'established', text otherwise. Null when not found. */
  value: number | string | null;
  confidence: Confidence | null;
  /** The text the value came from. */
  source: string;
  notes: string[];
  inclusion?: Inclusion;
}

export interface ListingExtraction {
  fields: Record<FieldKey, ListingField>;
  warnings: string[];
}

const LABELS: Record<FieldKey, string> = {
  name: 'Business name',
  askingPrice: 'Asking price',
  revenue: 'Revenue',
  sde: 'SDE / cash flow',
  ebitda: 'EBITDA',
  inventory: 'Inventory',
  ffe: 'FF&E (equipment)',
  realEstate: 'Real estate',
  industry: 'Industry',
  location: 'Location',
  established: 'Year established',
};
export const FIELD_ORDER: FieldKey[] = ['name', 'askingPrice', 'revenue', 'sde', 'ebitda', 'inventory', 'ffe', 'realEstate', 'industry', 'location', 'established'];

// ---------------------------------------------------------------- money

const MONEY_SRC = String.raw`\$\s?\d[\d,]*(?:\.\d+)?\s?(?:thousand|million|billion|mm|k|m|b)?\b|\b\d{1,3}(?:,\d{3})+(?:\.\d+)?\b|\b\d{4,}(?:\.\d+)?\b|\b\d+(?:\.\d+)?\s?(?:thousand|million|mm|k|m)\b`;
const MONEY_RE = new RegExp(MONEY_SRC, 'gi');

/** One money amount: "$1.2M", "$850K", "1,250,000", "2.5 million", "$3.2MM". Null when there is none. */
export function moneyValue(raw: string): number | null {
  const m = raw.replace(/,/g, '').match(/\$?\s?(\d+(?:\.\d+)?)\s?(thousand|million|billion|mm|k|m|b)?/i);
  if (!m) return null;
  let v = parseFloat(m[1]);
  const u = (m[2] || '').toLowerCase();
  if (u === 'k' || u === 'thousand') v *= 1e3;
  else if (u === 'm' || u === 'mm' || u === 'million') v *= 1e6;
  else if (u === 'b' || u === 'billion') v *= 1e9;
  return Math.round(v);
}

interface Money {
  value: number;
  text: string;
  index: number;
  hasDollar: boolean;
}

function moneyIn(s: string): Money[] {
  const out: Money[] = [];
  for (const m of s.matchAll(MONEY_RE)) {
    const after = s.slice(m.index + m[0].length, m.index + m[0].length + 3);
    const before = s.slice(Math.max(0, m.index - 2), m.index);
    // Skip multiples, percentages, ratios and plain years or counts ("3.1x", "12%", "2019").
    if (/^\s?(x|%|\/)/i.test(after) || /[%x]$/i.test(before)) continue;
    const v = moneyValue(m[0]);
    if (v === null || v < 1000) continue;
    const hasDollar = m[0].includes('$');
    if (!hasDollar && /^(19|20)\d{2}$/.test(m[0].trim())) continue;
    out.push({ value: v, text: m[0].trim(), index: m.index, hasDollar });
  }
  return out;
}

// ---------------------------------------------------------------- labels

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, '')
    .replace(/['\u2019]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const EXACT: Record<Exclude<FieldKey, 'name'>, string[]> = {
  askingPrice: ['asking price', 'list price', 'listing price', 'offering price', 'sale price', 'asking', 'price asking'],
  revenue: ['revenue', 'gross revenue', 'gross sales', 'sales', 'annual revenue', 'annual sales', 'total revenue', 'yearly revenue', 'gross receipts', 'annual gross revenue', 'annual gross sales', 'revenues', 'gross revenues'],
  sde: ['cash flow', 'cash flow sde', 'sde cash flow', 'sde', 'sellers discretionary earnings', 'seller discretionary earnings', 'sellers discretionary cash flow', 'discretionary earnings', 'owner benefit', 'owners benefit', 'sde owner benefit', 'seller discretionary cash flow', 'adjusted cash flow', 'cash flow adjusted', 'annual cash flow'],
  ebitda: ['ebitda', 'adjusted ebitda', 'ebitda adjusted', 'annual ebitda'],
  inventory: ['inventory', 'inventory value', 'inventory at cost', 'inventory approx'],
  ffe: ['ffe', 'ffe value', 'furniture fixtures equipment', 'furniture fixtures and equipment', 'equipment', 'fixtures equipment', 'ffe approx', 'ffe included'],
  realEstate: ['real estate', 'real estate value', 'real property', 'building', 'property', 'real estate included', 'real estate asking'],
  industry: ['industry', 'category', 'business type', 'business category', 'type of business', 'sector', 'business sector'],
  location: ['location', 'city state', 'city', 'area', 'region', 'business location', 'located in'],
  established: ['established', 'year established', 'year founded', 'founded', 'est', 'year est', 'established year', 'in business since', 'in business since year'],
};
const FUZZY: Partial<Record<FieldKey, RegExp[]>> = {
  askingPrice: [/^price\b/, /\bprice$/, /^(listed|offered) (at|for)\b/],
  revenue: [/\b(net )?(sales|revenues?)\b/],
  sde: [/\b(sde|discretionary)\b/, /\bcash flow\b/],
  ebitda: [/\bebitda\b/],
  inventory: [/\binventory\b/],
  ffe: [/\bffe\b/, /\bequipment\b/, /\bfurniture\b/],
  realEstate: [/\breal estate\b/, /\bbuilding\b/],
  industry: [/\b(industry|category)\b/],
  location: [/\blocation\b/],
};

/** Words that make a label about something else even though it contains a keyword ("Price to revenue", "Cash flow multiple"). */
const NOT_A_VALUE = /\b(multiple|multiplier|ratio|margin|percent|growth|per|to|vs|rent|lease|payment|expense|expenses|cost|costs|growth|rate|employees|days)\b/;

function matchLabel(label: string): { key: Exclude<FieldKey, 'name'>; confidence: Confidence } | null {
  const variants = [norm(label), norm(label.replace(/\(.*?\)/g, ' '))];
  for (const v of variants) {
    if (!v) continue;
    for (const key of Object.keys(EXACT) as Exclude<FieldKey, 'name'>[]) if (EXACT[key].includes(v)) return { key, confidence: 'high' };
  }
  const v = variants[1] || variants[0];
  if (!v || NOT_A_VALUE.test(v)) return null;
  for (const key of Object.keys(FUZZY) as Exclude<FieldKey, 'name'>[]) if (FUZZY[key]!.some((r) => r.test(v)) && v.split(' ').length <= 5) return { key, confidence: 'medium' };
  return null;
}

// ---------------------------------------------------------------- lines

interface Pair {
  label: string;
  value: string;
  nextLine: boolean;
  raw: string;
}

/** Splits the text into label / value pairs: "Label: value", "Label<TAB>value", "Label - value", "Label ..... value" and a label alone on a line with its value on the next one. */
function pairs(text: string): Pair[] {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/^[\s\u2022\u00b7*\-\u2013\u2014>]+/, '').trim());
  const out: Pair[] = [];
  for (let k = 0; k < lines.length; k++) {
    const line = lines[k];
    if (!line) continue;
    let m = line.match(/^([^:\t]{2,48}?)\s*(?::|\t+)\s*(.+)$/) || line.match(/^(.{2,40}?)\s+[\u2013\u2014-]\s+(.+)$/) || line.match(/^(.{2,40}?)\s*\.{3,}\s*(.+)$/) || line.match(/^(.{2,40}?)\s{3,}(\S.*)$/);
    if (m) {
      out.push({ label: m[1].trim(), value: m[2].trim(), nextLine: false, raw: line });
      continue;
    }
    const alone = line.replace(/:$/, '').trim();
    if (alone.length <= 48 && matchLabel(alone)) {
      // A bare label: the value is the next non-empty line.
      let j = k + 1;
      while (j < lines.length && !lines[j]) j++;
      if (j < lines.length) out.push({ label: alone, value: lines[j], nextLine: true, raw: alone + ' ' + lines[j] });
    }
  }
  return out;
}

const blank = (key: FieldKey): ListingField => ({ key, label: LABELS[key], value: null, confidence: null, source: '', notes: [] });

function inclusionOf(s: string): Inclusion {
  const t = s.toLowerCase();
  if (/\b(leased|lease|rented|rents|tenant)\b/.test(t) && !/\bowned\b/.test(t)) return 'leased';
  if (/not\s+(included|part)|excluded|additional|in addition|plus\b|on top|separate|extra|not in/.test(t)) return 'excluded';
  if (/included|incl\.|in (the )?(asking )?price|in sale|conveys|part of (the )?sale/.test(t)) return 'included';
  return 'unknown';
}

// ---------------------------------------------------------------- prose

const M = String.raw`(\$\s?\d[\d,]*(?:\.\d+)?\s?(?:thousand|million|mm|k|m)?\b)`;
const PROSE: { key: MoneyKey; confidence: Confidence; re: RegExp }[] = [
  { key: 'askingPrice', confidence: 'medium', re: new RegExp(String.raw`(?:asking(?:\s+price)?|priced\s+at|listed\s+(?:at|for)|offered\s+at|price\s+of)\s*(?:is|of|:)?\s*${M}`, 'i') },
  { key: 'revenue', confidence: 'low', re: new RegExp(String.raw`${M}\s+(?:in\s+)?(?:annual\s+|gross\s+|yearly\s+|total\s+)?(?:revenues?|sales|gross\s+receipts)`, 'i') },
  { key: 'revenue', confidence: 'low', re: new RegExp(String.raw`(?:annual|gross|yearly|total)\s+(?:revenues?|sales)\s+(?:of|is|are|was|were|at|:)?\s*(?:approximately\s+|about\s+|over\s+|roughly\s+)?${M}`, 'i') },
  { key: 'sde', confidence: 'low', re: new RegExp(String.raw`${M}\s+(?:in\s+|of\s+)?(?:annual\s+)?(?:sde|seller'?s?\s+discretionary\s+earnings|cash\s*flow|owner\s+benefit)`, 'i') },
  { key: 'sde', confidence: 'low', re: new RegExp(String.raw`(?:sde|discretionary\s+earnings|cash\s*flow|owner\s+benefit)\s+(?:of|is|are|was|at|:)\s*(?:approximately\s+|about\s+|roughly\s+)?${M}`, 'i') },
  { key: 'ebitda', confidence: 'low', re: new RegExp(String.raw`${M}\s+(?:in\s+|of\s+)?(?:adjusted\s+)?ebitda`, 'i') },
  { key: 'ebitda', confidence: 'low', re: new RegExp(String.raw`ebitda\s+(?:of|is|was|at|:)\s*(?:approximately\s+|about\s+)?${M}`, 'i') },
  { key: 'inventory', confidence: 'low', re: new RegExp(String.raw`inventory\s+(?:valued\s+at\s+|of\s+|is\s+|at\s+)?(?:approximately\s+|about\s+)?${M}`, 'i') },
  { key: 'inventory', confidence: 'low', re: new RegExp(String.raw`${M}\s+(?:in\s+|of\s+)inventory`, 'i') },
  { key: 'ffe', confidence: 'low', re: new RegExp(String.raw`${M}\s+(?:in\s+|of\s+)(?:ff&e|furniture|equipment)`, 'i') },
  { key: 'ffe', confidence: 'low', re: new RegExp(String.raw`(?:ff&e|equipment(?:\s+and\s+vehicles)?)\s+(?:are\s+|is\s+)?(?:valued\s+at\s+|of\s+|at\s+)?(?:approximately\s+|about\s+)?${M}`, 'i') },
  { key: 'realEstate', confidence: 'low', re: new RegExp(String.raw`real\s+estate\s+(?:valued\s+at\s+|appraised\s+at\s+|of\s+|is\s+|at\s+)?(?:approximately\s+|about\s+)?${M}`, 'i') },
];

const INDUSTRY_WORDS: [RegExp, string][] = [
  [/\b(hvac|heating and cooling|air conditioning|heating & cooling)\b/i, 'HVAC / home services'],
  [/\bplumb/i, 'Plumbing / home services'],
  [/\b(electrical contractor|electrician)\b/i, 'Electrical contractor'],
  [/\broof/i, 'Roofing contractor'],
  [/\b(landscap|lawn care|lawn maintenance)/i, 'Landscaping / lawn care'],
  [/\bpest control\b/i, 'Pest control'],
  [/\b(cleaning|janitorial|maid)\b/i, 'Commercial cleaning'],
  [/\bdental\b/i, 'Dental practice'],
  [/\b(veterinar|animal hospital)/i, 'Veterinary practice'],
  [/\b(laundromat|coin laundry|dry clean)/i, 'Laundromat / dry cleaning'],
  [/\b(auto repair|collision|body shop|auto body|mechanic)\b/i, 'Auto repair'],
  [/\b(car wash)\b/i, 'Car wash'],
  [/\b(restaurant|grill|pizzeria|bar and grill|cafe|bakery)\b/i, 'Restaurant'],
  [/\b(gym|fitness|yoga)\b/i, 'Fitness studio'],
  [/\b(insurance agency)\b/i, 'Insurance agency'],
  [/\b(accounting|bookkeeping|tax prep)/i, 'Accounting / tax practice'],
  [/\b(staffing)\b/i, 'Staffing agency'],
  [/\b(trucking|freight|logistics)\b/i, 'Trucking / logistics'],
  [/\b(daycare|child care|childcare)\b/i, 'Child care'],
  [/\b(e-?commerce|online store|amazon fba)\b/i, 'E-commerce'],
];

const STATE_RE = /\b([A-Z][a-zA-Z.]+(?:\s[A-Z][a-zA-Z.]+){0,2}),\s*(A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY])\b/;

export function extractListing(text: string, now = new Date()): ListingExtraction {
  const fields = Object.fromEntries(FIELD_ORDER.map((k) => [k, blank(k)])) as Record<FieldKey, ListingField>;
  const warnings: string[] = [];
  const t = text.replace(/\u00a0/g, ' ');
  const found = new Map<FieldKey, { value: number | string; source: string; confidence: Confidence; nextLine: boolean; extra: (number | string)[]; text: string }[]>();
  const add = (key: FieldKey, value: number | string, source: string, confidence: Confidence, nextLine: boolean, valueText: string) => {
    const list = found.get(key) ?? [];
    list.push({ value, source, confidence, nextLine, extra: [], text: valueText });
    found.set(key, list);
  };

  // 1. Labeled lines (and a label alone on a line with its value below).
  for (const p of pairs(t)) {
    const lab = matchLabel(p.label);
    if (!lab) continue;
    const key = lab.key;
    if (key === 'industry' || key === 'location') {
      const v = p.value.replace(/\s{2,}/g, ' ').slice(0, 80).trim();
      if (v && !/^(n\/a|none|not disclosed|undisclosed|tbd)$/i.test(v) && !/^\$/.test(v)) add(key, v, p.raw, lab.confidence, p.nextLine, v);
      continue;
    }
    if (key === 'established') {
      const y = p.value.match(/\b(19[0-9]{2}|20[0-4][0-9])\b/);
      if (y) add(key, parseInt(y[1], 10), p.raw, lab.confidence, p.nextLine, y[1]);
      continue;
    }
    const mk = key as MoneyKey;
    const ms = moneyIn(p.value);
    if (ms.length === 0) {
      if (mk === 'inventory' || mk === 'ffe' || mk === 'realEstate') {
        const inc = inclusionOf(p.value);
        if (inc !== 'unknown') add(mk, 0, p.raw, 'high', p.nextLine, p.value);
      }
      continue;
    }
    let conf = lab.confidence;
    const m0 = ms[0];
    // "$400,000 - $450,000" or "$400K to $450K": a range, not a figure.
    const range = ms.length > 1 && /^\s*(-|\u2013|\u2014|to)\s*$/i.test(p.value.slice(m0.index + m0.text.length, ms[1].index));
    if (range) conf = 'low';
    if (!m0.hasDollar && conf === 'high' && !/[\d,]{5,}/.test(m0.text)) conf = 'medium';
    add(mk, m0.value, p.raw, conf, p.nextLine, range ? m0.text + ' to ' + ms[1].text : p.value);
    if (range) found.get(mk)![found.get(mk)!.length - 1].extra.push('range');
  }

  // 2. Prose, for anything the labels did not give.
  const flat = t.replace(/\s+/g, ' ');
  for (const pr of PROSE) {
    if (found.has(pr.key)) continue;
    const m = flat.match(pr.re);
    if (!m) continue;
    const v = moneyValue(m[1]);
    if (v === null || v < 1000) continue;
    const start = Math.max(0, (m.index ?? 0) - 20);
    add(pr.key, v, flat.slice(start, (m.index ?? 0) + m[0].length + 40).trim(), pr.confidence, false, m[1]);
  }
  if (!found.has('established')) {
    const e = flat.match(/\b(?:established|founded|operating since|in business since|since)\s+(?:in\s+)?((?:19|20)\d{2})\b/i);
    if (e) add('established', parseInt(e[1], 10), e[0], 'medium', false, e[1]);
    else {
      const y = flat.match(/\b(\d{1,2})\+?\s+years?\s+in\s+business\b|\bover\s+(\d{1,2})\s+years\b/i);
      const n = y ? parseInt(y[1] ?? y[2], 10) : NaN;
      if (Number.isFinite(n) && n > 0 && n < 100) add('established', now.getFullYear() - n, y![0], 'low', false, String(n) + ' years');
    }
  }
  if (!found.has('location')) {
    const loc = flat.match(STATE_RE);
    if (loc) add('location', loc[0], loc[0], 'low', false, loc[0]);
  }
  if (!found.has('industry')) {
    const head = t.split(/\r?\n/).slice(0, 4).join(' ') + ' ' + flat.slice(0, 600);
    for (const [re, name] of INDUSTRY_WORDS) {
      const m = head.match(re);
      if (m) {
        add('industry', name, m[0], 'low', false, name);
        break;
      }
    }
  }

  // 3. Settle each field: first labeled hit wins; disagreement with another labeled hit lowers confidence and is noted.
  for (const key of FIELD_ORDER) {
    const list = found.get(key);
    if (!list || list.length === 0) continue;
    const first = list[0];
    const f = fields[key];
    f.value = first.value;
    f.confidence = first.confidence;
    f.source = first.source.slice(0, 160);
    const distinct = [...new Set(list.map((x) => x.value))];
    if (distinct.length > 1) {
      if (f.confidence === 'high') f.confidence = 'medium';
      f.notes.push('Also listed with other values (' + distinct.slice(1, 3).map((v) => (typeof v === 'number' ? '$' + v.toLocaleString('en-US') : v)).join(', ') + '). Check the one you want.');
    }
    if (first.extra.includes('range')) f.notes.push('The listing gives a range (' + first.text + '). The first figure is used; replace it if you know better.');
    if (first.nextLine && f.confidence === 'high') f.notes.push('Value read from the line below its label.');
    if (key === 'inventory' || key === 'ffe' || key === 'realEstate') {
      f.inclusion = inclusionOf(first.text + ' ' + first.source);
      if (first.value === 0) f.value = null;
      if (f.inclusion === 'leased' && key === 'realEstate') f.value = null;
    }
  }

  // 4. Title: an explicit label, otherwise the first line that reads like a headline.
  const nameLabel = pairs(t).find((p) => /^(business name|listing title|title|headline|company name|business)$/i.test(p.label.replace(/\(.*?\)/g, '').trim()));
  if (nameLabel) {
    fields.name.value = nameLabel.value.slice(0, 90);
    fields.name.confidence = 'high';
    fields.name.source = nameLabel.raw;
  } else {
    const title = t.split(/\r?\n/).map((s) => s.trim()).find((s) => s.length > 6 && s.length < 110 && !/[:$]/.test(s) && !/^(listing|ad|id)\s*#?/i.test(s) && !MONEY_RE.test(s));
    MONEY_RE.lastIndex = 0;
    if (title) {
      fields.name.value = title.replace(/[\s\u2022*#-]+$/, '');
      fields.name.confidence = 'low';
      fields.name.source = title;
      fields.name.notes.push('Taken from the first line of the text. Rename it if it is a headline.');
    }
  }

  // 5. Sanity checks.
  const v = (k: MoneyKey) => (typeof fields[k].value === 'number' ? (fields[k].value as number) : null);
  const ask = v('askingPrice');
  const rev = v('revenue');
  const sde = v('sde');
  const ebitda = v('ebitda');
  const lower = (k: FieldKey) => {
    if (fields[k].confidence === 'high') fields[k].confidence = 'medium';
    else if (fields[k].confidence === 'medium') fields[k].confidence = 'low';
  };
  if (rev !== null && sde !== null && sde > rev) {
    warnings.push('Cash flow (SDE) is larger than revenue. One of the two is probably misread.');
    lower('sde');
    lower('revenue');
    fields.sde.notes.push('Larger than revenue.');
  }
  if (sde !== null && ebitda !== null && ebitda > sde * 1.001) {
    warnings.push('EBITDA is larger than SDE, which is unusual (SDE normally adds the owner\'s pay on top of EBITDA).');
    lower('ebitda');
    fields.ebitda.notes.push('Larger than SDE.');
  }
  if (rev !== null && sde !== null && sde / rev > 0.6 && sde <= rev) warnings.push('Cash flow is more than 60% of revenue. Check both figures.');
  const earn = sde ?? ebitda;
  if (ask !== null && earn !== null && earn > 0) {
    const mult = ask / earn;
    if (mult < 0.5 || mult > 8) {
      warnings.push('The asking price is ' + mult.toFixed(1) + 'x ' + (sde !== null ? 'SDE' : 'EBITDA') + ', outside the usual range for small businesses. Check the price and the earnings.');
      lower('askingPrice');
    }
  }
  if (ask !== null && ask < 5_000) lower('askingPrice');
  if (fields.realEstate.inclusion === 'included' && v('realEstate') !== null) warnings.push('Real estate appears to be included in the asking price. The model values the business, so consider pricing the property separately and checking rent.');
  if (fields.inventory.inclusion === 'excluded' && v('inventory') !== null) warnings.push('Inventory looks like it is on top of the asking price. Add it to the working capital in the model.');
  if (fields.ffe.inclusion === 'excluded' && v('ffe') !== null) warnings.push('FF&E looks like it is not included in the asking price.');
  if (sde === null && ebitda !== null) warnings.push('Only EBITDA was found. The listing figure is used as earnings and the operator salary is set to zero; add an owner salary if EBITDA is before owner pay.');
  return { fields, warnings };
}

// ---------------------------------------------------------------- deal

export interface ListingValues {
  name: string;
  askingPrice: number | null;
  revenue: number | null;
  sde: number | null;
  ebitda: number | null;
  inventory: number | null;
  inventoryIncluded: boolean;
  ffe: number | null;
  ffeIncluded: boolean;
  realEstate: number | null;
  industry: string;
  location: string;
  established: number | null;
}

export function valuesOf(x: ListingExtraction): ListingValues {
  const n = (k: MoneyKey) => (typeof x.fields[k].value === 'number' ? (x.fields[k].value as number) : null);
  const s = (k: TextKey) => (typeof x.fields[k].value === 'string' ? (x.fields[k].value as string) : '');
  return {
    name: s('name'),
    askingPrice: n('askingPrice'),
    revenue: n('revenue'),
    sde: n('sde'),
    ebitda: n('ebitda'),
    inventory: n('inventory'),
    inventoryIncluded: x.fields.inventory.inclusion !== 'excluded',
    ffe: n('ffe'),
    ffeIncluded: x.fields.ffe.inclusion !== 'excluded',
    realEstate: n('realEstate'),
    industry: s('industry'),
    location: s('location'),
    established: typeof x.fields.established.value === 'number' ? (x.fields.established.value as number) : null,
  };
}

/** What the review screen needs before it can create a deal. */
export function missingForDeal(v: ListingValues): string[] {
  const out: string[] = [];
  if (!v.askingPrice || v.askingPrice <= 0) out.push('asking price');
  if (!v.revenue || v.revenue <= 0) out.push('revenue');
  if (!(v.sde && v.sde > 0) && !(v.ebitda && v.ebitda > 0)) out.push('SDE (cash flow) or EBITDA');
  return out;
}

/**
 * A new deal from the reviewed values. SDE and EBITDA together become reported EBITDA plus one addback for the difference
 * (owner pay and perks); SDE alone is taken as earnings with no addbacks; EBITDA alone is taken as earnings with a zero
 * operator salary. Inventory and FF&E that the listing says are in the price seed the purchase-price allocation.
 */
export function dealFromListing(v: ListingValues, now = new Date()): DealInputs {
  const price = Math.max(0, v.askingPrice ?? 0);
  const d: DealInputs = {
    ...DEFAULT_INPUTS,
    name: v.name.trim() || (v.industry.trim() ? v.industry.trim() + ' acquisition' : 'Listing import'),
    industry: v.industry.trim(),
    location: v.location.trim(),
    askingPrice: price,
    purchasePrice: price,
    revenue: Math.max(0, v.revenue ?? 0),
    isExample: false,
    exampleNote: '',
    addbacks: [],
  };
  if (v.sde && v.ebitda && v.sde > v.ebitda) {
    d.reportedEarnings = v.ebitda;
    d.addbacks = [{ label: 'Owner compensation & perks (SDE minus EBITDA per listing)', amount: v.sde - v.ebitda }];
  } else if (v.sde) {
    d.reportedEarnings = v.sde;
  } else if (v.ebitda) {
    d.reportedEarnings = v.ebitda;
    d.operatorSalary = 0;
  }
  if (v.established) d.yearsInBusiness = Math.max(0, Math.min(150, now.getFullYear() - v.established));
  if (v.inventory && v.inventoryIncluded && v.inventory < price) d.ppaInventory = v.inventory;
  if (v.ffe && v.ffeIncluded && v.ffe + d.ppaInventory < price) d.ppaEquipment = v.ffe;
  return d;
}
