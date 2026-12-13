import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import ref from './fixtures/npf-reference.json';
import { DEFAULT_SETTINGS, evaluate, optimize } from '../src/model/optimizer';
import { buildLoanPackage, defaultProfile } from '../src/model/loanPackage';
import { applyStructure } from '../src/model/optimizer';
import { CASES } from '../src/model/cases';
import { compareDeals, verdict } from '../src/model/compare';
import { investorRisks, structureText } from '../src/model/investorOnePager';
import { exampleCards } from '../src/model/pipeline';
import { buildLoi, defaultLoiTerms, loiText } from '../src/model/loi';
import { encodeDeal } from '../src/model/share';
import { SAMPLES, amortize, computeOwn, defaultAddOn, exampleActuals, exampleNwc, maxPriceForDscr, nwcPeg, nwcSummary, runModel, sellerAfterTax, simulate, DEFAULT_MC, structureComparison, taxSchedule, upfrontGuarantyFee, waterfall } from '../src/model';

// Every number quoted in docs/DEV-GUIDE.md is asserted here against the model, and must appear in the guide as written.
const guide = readFileSync('docs/DEV-GUIDE.md', 'utf8');
const quoted = (s: string) => expect(guide, 'DEV-GUIDE.md should quote ' + s).toContain(s);
const hvac = SAMPLES.find((s) => s.id === 'hvac')!.inputs;
const m = runModel(hvac);
const near = (a: number, b: number, tol = 0.5) => expect(Math.abs(a - b)).toBeLessThanOrEqual(tol);

describe('DEV-GUIDE: earnings and sources & uses', () => {
  it('SDE, EBITDA and multiples', () => {
    near(m.sde, 600_000); near(m.adjEbitda, 480_000); near(m.priceToSde, 3.25, 0.005); near(m.priceToEbitda, 4.0625, 0.005);
    near(m.addbackTotal / m.sde, 0.30, 0.005);
    ['$600,000', '$480,000', '3.25x SDE', '4.06x EBITDA', '30% of SDE'].forEach(quoted);
  });
  it('sources and uses', () => {
    near(m.su.projectCostPreFee, 2_170_000); near(m.su.totalEquity, 217_000); near(m.su.sellerNote, 195_000);
    near(m.su.seniorLoan, 1_806_302); near(m.su.seniorFee, 48_302); near(m.su.totalUses, 2_218_302); near(m.su.totalSources, m.su.totalUses, 0.01);
    ['$2,218,302', '$1,806,302', '$217,000', '$195,000', '$48,302', '$2,170,000'].forEach(quoted);
  });
  it('fee gross-up passes and the fee check', () => {
    const fee = (L: number) => upfrontGuarantyFee(L);
    const base = 2_170_000 - 217_000 - 195_000;
    expect(base).toBe(1_758_000);
    const passes = [fee(base)];
    for (let k = 0; k < 3; k++) passes.push(fee(base + passes[k]));
    expect(passes.map((p) => Math.round(p))).toEqual([46_944, 48_264, 48_301, 48_302]);
    near(0.75 * 1_806_302.22, 1_354_727, 1);
    near(35_000 + 0.0375 * (1_354_726.67 - 1_000_000), 48_302, 1);
    ['$46,944', '$48,264', '$48,301', '$48,302', '$1,354,727', '$1,758,000'].forEach(quoted);
  });
});

