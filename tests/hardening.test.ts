import { describe, expect, it } from 'vitest';
import LZString from 'lz-string';
import * as M from '../src/model';
import { buildChecklist } from '../src/model/checklist';
import { buildLoi, defaultLoiTerms, loiText } from '../src/model/loi';
import { makeBundle, parseBundle, sanitizeChecklists, type PipelineCard } from '../src/model/pipeline';
import { consultingByYear, negotiate, sellerNoteFlows, STATE_PRESETS, structureComparison } from '../src/model/seller';
import { maxPriceForDscr } from '../src/model/solver';

// One regression test per bug found in the Phase 5 adversarial pass.
const base = M.SAMPLES[0].inputs;
const link = (o: unknown) => LZString.compressToEncodedURIComponent(JSON.stringify(o));
const JUNK = /NaN|Infinity|undefined|\[object/;

function finite(x: unknown, path = 'root', out: string[] = [], depth = 0): string[] {
  if (depth > 6) return out;
  if (typeof x === 'number' && !Number.isFinite(x)) out.push(path);
  else if (typeof x === 'string' && JUNK.test(x)) out.push(path + ': ' + x.slice(0, 50));
  else if (Array.isArray(x)) x.slice(0, 40).forEach((v, k) => finite(v, path + '[' + k + ']', out, depth + 1));
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) finite(v, path + '.' + k, out, depth + 1);
  return out;
}

describe('hostile share links', () => {
  it('huge seller-note standby / term / consulting months no longer run out of memory', () => {
    const d = M.decodeDeal(link({ ...base, sellerNoteStandbyYears: 1e9, sellerNoteTermYears: 1e12, consultingMonths: 1e15, consultingTotal: 100_000 }))!;
    expect(d.sellerNoteStandbyYears).toBeLessThanOrEqual(30);
    expect(d.sellerNoteTermYears).toBeLessThanOrEqual(30);
    expect(d.consultingMonths).toBeLessThanOrEqual(60);
    // The raw helpers clamp too, even if called with un-normalized inputs.
    expect(sellerNoteFlows({ ...base, sellerNoteStandbyYears: 1e9, sellerNoteTermYears: 1e12 } as M.DealInputs).length).toBeLessThan(100);
    expect(consultingByYear({ ...base, consultingMonths: 1e15, consultingTotal: 1 } as M.DealInputs).length).toBeLessThan(100);
  });

  it('1e308, NaN-like strings and negatives give finite outputs and no NaN text', () => {
    const hostile = [
      { purchasePrice: 1e308, revenue: 1e308, reportedEarnings: -1e308, holdYears: 1e9, exitMultiple: 1e300 },
      { purchasePrice: 'NaN', revenue: null, equityPct: -3, primeRate: -1, seniorType: 'payday', taxStructure: {} },
      { equityPct: 5, sellerNotePct: 3, addbackHaircut: 9, revenueGrowth: 50, marginChange: 3, topCustomerPct: 40 },
    ];
    for (const h of hostile) {
      const d = M.decodeDeal(link({ ...base, ...h }))!;
      expect(d).not.toBeNull();
      const m = M.runModel(d);
      const today = '2026-12-12';
      expect(finite({ su: m.su, years: m.years, returns: m.returns, irr: m.headlineIrr, dscr: m.minDscr, h: m.historicalDscr })).toEqual([]);
      expect(finite(M.redFlags(m).map((f) => f.title + ' ' + f.detail))).toEqual([]);
      expect(finite(buildChecklist(m).map((c) => c.text + ' ' + (c.why ?? '')))).toEqual([]);
      expect(finite(loiText(buildLoi(m, defaultLoiTerms(today))))).toEqual([]);
      expect(finite(structureComparison(d))).toEqual([]);
    }
  });

  it('runModel normalizes raw (non-decoded) inputs too', () => {
    const m = M.runModel({ ...base, purchasePrice: Number.NaN, holdYears: 1e6 } as M.DealInputs);
    expect(Number.isFinite(m.su.totalUses)).toBe(true);
    expect(m.years.length).toBeLessThanOrEqual(10);
  });

  it('rejects non-string, empty, array and oversized links', () => {
    expect(M.decodeDeal('')).toBeNull();
    expect(M.decodeDeal(link([1, 2]))).toBeNull();
    expect(M.decodeDeal(link(null))).toBeNull();
    expect(M.decodeDeal('%%%')).toBeNull();
    expect(M.decodeDeal('x'.repeat(200_001))).toBeNull();
    expect(M.decodeDeal(42 as unknown as string)).toBeNull();
  });
});

describe('finance math', () => {
  it('pmt stays finite and correct for denormal / tiny rates (property-test finding)', () => {
    for (const r of [5e-324, 1e-300, 1e-13, 1e-9]) {
      const p = M.pmt(r, 2, 1000);
      expect(Number.isFinite(p)).toBe(true);
      expect(p).toBeCloseTo(500, 3);
    }
  });
});

