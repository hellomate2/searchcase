import { describe, expect, it } from 'vitest';
import { SAMPLES, runModel } from '../src/model';
import { bestIndex, compareDeals, METRICS, positionScores } from '../src/model/compare';
import { buildChecklist, checklistCsv, emptyChecklist, progress, allItems } from '../src/model/checklist';
import { buildLoi, defaultLoiTerms, loiText, sanitizeLoiTerms } from '../src/model/loi';
import { dueStatus, makeBundle, mergeById, moveCard, parseBundle, sanitizeCard, shiftStage, stageCounts, type PipelineCard } from '../src/model/pipeline';
import { dealKey, sanitizeSaved } from '../src/model/storage';
import { encodeDeal } from '../src/model/share';

const S = Object.fromEntries(SAMPLES.map((s) => [s.id, s.inputs]));

describe('compare', () => {
  it('position scores rank best first, average ties and put missing values last', () => {
    expect(positionScores([3, 1, 2], 'high')).toEqual([1, 0, 0.5]);
    expect(positionScores([3, 1, 2], 'low')).toEqual([0, 1, 0.5]);
    expect(positionScores([1, 1, null], 'high')).toEqual([0.75, 0.75, 0]);
    expect(positionScores([5], 'high')).toEqual([1]);
  });

  it('ranks deals with a 0-100 score and unique ranks', () => {
    const rows = compareDeals(SAMPLES.map((s) => ({ id: s.id, name: s.title, inputs: s.inputs })), 300);
    expect(rows.map((r) => r.rank)).toEqual([1, 2, 3, 4]);
    for (let k = 1; k < rows.length; k++) expect(rows[k - 1].score).toBeGreaterThanOrEqual(rows[k].score);
    for (const r of rows) expect(r.score >= 0 && r.score <= 100).toBe(true);
  });

  it('a strictly better deal ranks first', () => {
    const good = { ...S.hvac, purchasePrice: S.hvac.purchasePrice * 0.8, name: 'cheap' };
    const bad = { ...S.hvac, purchasePrice: S.hvac.purchasePrice * 1.3, name: 'pricey' };
    const rows = compareDeals([{ id: 'b', name: 'pricey', inputs: bad }, { id: 'g', name: 'cheap', inputs: good }], 300);
    expect(rows[0].id).toBe('g');
    expect(rows[0].score).toBeGreaterThan(rows[1].score);
    const irr = METRICS.find((m) => m.key === 'irr')!;
    expect(bestIndex(rows, irr)).toBe(0);
  });

  it('bestIndex returns -1 on ties', () => {
    const rows = compareDeals([{ id: 'a', name: 'a', inputs: S.hvac }, { id: 'b', name: 'b', inputs: S.hvac }], 200);
    expect(bestIndex(rows, METRICS.find((m) => m.key === 'irr')!)).toBe(-1);
    expect(rows[0].score).toBe(rows[1].score);
  });
});