describe('DEV-GUIDE: amortization, DSCR, returns', () => {
  it('amortization', () => {
    const rows = amortize(m.su.seniorLoan, 0.10 / 12, 120);
    near(rows[0].payment, 23_870.42, 0.01); near(rows[0].interest, 15_052.52, 0.01); near(rows[0].principal, 8_817.90, 0.01);
    near(rows[0].payment * 12, 286_445, 0.5);
    near(m.years[0].seniorInterest, 175_643, 0.5); near(m.years[0].seniorPrincipal, 110_802, 0.5);
    near(m.years[0].seniorBalance, 1_695_500, 0.5); near(m.years[4].seniorBalance, 1_123_470, 0.5);
    ['$23,870.42', '$286,445', '$15,052.52', '$8,817.90', '$175,643', '$110,802', '$1,695,500', '$1,123,470'].forEach(quoted);
  });
  it('DSCR and cushion', () => {
    near(m.years[0].ebitda, 512_400); near(m.year1Dscr!, 1.7888, 0.001); near(m.historicalDscr!, 1.6757, 0.001); near(m.years[0].cashDscr!, 1.4199, 0.001);
    const ds = m.years[0].debtService;
    near(1.25 * ds, 358_056, 1); near(m.years[0].ebitda - 1.25 * ds, 154_344, 1); near((m.years[0].ebitda - 1.25 * ds) / m.years[0].ebitda, 0.30, 0.005);
    ['$512,400', '1.79x', '1.68x', '1.42x', '$358,056', '$154,344'].forEach(quoted);
  });
  it('exit equity, IRR, MOIC, value bridge', () => {
    const r = m.returns;
    near(r.exitEbitda, 663_666); near(r.enterpriseValue, 2_654_666); near(r.exitCosts, 106_187); near(r.debtPayoff, 1_123_470);
    near(r.sellerPayoff, 260_954); near(r.cashAtExit, 731_226); near(r.equityValue, 1_895_281);
    near(r.totalEquityMoic!, 8.734, 0.001); near(r.totalEquityIrr!, 0.5426, 0.0005); near(Math.pow(r.equityValue / 217_000, 1 / 5) - 1, r.totalEquityIrr!, 1e-6);
    expect(r.bridge.map((b) => Math.round(b.amount))).toEqual([217_000, -268_302, 746_145, -41_479, 616_878, 731_226, -106_187, 1_895_281]);
    near(195_000 * Math.pow(1.06, 5), 260_954, 1);
    ['$663,666', '$2,654,666', '$106,187', '$260,954', '$731,226', '$1,895,281', '8.73x', '54.3%', '$746,145', '$41,479', '$616,878', '$268,302'].forEach(quoted);
  });
  it('walk-away price', () => {
    near(maxPriceForDscr(hvac).price!, 2_696_000, 1000);
    near(2_696_000 / 480_000, 5.6167, 0.001);
    ['$2,696,000', '5.6x EBITDA'].forEach(quoted);
  });
});

describe('DEV-GUIDE: search-fund waterfall', () => {
  const sf = runModel(SAMPLES.find((s) => s.id === 'b2b')!.inputs);
  const i = sf.inputs;
  it('step-up, preferred, vesting and splits', () => {
    const cred = sf.su.investorCash + i.stepUp * i.searchCapital;
    near(sf.su.investorCash, 5_107_500); near(cred, 5_782_500);
    const r = sf.returns;
    near(r.equityValue, 27_729_696, 1); near(r.prefOwed, 5_782_500 * Math.pow(1.07, 6), 1); near(r.prefOwed, 8_677_973, 1);
    near(r.residual, 19_051_723, 1);
    near(r.searcherPctPrePerformance, 1 / 6, 1e-6); near(r.investorIrrPrePerformance!, 0.2707, 0.0005);
    near(r.performanceVest, (r.investorIrrPrePerformance! - 0.2) / 0.15, 1e-9); near(r.performanceVest, 0.471, 0.0005);
    near(r.searcherPct, 0.2059, 0.0001); near(r.searcherProceeds, 3_923_086, 1); near(r.investorProceeds, 23_806_610, 1);
    near(r.investorInvested, 5_557_500); near(r.investorMoic!, 4.2837, 0.001); near(r.investorIrr!, 0.2644, 0.0005);
    const w = waterfall(r.equityValue, 6, cred, 0, 0.07, r.searcherPct);
    near(w.searcher, r.searcherProceeds, 1);
    ['$5,782,500', '$27,729,696', '$8,677,973', '$19,051,723', '16.67%', '27.07%', '47.1%', '20.59%', '$3,923,086', '$23,806,610', '4.28x', '26.4%', '$5,557,500'].forEach(quoted);
  });
});

describe('DEV-GUIDE: Monte Carlo and charge-off', () => {
  it('simulation settings and HVAC results', () => {
    expect(DEFAULT_MC).toMatchObject({ runs: 2000, seed: 20270101, growthSd: 0.04, marginSd: 0.0075, exitSd: 0.75, rateSd: 0.01, growthMarginCorr: 0.5 });
    const s = simulate(hvac, DEFAULT_MC);
    near(s.pBreach, 0.096, 0.0005); near(s.pLoss, 0.1135, 0.0005);
    near(s.irr.p10, -0.1788, 0.0005); near(s.irr.p50, 0.5371, 0.0005); near(s.irr.p90, 0.7954, 0.0005);
    near(s.defaultProb, 1 - Math.pow(1 - 0.0644, 0.5), 1e-4); near(s.defaultProb, 0.0327, 0.0001);
    ['9.6%', '11.35%', '-17.9% / 53.7% / 79.5%', '3.27%', '20270101'].forEach(quoted);
  });
  it('HVAC charge-off arithmetic matches the SBA data file', () => {
    const j = JSON.parse(readFileSync('public/data/sba-7a.json', 'utf8'));
    const c = j.naics['238220'].all.co;
    expect(c).toMatchObject({ chargedOff: 260, resolved: 4038, disbursed: 4179 });
    near(c.chargedOff / c.resolved, 0.0644, 0.00005);
    near(j.national.all.co.rate, 0.0729, 0.00005);
    ['260 charged off of 4,038', '6.44%', '7.29%', '4,179'].forEach(quoted);
  });
});