describe('imports', () => {
  it('a __proto__ checklist key cannot replace the prototype', () => {
    const raw = JSON.parse('{"__proto__":{"items":{"a":{"status":"done"}}},"deal1":{"items":{"__proto__":{"status":"done"},"x":{"status":"done"}}}}');
    const s = sanitizeChecklists(raw);
    expect(Object.getPrototypeOf(s)).toBe(Object.prototype);
    expect(Object.keys(s)).toEqual(['deal1']);
    expect(Object.prototype.hasOwnProperty.call(s.deal1.items, '__proto__')).toBe(false);
  });

  it('corrupt and foreign JSON is rejected with a message', () => {
    for (const t of ['', '{', '{"app":"other"}', 'null', '42', '{"app":"searchcase","version":99}']) {
      const r = parseBundle(t);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.length).toBeGreaterThan(5);
    }
  });

  it('a bare array of cards is accepted (documented shortcut) and sanitized', () => {
    const r = parseBundle('[{"id":"a","name":"A","stage":"__proto__"}, 5, null]');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.bundle.pipeline.every((c) => c.stage !== ('__proto__' as string))).toBe(true);
  });

  it('100 pipeline cards round-trip through export and import', () => {
    const cards: PipelineCard[] = Array.from({ length: 100 }, (_, k) => ({ id: 'c' + k, name: 'Deal ' + k, stage: 'sourced', notes: '', nextStep: '', nextDate: '', broker: '', createdAt: k, updatedAt: k }));
    const r = parseBundle(JSON.stringify(makeBundle(cards, [], {})));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.bundle.pipeline.map((c) => c.id)).toEqual(cards.map((c) => c.id));
  });

  it('QoE: >200 P&L lines throws a clear error; scientific notation parses; >1e11 is rejected', () => {
    const rows = [['Line item', 'FY2024', 'FY2025'], ...Array.from({ length: 250 }, (_, k) => ['Item ' + k, '1', '2'])];
    expect(() => M.tableToFinancials(rows)).toThrow(/200/);
    expect(M.parseAmount('1.5e6')).toBe(1_500_000);
    expect(M.parseAmount('2E3')).toBe(2000);
    expect(M.parseAmount('1e12')).toBeNull();
    expect(M.parseAmount('1e308')).toBeNull();
  });
});

describe('consistency between tabs', () => {
  it('structure comparison rows all deliver the same total consideration', () => {
    const i = { ...base, consultingTotal: 120_000, consultingMonths: 12 };
    const T = i.purchasePrice + i.consultingTotal;
    for (const r of structureComparison(i).filter((r) => !r.id.startsWith('model'))) expect(r.price + r.consulting).toBeCloseTo(T, 0);
  });

  it('historical DSCR subtracts year-1 consulting and drives flags, checklist and the price solver', () => {
    const i: M.DealInputs = { ...base, seniorType: 'sba', consultingTotal: 150_000, consultingMonths: 12 };
    const m = M.runModel(i);
    expect(m.historicalDscr).toBeCloseTo((m.adjEbitda - m.years[0].consulting) / m.years[0].debtService, 9);
    const s = maxPriceForDscr(i);
    if (s.price !== null && !s.atCeiling) {
      expect(M.runModel({ ...i, purchasePrice: s.price }).historicalDscr!).toBeGreaterThanOrEqual(1.25 - 1e-9);
      expect(M.runModel({ ...i, purchasePrice: s.price + 5000 }).historicalDscr!).toBeLessThan(1.25 + 0.01);
    }
  });

  it('negotiation never recommends an SBA combo that fails historical DSCR', () => {
    const i: M.DealInputs = { ...base, seniorType: 'sba', consultingTotal: 100_000, consultingMonths: 12 };
    const r = negotiate(i, { minIrr: 0, minDscr: 1.25 });
    for (const c of r.feasible) {
      const m = M.runModel({ ...i, purchasePrice: c.price, sellerNotePct: c.notePct, consultingTotal: Math.round(c.total * c.consultPct), taxStructure: c.structure });
      expect(m.historicalDscr === null || m.historicalDscr >= 1.25 - 1e-9).toBe(true);
    }
  });

  it('LOI includes consulting, the NWC peg, the PPA and a structure-mismatch warning', () => {
    const nwc = M.exampleNwc();
    const i: M.DealInputs = { ...base, seniorType: 'sba', consultingTotal: 90_000, consultingMonths: 36, nwc, taxStructure: 'asset', ppaInventory: 50_000, ppaEquipment: 200_000, ppaNonCompete: 25_000 };
    const t = { ...defaultLoiTerms('2026-12-12'), structure: 'asset' as const };
    const doc = buildLoi(M.runModel(i), t);
    const text = loiText(doc);
    expect(text).toMatch(/Consulting agreement[^.]*over 24 months/);
    expect(text).toContain('peg');
    expect(text).toContain('$' + Math.round(M.nwcSummary(nwc, i.revenue).peg).toLocaleString('en-US'));
    expect(text).toContain('Form 8594');
    expect(JSON.stringify(doc)).toContain('caps seller consulting at 24 months');
    const stock = buildLoi(M.runModel(i), { ...t, structure: 'stock' });
    expect(JSON.stringify(stock)).toContain('but the Structure tab models an asset purchase');
  });

  it('QoE flag and checklist item appear at a price of $3M or more (SOP App. 15 C.1.iv)', () => {
    const hi = M.runModel({ ...base, seniorType: 'sba', purchasePrice: 3_000_000 });
    const lo = M.runModel({ ...base, seniorType: 'sba', purchasePrice: 2_999_000 });
    expect(M.redFlags(hi).some((f) => f.id === 'sba-qoe')).toBe(true);
    expect(M.redFlags(lo).some((f) => f.id === 'sba-qoe')).toBe(false);
    expect(buildChecklist(hi).some((c) => c.id === 'sba-qoe')).toBe(true);
  });

  it('California presets separate the 12.3% bracket from the 1% BHST', () => {
    expect(STATE_PRESETS.find((s) => s.id === 'ca')!.rate).toBeCloseTo(0.133);
    expect(STATE_PRESETS.find((s) => s.id === 'ca-12')!.rate).toBeCloseTo(0.123);
  });
});