describe('pipeline', () => {
  const card = (over: Partial<PipelineCard> = {}): PipelineCard => ({ id: 'a', name: 'Deal A', stage: 'sourced', notes: '', nextStep: '', nextDate: '', broker: '', passReason: '', createdAt: 1, updatedAt: 1, ...over });

  it('moves and shifts stages within bounds', () => {
    const cards = moveCard([card(), card({ id: 'b' })], 'a', 'loi', 5);
    expect(cards[0].stage).toBe('loi');
    expect(cards[0].updatedAt).toBe(5);
    expect(cards[1].stage).toBe('sourced');
    expect(shiftStage('sourced', -1)).toBe('sourced');
    expect(shiftStage('sourced', 1)).toBe('nda');
    expect(shiftStage('dead', 1)).toBe('dead');
    expect(stageCounts(cards).loi).toBe(1);
  });

  it('due status', () => {
    expect(dueStatus('2026-12-11', '2026-12-12')).toBe('overdue');
    expect(dueStatus('2026-12-12', '2026-12-12')).toBe('today');
    expect(dueStatus('2026-12-19', '2026-12-12')).toBe('soon');
    expect(dueStatus('2026-12-20', '2026-12-12')).toBe('later');
    expect(dueStatus('', '2026-12-12')).toBe(null);
    expect(dueStatus('12/20/2026', '2026-12-12')).toBe(null);
  });

  it('sanitizes untrusted cards', () => {
    expect(sanitizeCard(null)).toBe(null);
    expect(sanitizeCard({ id: 'x' })).toBe(null);
    const c = sanitizeCard({ id: 'x', name: 'N', stage: 'bogus', nextDate: 'tomorrow', notes: 5, snapshot: { price: 'a', irr: 0.2 }, extra: '<script>' })!;
    expect(c.stage).toBe('sourced');
    expect(c.nextDate).toBe('');
    expect(c.notes).toBe('');
    expect(c.snapshot).toEqual({ price: 0, irr: 0.2, dscr: null, industry: '' });
    expect('extra' in c).toBe(false);
  });

  it('round-trips a bundle and rejects junk', () => {
    const saved = [{ id: 's1', name: 'HVAC', savedAt: 3, code: encodeDeal(S.hvac) }];
    const b = makeBundle([card({ savedId: 's1', nextDate: '2027-01-05', stage: 'ioi' })], saved, { hvac: { items: { 'fin-qoe': { status: 'done', note: 'ok' } }, custom: [] } }, new Date('2026-12-12T00:00:00Z'));
    const p = parseBundle(JSON.stringify(b));
    expect(p.ok).toBe(true);
    if (p.ok) expect(p.bundle).toEqual(b);
    expect(parseBundle('nope').ok).toBe(false);
    expect(parseBundle('{"app":"other"}').ok).toBe(false);
    expect(parseBundle('{"app":"searchcase","version":2}').ok).toBe(false);
    const bare = parseBundle(JSON.stringify([card()]));
    expect(bare.ok && bare.bundle.pipeline.length).toBe(1);
  });

  it('merges by id, incoming wins', () => {
    const m = mergeById([card({ id: 'a', name: 'old' }), card({ id: 'b' })], [card({ id: 'a', name: 'new' }), card({ id: 'c' })]);
    expect(m.map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect(m[0].name).toBe('new');
  });

  it('saved deals and keys', () => {
    expect(sanitizeSaved([{ id: 'a', code: 'x', name: 'A', savedAt: 1 }, { id: 3 }, null])).toHaveLength(1);
    expect(dealKey('Example: Residential HVAC!')).toBe('example-residential-hvac');
    expect(dealKey('')).toBe('untitled');
  });
});

describe('checklist', () => {
  it('builds deal-specific items with stable, unique ids', () => {
    const items = buildChecklist(runModel(S.dental));
    const ids = items.map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('cust-top'); // 38% top payer
    expect(ids).toContain('legal-cpom'); // healthcare
    expect(ids).toContain('sba-1919');
    expect(items.filter((x) => x.fromModel).length).toBeGreaterThan(3);
    const again = buildChecklist(runModel({ ...S.dental, purchasePrice: S.dental.purchasePrice + 1 })).map((x) => x.id);
    expect(again).toEqual(ids);
  });

  it('flags an SBA earnout and skips SBA forms for conventional debt', () => {
    const sbaEarn = buildChecklist(runModel({ ...S.hvac, earnoutAmount: 100000 })).map((x) => x.id);
    expect(sbaEarn).toContain('sba-earnout');
    const conv = buildChecklist(runModel(S.b2b)).map((x) => x.id);
    expect(conv).not.toContain('sba-1919');
    expect(conv).toContain('conv-package');
  });

  it('progress ignores N/A and CSV escapes formulas', () => {
    const items = buildChecklist(runModel(S.hvac));
    const st = emptyChecklist();
    st.items[items[0].id] = { status: 'done', note: '=HYPERLINK("x")' };
    st.items[items[1].id] = { status: 'na', note: '' };
    st.custom.push({ id: 'c1', group: 'My items', text: 'Call, "landlord"' });
    const all = allItems(items, st);
    const p = progress(all, st);
    expect(p.total).toBe(all.length - 1);
    expect(p.done).toBe(1);
    const csv = checklistCsv(all, st);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain('"Call, ""landlord"""');
    expect(csv.split('\r\n').length).toBe(all.length + 2);
  });
});

describe('LOI', () => {
  const today = '2026-12-12';
  it('fills terms from the model', () => {
    const m = runModel(S.hvac);
    const t = { ...defaultLoiTerms(today), buyerName: 'Jane Buyer', sellerName: 'Sam Seller', companyName: 'Cool Air LLC', governingState: 'California' };
    const d = buildLoi(m, t);
    const txt = loiText(d);
    expect(txt).toContain('$1,950,000');
    expect(txt).toContain('Cool Air LLC');
    expect(txt).toContain('SBA 7(a) loan');
    expect(txt).toContain('full standby');
    expect(txt).toContain('sixty (60) days');
    expect(txt).toContain('not legal');
    expect(txt).toContain('State of California');
    expect(d.warnings.some((w) => w.includes('illustrative'))).toBe(true);
    // Seller note amount and cash at close add up to the price.
    expect(txt).toContain('$' + Math.round(m.su.sellerNote).toLocaleString('en-US'));
    expect(txt).toContain('$' + Math.round(1950000 - m.su.sellerNote).toLocaleString('en-US'));
  });

  it('drops an earnout on SBA deals with a warning, keeps it on conventional deals', () => {
    const sba = buildLoi(runModel({ ...S.hvac, earnoutAmount: 200000 }), defaultLoiTerms(today));
    expect(loiText(sba)).not.toMatch(/Earnout/);
    expect(sba.warnings.join(' ')).toMatch(/prohibit/);
    const conv = buildLoi(runModel(S.b2b), defaultLoiTerms(today));
    expect(loiText(conv)).toMatch(/Earnout, in addition to the Purchase Price: up to \$500,000/);
  });

  it('caps SBA transition at 24 months and leaves placeholders when names are blank', () => {
    const d = buildLoi(runModel({ ...S.hvac, sellerTransitionMonths: 36 }), defaultLoiTerms(today));
    const txt = loiText(d);
    expect(txt).toContain('consultant for 24 months');
    expect(txt).toContain('[Seller name]');
    expect(d.warnings.join(' ')).toMatch(/24 months/);
  });

  it('spells out periods', async () => {
    const { numberWords } = await import('../src/model/loi');
    expect(numberWords(7)).toBe('seven');
    expect(numberWords(45)).toBe('forty-five');
    expect(numberWords(120)).toBe('one hundred twenty');
    expect(numberWords(100)).toBe('one hundred');
    expect(numberWords(0)).toBe('zero');
  });

  it('sanitizes stored terms', () => {
    const t = sanitizeLoiTerms({ exclusivityDays: 9999, structure: 'weird', date: 'x', buyerName: 42 }, today);
    expect(t.exclusivityDays).toBe(365);
    expect(t.structure).toBe('asset');
    expect(t.date).toBe(''); // an invalid date is dropped, never replaced with today's
    expect(t.buyerName).toBe('');
  });
});