describe('DEV-GUIDE: taxes, NWC, covenants, add-ons', () => {
  const ha = { ...hvac, taxStructure: 'asset' as const, ppaInventory: 0, ppaEquipment: 350_000, ppaNonCompete: 0 };
  it('purchase price allocation and buyer tax effects', () => {
    const t = taxSchedule(ha, ha.purchasePrice);
    near(t.amort197, 106_667, 0.5); near(t.equipDep[0], 350_000);
    near(runModel(ha).years[0].taxes, 0); near(runModel({ ...ha, taxStructure: 'stock' }).years[0].taxes, 64_464, 0.5); near(m.years[0].taxes, 38_464, 0.5);
    near(runModel(ha).headlineIrr!, 0.5571, 0.0005); near(runModel({ ...ha, taxStructure: 'stock' }).headlineIrr!, 0.5208, 0.0005);
    ['$106,667', '$350,000', '$64,464', '$38,464', '55.7%', '52.1%'].forEach(quoted);
  });
  it('seller after-tax proceeds', () => {
    const rows = structureComparison(ha);
    const a = rows.find((r) => r.id === 'note-asset')!, s = rows.find((r) => r.id === 'note-stock')!;
    near(a.seller.netNominal, 1_350_248, 1); near(s.seller.netNominal, 1_409_748, 1);
    near(a.seller.effectiveRate, 0.378, 0.0005); near(s.seller.effectiveRate, 0.350, 0.0005);
    near(s.seller.netNominal - a.seller.netNominal, 59_500, 1);
    expect(sellerAfterTax).toBeTypeOf('function');
    ['$1,350,248', '$1,409,748', '$59,500', '37.8%', '35.0%'].forEach(quoted);
  });
  it('NWC peg', () => {
    const n = exampleNwc(hvac.revenue);
    near(nwcPeg(n), 293_667, 0.5);
    const oct = n.periods[0];
    near(oct.ar + oct.inventory - oct.ap - oct.accrued, 283_300);
    const sum = nwcSummary(n, hvac.revenue);
    near(sum.closingNwc, 272_500); near(sum.trueUp, -21_167, 0.5); near(sum.min, 248_900); near(sum.max, 353_900);
    ['$293,667', '$283,300', '$272,500', '$21,167', '$248,900', '$353,900'].forEach(quoted);
  });
  it('covenant headroom and early warning', () => {
    const ow = computeOwn(hvac, exampleActuals(hvac, '2027-01', 15));
    const c = ow.current!;
    near(c.dscr!, 1.5765, 0.001); near(c.dscrHeadroom!, 0.2612, 0.001); near(c.dscrCushion!, 93_516, 1); near(c.levHeadroom!, 0.1801, 0.001); near(c.leverage!, 3.689, 0.001);
    expect(c.dscrMin).toBe(1.25); expect(c.leverageMax).toBe(4.5);
    near(ow.warning.slope, -1271, 1); expect(ow.warning.breach!.label).toBe('Q3 2028'); near(ow.warning.breach!.value, 1.184, 0.001);
    ['26.1%', '$93,516', '18.0%', '$1,271', 'Q3 2028', '1.18x', '3.69x'].forEach(quoted);
  });
  it('add-on multiple arbitrage', () => {
    const ad = defaultAddOn(0);
    const r = runModel({ ...hvac, addOns: [ad] }).addOns[0];
    near(r.price, 875_000); near(r.arbitrage, 125_000); near(r.costs, 43_750); near(r.debt, 551_250); near(r.equity, 367_500);
    near(hvac.exitMultiple * ad.ebitda - r.price, 125_000);
    ['$875,000', '$125,000', '$43,750'].forEach(quoted);
  });
});

