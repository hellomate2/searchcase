import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runModel } from '../src/model';
import { dealFromListing, extractListing, missingForDeal, moneyValue, valuesOf, type FieldKey } from '../src/model/listingImport';

const fx = JSON.parse(readFileSync('tests/fixtures/listings.json', 'utf8')) as { _label: string; listings: { id: string; style: string; text: string; expected: Record<string, any> }[] };
const NOW = new Date('2026-12-12T12:00:00Z');

describe('listing import: fixtures are invented and labeled', () => {
  it('says so', () => {
    expect(fx._label).toMatch(/INVENTED/);
    expect(fx.listings.length).toBeGreaterThanOrEqual(8);
  });
});

describe('listing import: money formats', () => {
  it('reads the formats brokers use', () => {
    expect(moneyValue('$1.2M')).toBe(1_200_000);
    expect(moneyValue('$850K')).toBe(850_000);
    expect(moneyValue('1,250,000')).toBe(1_250_000);
    expect(moneyValue('2.5 million')).toBe(2_500_000);
    expect(moneyValue('$4.2MM')).toBe(4_200_000);
    expect(moneyValue('$3.1 Million')).toBe(3_100_000);
  });
});

describe('listing import: extraction from typical formats', () => {
  for (const l of fx.listings) {
    it(l.id + ' (' + l.style + ')', () => {
      const x = extractListing(l.text, NOW);
      const e = l.expected;
      if (e.none) {
        for (const k of Object.keys(x.fields) as FieldKey[]) if (k !== 'name') expect(x.fields[k].value, k).toBeNull();
        expect(missingForDeal(valuesOf(x))).toHaveLength(3);
        return;
      }
      for (const k of ['askingPrice', 'revenue', 'sde', 'ebitda', 'inventory', 'ffe', 'realEstate', 'industry', 'location', 'established', 'name'] as const) {
        if (k in e) expect(x.fields[k].value, k).toBe(e[k]);
      }
      for (const [k, c] of Object.entries(e.confidence ?? {})) expect(x.fields[k as FieldKey].confidence, 'confidence of ' + k).toBe(c);
      if (e.realEstateInclusion) expect(x.fields.realEstate.inclusion).toBe(e.realEstateInclusion);
      if (e.inventoryInclusion) expect(x.fields.inventory.inclusion).toBe(e.inventoryInclusion);
      for (const w of e.warnings ?? []) expect(x.warnings.join(' ')).toContain(w);
    });
  }

  it('does not mistake a multiple, a percentage or a year for money', () => {
    const x = extractListing('Asking Price: $500,000\nPrice / cash flow: 3.4x\nRevenue growth: 12%\nEstablished: 2011\nCash Flow: $150,000', NOW);
    expect(x.fields.askingPrice.value).toBe(500_000);
    expect(x.fields.sde.value).toBe(150_000);
    expect(x.fields.revenue.value).toBeNull();
  });

  it('flags a range, a repeated label and a suspicious multiple, and lowers the confidence', () => {
    const x = extractListing(fx.listings.find((l) => l.id === 'messy')!.text, NOW);
    expect(x.fields.sde.notes.join(' ')).toMatch(/range/i);
    expect(x.fields.revenue.notes.join(' ')).toMatch(/Also listed with other values/);
    const y = extractListing('Asking Price: $4,000,000\nCash Flow: $100,000\nRevenue: $900,000', NOW);
    expect(y.warnings.join(' ')).toMatch(/40\.0x SDE/);
    expect(y.fields.askingPrice.confidence).toBe('medium');
  });

  it('is deterministic and never invents a field that is not in the text', () => {
    const t = fx.listings[0].text;
    expect(JSON.stringify(extractListing(t, NOW))).toBe(JSON.stringify(extractListing(t, NOW)));
    const x = extractListing('Asking Price: $700,000', NOW);
    expect(x.fields.askingPrice.value).toBe(700_000);
    for (const k of ['revenue', 'sde', 'ebitda', 'inventory', 'ffe', 'realEstate', 'established'] as const) expect(x.fields[k].value, k).toBeNull();
    expect(missingForDeal(valuesOf(x))).toEqual(['revenue', 'SDE (cash flow) or EBITDA']);
  });

  it('handles hostile input without throwing', () => {
    for (const t of ['', '\n\n', '$'.repeat(5000), 'Asking Price: ' + '9'.repeat(400), ':::::', 'a'.repeat(100_000), '<script>alert(1)</script>\nAsking Price: $1,000,000']) {
      expect(() => extractListing(t, NOW)).not.toThrow();
    }
  });
});

describe('listing import: creating the deal', () => {
  it('SDE and EBITDA become reported EBITDA plus one addback, and the model runs', () => {
    const v = valuesOf(extractListing(fx.listings.find((l) => l.id === 'bbs-nextline')!.text, NOW));
    expect(missingForDeal(v)).toEqual([]);
    const d = dealFromListing(v, NOW);
    expect(d.isExample).toBe(false);
    expect(d.askingPrice).toBe(1_450_000);
    expect(d.purchasePrice).toBe(1_450_000);
    expect(d.revenue).toBe(2_300_000);
    expect(d.reportedEarnings).toBe(360_000);
    expect(d.addbacks).toEqual([{ label: 'Owner compensation & perks (SDE minus EBITDA per listing)', amount: 95_000 }]);
    expect(d.yearsInBusiness).toBe(17);
    expect(d.ppaInventory).toBe(12_000);
    expect(d.ppaEquipment).toBe(85_000);
    const m = runModel(d);
    expect(m.sde).toBeCloseTo(455_000, 0);
    expect(m.su.totalUses).toBeGreaterThan(1_450_000);
  });

  it('SDE alone is taken as earnings; EBITDA alone zeroes the operator salary; excluded assets do not seed the allocation', () => {
    const sdeOnly = dealFromListing(valuesOf(extractListing(fx.listings.find((l) => l.id === 'tab-table')!.text, NOW)), NOW);
    expect(sdeOnly.reportedEarnings).toBe(410_000);
    expect(sdeOnly.addbacks).toEqual([]);
    expect(sdeOnly.ppaEquipment).toBe(310_000);
    const ebitdaOnly = dealFromListing({ ...valuesOf(extractListing('Asking Price: $900,000\nRevenue: $1,800,000\nEBITDA: $300,000', NOW)) }, NOW);
    expect(ebitdaOnly.reportedEarnings).toBe(300_000);
    expect(ebitdaOnly.operatorSalary).toBe(0);
    const excluded = dealFromListing(valuesOf(extractListing(fx.listings.find((l) => l.id === 'inline-colon')!.text, NOW)), NOW);
    expect(excluded.ppaInventory).toBe(0);
    expect(excluded.ppaEquipment).toBe(240_000);
  });

  it('user edits flow into the deal and a missing price blocks creation', () => {
    const v = valuesOf(extractListing(fx.listings.find((l) => l.id === 'prose-teaser')!.text, NOW));
    const edited = { ...v, askingPrice: 1_800_000, name: 'My HVAC target' };
    const d = dealFromListing(edited, NOW);
    expect(d.name).toBe('My HVAC target');
    expect(d.purchasePrice).toBe(1_800_000);
    expect(missingForDeal({ ...v, askingPrice: null })).toEqual(['asking price']);
  });
});
