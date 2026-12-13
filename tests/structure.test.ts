import { describe, expect, it } from 'vitest';
import {
  consultingByYear,
  decodeDeal,
  encodeDeal,
  MACRS7,
  negotiate,
  redFlags,
  runModel,
  SAMPLES,
  seTaxFor,
  sellerAfterTax,
  sellerNoteFlows,
  structureComparison,
  type SellerDeal,
  type SellerTax,
} from '../src/model';

const base = SAMPLES[0].inputs;
const tx: SellerTax = { ordRate: 0.37, cgRate: 0.2, niit: false, stateRate: 0.133, seTax: true, discountRate: 0.08 };
const deal: SellerDeal = { structure: 'asset', price: 1_000_000, inventory: 100_000, equipment: 200_000, nonCompete: 50_000, equipBasis: 50_000, stockBasis: 100_000, noteAmount: 0, noteRate: 0.06, noteStandby: 0, noteTerm: 5, noteAccrues: true, consultingTotal: 0, consultingMonths: 12 };

describe('buyer tax structure in the model', () => {
  it('MACRS 7-year table sums to 100% (Pub. 946 Table A-1)', () => {
    expect(MACRS7.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 4);
  });
  it('simple structure is unchanged from earlier phases', () => {
    const m = runModel(base);
    expect(m.years[0].amort197).toBeCloseTo((base.intangiblePct * base.purchasePrice) / 15);
    expect(m.years[0].equipDep).toBe(0);
    expect(m.years[0].consulting).toBe(0);
  });
  it('asset purchase: §197 on price less inventory and equipment; bonus vs MACRS equipment', () => {
    const i = { ...base, taxStructure: 'asset' as const, ppaInventory: 100_000, ppaEquipment: 300_000, ppaNonCompete: 50_000 };
    const bonus = runModel(i);
    expect(bonus.years[0].amort197).toBeCloseTo((base.purchasePrice - 400_000) / 15);
    expect(bonus.years[0].equipDep).toBe(300_000);
    expect(bonus.years[1].equipDep).toBe(0);
    const macrs = runModel({ ...i, equipDepMethod: 'macrs7', holdYears: 10 });
    expect(macrs.years[0].equipDep).toBeCloseTo(300_000 * 0.1429);
    expect(macrs.years[7].equipDep).toBeCloseTo(300_000 * 0.0446);
    expect(macrs.years[8].equipDep).toBe(0);
    // same total deductions, earlier with bonus -> lower year-1 taxes
    expect(bonus.years[0].taxableIncome).toBeLessThan(macrs.years[0].taxableIncome);
    expect(bonus.years[0].taxes).toBeLessThanOrEqual(macrs.years[0].taxes);
    const stock = runModel({ ...i, taxStructure: 'stock' });
    expect(stock.years[0].amort197).toBe(0);
    expect(stock.years[0].equipDep).toBe(0);
    expect(stock.headlineIrr!).toBeLessThan(bonus.headlineIrr!);
  });
  it('allocation larger than the price leaves no goodwill (never negative)', () => {
    const m = runModel({ ...base, taxStructure: 'asset', ppaInventory: 5e6, ppaEquipment: 5e6 });
    expect(m.years[0].amort197).toBe(0);
  });
  it('consulting is spread by month, deducted below EBITDA and in DSCR / FCFE', () => {
    expect(consultingByYear(180_000, 18)).toEqual([120_000, 60_000]);
    const a = runModel(base);
    const b = runModel({ ...base, consultingTotal: 180_000, consultingMonths: 18 });
    expect(b.years[0].consulting).toBe(120_000);
    expect(b.years[1].consulting).toBe(60_000);
    expect(b.years[2].consulting).toBe(0);
    expect(b.years[0].ebitda).toBe(a.years[0].ebitda);
    expect(b.years[0].dscr!).toBeCloseTo((a.years[0].ebitda - 120_000) / a.years[0].debtService);
    expect(b.years[0].taxableIncome).toBeCloseTo(a.years[0].taxableIncome - 120_000);
    expect(b.returns.exitEbitda).toBe(a.returns.exitEbitda);
  });
  it('flags an SBA consulting term over 24 months and oversized consulting', () => {
    expect(redFlags(runModel({ ...base, consultingTotal: 100_000, consultingMonths: 30 })).find((f) => f.id === 'consulting-term')?.severity).toBe('high');
    expect(redFlags(runModel({ ...base, consultingTotal: 400_000, consultingMonths: 24 })).find((f) => f.id === 'consulting-size')).toBeTruthy();
  });
  it('share links keep and validate the new fields', () => {
    const d = decodeDeal(encodeDeal({ ...base, taxStructure: 'asset', ppaEquipment: 1, consultingMonths: 999, sellerStateRate: 5 }))!;
    expect(d.taxStructure).toBe('asset');
    expect(d.consultingMonths).toBe(60);
    expect(d.sellerStateRate).toBe(0.6);
    const bad = decodeDeal(encodeDeal({ ...base, taxStructure: 'llc' as never, equipDepMethod: 'x' as never }))!;
    expect(bad.taxStructure).toBe('simple');
    expect(bad.equipDepMethod).toBe('bonus');
  });
});