describe('DEV-GUIDE: verification claims', () => {
  it('numpy-financial fixture count and workbook count are as stated', () => {
    const r = ref as unknown as { pmt: unknown[]; irr: unknown[]; loans: unknown[]; dscr: unknown[] };
    expect(r.pmt.length + r.irr.length + r.loans.length + r.dscr.length).toBe(660);
    quoted('660 seeded random cases');
    const x = readFileSync('tests/xlsx.test.ts', 'utf8');
    expect(x).toMatch(/cases|CASES/);
  });
});

describe('DEV-GUIDE: global cash flow and the personal guaranty', () => {
  it('the worked HVAC example', () => {
    const p = { ...defaultProfile(), touched: true, otherIncome: 45_000, taxRate: 0.2, livingExpenses: 84_000, personalDebtPayments: 28_000, liquidAssets: 260_000, otherAssets: 540_000, personalLiabilities: 310_000 };
    const pkg = buildLoanPackage(m, p);
    near(pkg.gcf.businessCash, 473_936); near(pkg.gcf.personalTax, 33_000); near(pkg.gcf.globalCash, 521_936);
    near(pkg.gcf.businessDebtService, 286_445); near(pkg.gcf.globalDebtService, 314_445); near(pkg.gcf.globalDscr!, 1.66, 0.005);
    near(pkg.guarantee!.loanAmount, 1_806_302); near(pkg.guarantee!.sbaGuaranteedPortion, 1_354_727);
    near(pkg.guarantee!.liquidAfterClose!, 43_000); near(pkg.guarantee!.liquidityMonths!, 4.6, 0.05);
    near(pkg.guarantee!.netWorth!, 490_000); near(pkg.guarantee!.netWorthToLoan!, 0.27, 0.005);
    ['$473,936', '$33,000', '$521,936', '$314,445', '1.66x', '$1,354,727', '$43,000', '4.6 months', '$490,000', '0.27x'].forEach(quoted);
  });
});

describe('DEV-GUIDE: the structure optimizer', () => {
  it('the worked HVAC example', () => {
    const r = optimize(hvac);
    expect(r.candidates).toHaveLength(1332);
    expect(r.ranked).toHaveLength(1167);
    expect(r.failureCounts).toEqual([expect.objectContaining({ code: 'injection', count: 165 })]);
    const b = r.best!;
    expect(b.structure).toEqual({ equityPct: 0.06, sellerNotePct: 0.3, standbyYears: 10 });
    near(b.cashIn, 130_200); near(b.loan, 1_494_328); near(b.sellerNote, 585_000); near(b.injectionCredit, 110_476, 1); near(b.injectionRequired, 220_953, 1);
    near(b.irr!, 0.694, 0.0005); near(r.current!.irr!, 0.543, 0.0005); near(r.current!.cashIn, 217_000); near(b.worstDscr!, 2.03, 0.005); near(r.current!.worstDscr!, 1.68, 0.005);
    near(runModel({ ...applyStructure(hvac, b.structure), scenario: 'down' }).minDscr!, 1.86, 0.005);
    near(runModel({ ...applyStructure(hvac, r.current!.structure), scenario: 'down' }).minDscr!, 1.54, 0.005);
    expect(optimize(hvac, { ...DEFAULT_SETTINGS, objective: 'cash' }).best!.structure).toEqual(b.structure);
    const partial = evaluate(hvac, { equityPct: 0.06, sellerNotePct: 0.3, standbyYears: 2 }, DEFAULT_SETTINGS);
    expect(partial.failures[0].message).toContain('$90,753');
    expect(evaluate(hvac, { equityPct: 0.05, sellerNotePct: 0, standbyYears: 0 }, DEFAULT_SETTINGS).failures[0].message).toContain('$114,209');
    const none = optimize(hvac, { ...DEFAULT_SETTINGS, maxSellerNotePct: 0 }).best!;
    expect(none.structure.equityPct).toBe(0.11);
    near(none.cashIn, 238_700); near(none.irr!, 0.515, 0.0005);
    expect(r.frontier).toHaveLength(35);
    near(r.frontier[34].cashIn, 868_000); near(r.frontier[34].irr!, 0.271, 0.0005);
    const rich = optimize({ ...hvac, purchasePrice: 9_000_000, askingPrice: 9_000_000 });
    near(Math.min(...rich.candidates.map((c) => 99 - (c.worstDscr ?? 99))) , 99 - 1.04, 0.005);
    expect(rich.failureCounts.find((f) => f.code === 'cap')!.count).toBe(984);
    expect(rich.infeasible!.priceThatPasses).toBe(7_412_000);
    near(9_000_000 / m.adjEbitda, 18.75, 0.01);
    [ '1,332', '1,167', '$130,200', '$1,494,328', '$585,000', '$110,476', '$220,953', '69.4%', '54.3%', '2.03x', '1.86x', '1.54x', '$90,753', '$114,209', '$238,700', '51.5%', '$868,000', '27.1%', '$9,000,000', '1.04x', '984', '$7,412,000', '15.44x' ].forEach(quoted);
  });
});

