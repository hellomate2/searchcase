import LZString from 'lz-string';
import { describe, expect, it } from 'vitest';
import { SAMPLES } from '../src/model';
import { CASES } from '../src/model/cases';
import { DEFAULT_INPUTS } from '../src/model/defaults';
import { normalizeInputs } from '../src/model/limits';
import { EXAMPLE_FIGURES } from '../src/model/loanPackage';
import { decodeDeal, encodeDeal } from '../src/model/share';

const all = [...SAMPLES.map((s) => s.inputs), ...CASES.flatMap((c) => c.variants.map((v) => v.inputs))];

describe('share links (phase 12)', () => {
  it('round-trips every example and case study exactly', () => {
    for (const i of all) {
      const back = decodeDeal(encodeDeal(i))!;
      expect(back).toEqual({ ...normalizeInputs(i), financials: i.financials ?? null, nwc: i.nwc ?? null, own: i.own ?? null });
      expect(encodeDeal(back)).toBe(encodeDeal(i));
    }
  });
  it('a link carries deal inputs only: no guarantor field exists in a deal', () => {
    const dealKeys = new Set(Object.keys(DEFAULT_INPUTS));
    // name and taxRate share a key with deal fields (the deal name, the business tax rate) but hold deal values, not personal ones.
    for (const k of Object.keys(EXAMPLE_FIGURES)) if (k !== 'name' && k !== 'taxRate') expect(dealKeys.has(k), k).toBe(false);
    for (const i of all) {
      const json = LZString.decompressFromEncodedURIComponent(encodeDeal(i))!;
      for (const k of ['guarantor', 'liquidAssets', 'otherAssets', 'personalLiabilities', 'livingExpenses', 'personalDebtPayments', 'otherIncome', 'ownershipPct']) expect(json).not.toContain('"' + k + '"');
    }
  });
  it('drops guarantor figures smuggled into a link', () => {
    const raw = { ...SAMPLES[0].inputs, guarantor: EXAMPLE_FIGURES, liquidAssets: 260_000, personalLiabilities: 310_000 };
    const back = decodeDeal(LZString.compressToEncodedURIComponent(JSON.stringify(raw)))! as unknown as Record<string, unknown>;
    expect(back.guarantor).toBeUndefined();
    expect(back.liquidAssets).toBeUndefined();
    expect(back.personalLiabilities).toBeUndefined();
    expect(back.name).toBe(SAMPLES[0].inputs.name);
  });
});
