import { describe, expect, it } from 'vitest';
import { SAMPLES, runModel } from '../src/model';
import { CASES } from '../src/model/cases';
import { BLANK, emptyThesis, investorRisks, sanitizeThesis, structureText, THESIS_FIELDS } from '../src/model/investorOnePager';
import { optimize } from '../src/model/optimizer';

const hvac = SAMPLES.find((s) => s.id === 'hvac')!.inputs;
const grillQoe = CASES.find((c) => c.id === 'grill')!.variants.find((v) => v.id === 'qoe')!.inputs;

describe('investor one-pager: thesis', () => {
  it('starts blank, never invents text, and sanitizes stored values', () => {
    expect(Object.values(emptyThesis()).every((v) => v === '')).toBe(true);
    expect(BLANK).toBe('To be written by the searcher.');
    expect(THESIS_FIELDS.map((f) => f.key)).toEqual(['preparedBy', 'thesis', 'whyNow', 'plan', 'operator', 'ask']);
    expect(sanitizeThesis({ thesis: 'Recurring maintenance contracts', plan: 42, junk: 'x' })).toEqual({ ...emptyThesis(), thesis: 'Recurring maintenance contracts' });
    expect(sanitizeThesis(null)).toEqual(emptyThesis());
    expect(sanitizeThesis({ ask: 'a'.repeat(5000) }).ask).toHaveLength(1200);
  });
});

describe('investor one-pager: risks derived from the model', () => {
  it('HVAC: coverage with its cushion, the industry charge-off rate and concentration as entered', () => {
    const m = runModel(hvac);
    const r = investorRisks(m);
    expect(r.map((x) => x.id).slice(0, 3)).toEqual(['dscr', 'chargeoff', 'concentration']);
    const low = Math.min(m.historicalDscr!, m.minDscr!);
    expect(low).toBeCloseTo(1.68, 2);
    expect(r[0]).toMatchObject({ level: 'ok', title: 'Debt coverage: lowest DSCR 1.68x' });
    expect(r[0].detail).toContain('EBITDA could fall ' + ((1 - 1.25 / low) * 100).toFixed(0) + '%');
    expect(r[1]).toMatchObject({ level: 'ok', title: 'Industry SBA charge-off rate 6.4%, below the 7(a) average' });
    expect(r[2].title).toBe('Top customer ' + (hvac.topCustomerPct * 100).toFixed(0) + '% of revenue');
  });
  it('flags thin coverage, a failing DSCR, an above-average industry and a big customer', () => {
    const thin = investorRisks(runModel({ ...hvac, purchasePrice: 2_400_000 }));
    expect(thin[0].level).toBe('watch');
    expect(thin[0].title).toMatch(/^Thin debt coverage: lowest DSCR 1\.[34]\dx$/);
    const grill = investorRisks(runModel(grillQoe));
    expect(grill[0]).toMatchObject({ level: 'high', title: "Debt coverage below the lender's 1.25x" });
    expect(grill[1]).toMatchObject({ level: 'watch', title: 'Industry SBA charge-off rate 10.2%, at or above the 7(a) average' });
    expect(investorRisks(runModel({ ...hvac, topCustomerPct: 0.35 })).find((x) => x.id === 'concentration')!.level).toBe('high');
    expect(investorRisks(runModel({ ...hvac, topCustomerPct: 0 })).some((x) => x.id === 'concentration')).toBe(false);
    expect(investorRisks(runModel({ ...hvac, histChargeOffRate: 0 })).find((x) => x.id === 'chargeoff')!.title).toBe('Industry charge-off rate not set');
  });
  it('describes the optimizer pick in plain words', () => {
    expect(structureText(optimize(hvac).best!)).toBe('6% cash, 30% seller note on full standby');
  });
});