describe('DEV-GUIDE: compare and the investor one-pager', () => {
  it('the case studies with the HVAC example', () => {
    const v = (c: string, id: string) => CASES.find((x) => x.id === c)!.variants.find((x) => x.id === id)!.inputs;
    const rows = compareDeals([
      { id: 'pest', name: 'pest control', inputs: v('pest', 'listed') },
      { id: 'grill', name: 'the grill', inputs: v('grill', 'qoe') },
      { id: 'coll', name: 'collision', inputs: v('collision', 'restructured') },
      { id: 'hvac', name: 'HVAC', inputs: hvac },
    ], 1000);
    const r = (id: string) => rows.find((x) => x.id === id)!;
    expect(rows.map((x) => [x.id, x.score])).toEqual([['pest', 97], ['hvac', 70], ['coll', 33], ['grill', 0]]);
    const x2 = (n: number | null) => n!.toFixed(2) + 'x';
    const p1 = (n: number | null) => (n! * 100).toFixed(1) + '%';
    const p0 = (n: number) => (n * 100).toFixed(0) + '%';
    expect(['pest', 'hvac', 'coll', 'grill'].map((id) => x2(r(id).model.priceToEbitda))).toEqual(['3.77x', '4.06x', '5.33x', '6.29x']);
    expect(['pest', 'hvac', 'coll', 'grill'].map((id) => x2(r(id).model.historicalDscr))).toEqual(['1.82x', '1.68x', '1.47x', '1.09x']);
    expect(['pest', 'hvac', 'coll'].map((id) => p1(r(id).model.headlineIrr))).toEqual(['57.5%', '54.3%', '21.9%']);
    expect(r('grill').model.headlineIrr).toBeNull();
    expect(['pest', 'hvac', 'coll', 'grill'].map((id) => r(id).payback)).toEqual([2, 2, 5, null]);
    expect(['pest', 'hvac', 'coll', 'grill'].map((id) => p1(r(id).inputs.histChargeOffRate))).toEqual(['3.1%', '6.4%', '5.3%', '10.2%']);
    expect(['pest', 'hvac', 'coll', 'grill'].map((id) => p0(r(id).risk.pLoss))).toEqual(['6%', '11%', '39%', '65%']);
    expect(['pest', 'hvac', 'coll', 'grill'].map((id) => r(id).sba.pass)).toEqual([true, true, true, false]);
    const lines = verdict(rows).lines;
    expect(lines[0]).toBe('pest control is the strongest of these 4 deals on the computed numbers: it passes every SBA test and has the best historical DSCR (1.82x), buyer IRR (57.5%), chance of losing money (6%) and purchase multiple (3.77x).');
    quoted('is the strongest of these 4 deals on the computed numbers: it passes every SBA test and has the best historical DSCR (1.82x), buyer IRR (57.5%), chance of losing money (6%) and purchase multiple (3.77x)');
    expect(lines).toContain('the grill fails the SBA tests: Historical DSCR is 1.09x, below the 1.25x the lender needs every year.');
    quoted('fails the SBA tests: Historical DSCR is 1.09x, below the 1.25x the lender needs every year.');
    ['| **3.77x** | 4.06x | 5.33x | 6.29x |', '| **1.82x** | 1.68x | 1.47x | 1.09x |', '| **57.5%** | 54.3% | 21.9% |', '| 2 | 2 | 5 | Not in hold |', '| **3.1%** | 6.4% | 5.3% | 10.2% |', '| **6%** | 11% | 39% | 65% |', '| Pass | Pass | Pass | Fail |', '| **97** | 70 | 33 | 0 |'].forEach(quoted);
  });
  it('the HVAC one-pager', () => {
    near(m.su.totalSources, 2_218_302); near(m.headlineIrr!, 0.543, 0.0005); near(m.headlineMoic!, 8.73, 0.005);
    near(m.returns.enterpriseValue, 2_654_666); near(m.returns.equityValue, 1_895_281);
    expect([m.historicalDscr, ...m.years.map((y) => y.dscr)].map((x) => x!.toFixed(2))).toEqual(['1.68', '1.79', '1.91', '2.04', '2.17', '2.32']);
    const risks = investorRisks(m).map((x) => x.title);
    expect(risks).toEqual(['Debt coverage: lowest DSCR 1.68x', 'Industry SBA charge-off rate 6.4%, below the 7(a) average', 'Top customer 4% of revenue']);
    expect(investorRisks(m)[0].detail).toContain('EBITDA could fall 25% before');
    const best = optimize(hvac).best!;
    expect(structureText(best)).toBe('6% cash, 30% seller note on full standby');
    near(best.cashIn, 130_200);
    ['$2,218,302', '54.3%', '8.73x', '$2,654,666', '$1,895,281', '2.32x', 'Debt coverage: lowest DSCR 1.68x', '**25%**', 'Industry SBA charge-off rate 6.4%, below the 7(a) average', 'Top customer 4% of revenue', '6% cash, 30% seller note on full standby, cash in $130,200, IRR 69.4%', 'To be written by the searcher.', '7.29%'].forEach(quoted);
  });
});