describe('seller after-tax proceeds', () => {
  it('asset sale: equipment recapture + non-compete ordinary; goodwill capital', () => {
    const r = sellerAfterTax(deal, tx);
    expect(r.alloc).toEqual({ inventory: 100_000, equipment: 200_000, nonCompete: 50_000, goodwill: 650_000 });
    expect(r.ordinaryGain).toBe(150_000 + 50_000);
    expect(r.capitalGain).toBe(650_000);
    const expected = 200_000 * (0.37 + 0.133) + 650_000 * (0.2 + 0.133);
    expect(r.taxTotal).toBeCloseTo(expected);
    expect(r.netNominal).toBeCloseTo(1_000_000 - expected);
    expect(r.netPV).toBeCloseTo(r.netNominal);
  });
  it('stock sale: all gain over basis is capital, so the seller usually nets more', () => {
    const s = sellerAfterTax({ ...deal, structure: 'stock' }, tx);
    expect(s.ordinaryGain).toBe(0);
    expect(s.capitalGain).toBe(900_000);
    expect(s.taxTotal).toBeCloseTo(900_000 * 0.333);
    expect(s.netNominal).toBeGreaterThan(sellerAfterTax(deal, tx).netNominal);
  });
  it('NIIT adds 3.8% to capital gain and interest; state 0 removes state tax', () => {
    const a = sellerAfterTax({ ...deal, structure: 'stock' }, { ...tx, niit: true, stateRate: 0 });
    expect(a.taxTotal).toBeCloseTo(900_000 * 0.238);
  });
  it('seller note: installment method defers the capital gain; interest is ordinary', () => {
    const r = sellerAfterTax({ ...deal, structure: 'stock', noteAmount: 200_000, noteStandby: 0, noteTerm: 4 }, tx);
    const y0 = r.years[0];
    expect(y0.pricePrincipal).toBe(800_000);
    expect(y0.capitalGain).toBeCloseTo(900_000 * 0.8);
    const principal = r.years.reduce((a, y) => a + y.pricePrincipal, 0);
    expect(principal).toBeCloseTo(1_000_000);
    expect(r.years.reduce((a, y) => a + y.capitalGain, 0)).toBeCloseTo(900_000);
    expect(r.years.reduce((a, y) => a + y.interest, 0)).toBeGreaterThan(0);
    expect(r.netPV).toBeLessThan(r.netNominal);
  });
  it('note flows with accrued standby interest: capitalized interest is ordinary, principal sums to the note', () => {
    const f = sellerNoteFlows(100_000, 0.06, 2, 3, true);
    expect(f.slice(0, 2).every((x) => x.pricePrincipal === 0 && x.interest === 0)).toBe(true);
    expect(f.reduce((a, x) => a + x.pricePrincipal, 0)).toBeCloseTo(100_000);
    const pay = 100_000 * 1.06 ** 2;
    const total = f.reduce((a, x) => a + x.pricePrincipal + x.interest, 0);
    expect(total).toBeCloseTo((pay * 0.06 * 3) / (1 - 1.06 ** -3));
    expect(sellerNoteFlows(0, 0.06, 0, 5, true)).toEqual([]);
  });
  it('recapture is taxed at close even when paid with a note (Pub. 537)', () => {
    const r = sellerAfterTax({ ...deal, noteAmount: 500_000, noteTerm: 5 }, tx);
    expect(r.years[0].ordinaryIncome).toBe(200_000);
    expect(r.years[0].capitalGain).toBeCloseTo(650_000 * 0.5);
  });
  it('consulting: ordinary income plus SE tax with the 2026 wage base', () => {
    expect(seTaxFor(100_000)).toBeCloseTo(0.9235 * 100_000 * 0.153);
    const big = 300_000;
    expect(seTaxFor(big)).toBeCloseTo(0.124 * 184_500 + 0.029 * 0.9235 * big);
    const r = sellerAfterTax({ ...deal, consultingTotal: 120_000, consultingMonths: 12 }, tx);
    expect(r.years[1].consulting).toBe(120_000);
    expect(r.years[1].taxSe).toBeCloseTo(seTaxFor(120_000));
    expect(sellerAfterTax({ ...deal, consultingTotal: 120_000 }, { ...tx, seTax: false }).taxSe).toBe(0);
  });
});

describe('structure comparison and negotiation', () => {
  const i = { ...base, ppaInventory: 120_000, ppaEquipment: 350_000, ppaNonCompete: 50_000 };
  it('compares four ways to pay, each as asset and stock, with buyer metrics', () => {
    const rows = structureComparison(i);
    expect(rows).toHaveLength(8);
    const cash = rows.find((r) => r.id === 'cash-asset')!;
    const stock = rows.find((r) => r.id === 'cash-stock')!;
    expect(stock.seller.netNominal).toBeGreaterThan(cash.seller.netNominal);
    expect(cash.buyerIrr!).toBeGreaterThan(stock.buyerIrr!);
    expect(rows.every((r) => r.buyerMinDscr !== null)).toBe(true);
  });
  it('only keeps combinations that meet the buyer IRR and DSCR thresholds, best seller PV first', () => {
    const n = negotiate(i, { minIrr: 0.25, minDscr: 1.25 });
    expect(n.evaluated).toBe(11 * 4 * 3 * 2);
    expect(n.feasible.length).toBeGreaterThan(0);
    expect(n.feasible.every((c) => c.buyerIrr! >= 0.25 && c.minDscr! >= 1.25)).toBe(true);
    for (let k = 1; k < n.feasible.length; k++) expect(n.feasible[k - 1].sellerNetPV).toBeGreaterThanOrEqual(n.feasible[k].sellerNetPV);
    expect(n.best).toBe(n.feasible[0]);
    const strict = negotiate(i, { minIrr: 5, minDscr: 1.25 });
    expect(strict.best).toBeNull();
  });
  it('a tighter DSCR floor removes options', () => {
    const a = negotiate(i, { minIrr: 0.2, minDscr: 1.25 }).feasible.length;
    const b = negotiate(i, { minIrr: 0.2, minDscr: 1.8 }).feasible.length;
    expect(b).toBeLessThan(a);
  });
});