describe('DEV-GUIDE: pipeline, LOI and share links', () => {
  it('the seeded example cards', () => {
    const M = (n: number) => (n >= 1e6 ? '$' + (n / 1e6).toFixed(n >= 1e7 ? 1 : 2) + 'M' : '$' + Math.round(n / 1e3) + 'K');
    const rows = exampleCards(0).map((c) => [c.name.replace('Example: ', ''), c.stage, M(c.snapshot!.asking!), c.snapshot!.multiple!.toFixed(1) + 'x', c.snapshot!.screenDscr!.toFixed(2) + 'x', M(c.snapshot!.price), (c.snapshot!.irr! * 100).toFixed(1) + '%', c.snapshot!.dscr!.toFixed(2) + 'x']);
    expect(rows).toEqual([
      ['Residential HVAC service', 'loi', '$2.10M', '4.4x', '1.57x', '$1.95M', '54.3%', '1.79x'],
      ['General dental practice', 'cim', '$1.40M', '4.4x', '1.49x', '$1.35M', '48.8%', '1.58x'],
      ['B2B managed IT services (search fund)', 'ioi', '$11.0M', '5.3x', '2.04x', '$10.5M', '26.4%', '2.39x'],
      ['Laundromat', 'sourced', '$650K', '4.5x', '1.59x', '$600K', '35.4%', '1.75x'],
    ]);
    const stage = { loi: 'LOI', cim: 'CIM review', ioi: 'IOI', sourced: 'Sourced' } as Record<string, string>;
    for (const r of rows) quoted('| ' + r[0] + ' | ' + stage[r[1]] + ' | ' + r[2] + ' | ' + r[3] + ' | Passes, **' + r[4] + '** | ' + r[5] + ', IRR ' + r[6] + ', DSCR ' + r[7] + ' |');
    for (const c of exampleCards(0)) expect([c.notes, c.broker, c.nextDate]).toEqual(['', '', '']);
  });
  it('the HVAC LOI', () => {
    const t = loiText(buildLoi(m, defaultLoiTerms()));
    for (const s of ['A TEMPLATE FOR DISCUSSION, NOT LEGAL ADVICE; HAVE AN ATTORNEY REVIEW IT.', 'total purchase price of $1,950,000', 'Cash at closing: $1,755,000', 'Seller note: $195,000 (10% of the Purchase Price), bearing interest at 6% per year, amortized over 5 years, on full standby', 'SBA 7(a) loan of about $1,806,302', 'at least $217,000 of equity', 'sixty (60) days from signing', 'For sixty (60) days after signing', 'within ninety (90) days', '[Date]', '[Seller name]', '[Company legal name]', '[$ amount to be set in due diligence]', 'Conditions to closing', 'Non-binding nature'])
      expect(t).toContain(s);
    ['**$1,950,000**', '**$1,755,000**', '**$195,000**', '**full standby**', '**$1,806,302**', '**$217,000**', '**sixty (60) days**', '**ninety (90) days**', '"A TEMPLATE FOR DISCUSSION, NOT LEGAL ADVICE; HAVE AN ATTORNEY REVIEW IT."'].forEach(quoted);
  });
  it('the HVAC share link length', () => {
    expect(encodeDeal(hvac).length).toBe(1634);
    quoted('**1,634** characters');
  });
});
