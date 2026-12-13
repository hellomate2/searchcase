/**
 * Seller view and negotiation panel. SIMPLIFIED, NOT TAX ADVICE.
 *
 * Rules used (see README "Tax sources"):
 * - Asset sale: each asset class is treated separately (IRS Pub. 544). Inventory gain = ordinary (we assume the
 *   allocation equals the seller's inventory cost, so no gain). Equipment gain up to prior depreciation = ordinary
 *   §1245 recapture (we treat all equipment gain over the seller's adjusted basis as recapture). Goodwill = capital
 *   (§1231 / capital asset; basis assumed 0 for self-created goodwill).
 * - Covenant not to compete: ordinary income to the seller (IRS Field Service Advice 200130002, citing Horton v.
 *   Commissioner, 13 T.C. 143 (1949): "well settled"; FSA is non-precedential).
 *   Not modeled: whether non-compete payments are also subject to SE tax (generally not; fact-specific).
 * - Stock sale: all gain over stock basis is capital (pass-through entity assumed; C-corp double tax not modeled).
 * - Seller note: installment method (Pub. 537) defers only the capital-gain share, pro rata to principal received;
 *   recapture and other ordinary income are taxed in the year of sale; interest is ordinary. §453A interest charge not modeled.
 * - Consulting: ordinary income plus self-employment tax (15.3% on 92.35% of net earnings; Social Security part
 *   capped at the 2026 wage base of $184,500; the 0.9% additional Medicare tax and the SE deduction are ignored).
 * - State: one flat rate on everything (California taxes capital gains as ordinary income; top rate 12.3% plus the 1%
 *   Behavioral Health Services Tax, formerly Mental Health Services Tax, on taxable income over $1M = 13.3%).
 */
import { runModel } from './model';
import { normalizeInputs } from './limits';
import type { DealInputs } from './types';

const fin0 = (x: number) => (Number.isFinite(x) ? x : 0);

export const SS_WAGE_BASE_2026 = 184_500;
export const NIIT_RATE = 0.038;
export const STATE_PRESETS: { id: string; label: string; rate: number }[] = [
  { id: 'ca', label: 'California, income over $1M (13.3%)', rate: 0.133 },
  { id: 'ca-12', label: 'California, under $1M (12.3%)', rate: 0.123 },
  { id: 'ny', label: 'New York top (10.9%)', rate: 0.109 },
  { id: 'tx', label: 'No state income tax (0%)', rate: 0 },
];

export interface SellerDeal {
  structure: 'asset' | 'stock';
  /** Purchase price (excl. consulting). */
  price: number;
  inventory: number;
  equipment: number;
  nonCompete: number;
  equipBasis: number;
  stockBasis: number;
  noteAmount: number;
  noteRate: number;
  noteStandby: number;
  noteTerm: number;
  noteAccrues: boolean;
  consultingTotal: number;
  consultingMonths: number;
}
export interface SellerTax {
  ordRate: number;
  cgRate: number;
  niit: boolean;
  stateRate: number;
  seTax: boolean;
  discountRate: number;
}

export interface SellerTaxYear {
  year: number;
  cash: number;
  pricePrincipal: number;
  interest: number;
  consulting: number;
  ordinaryIncome: number;
  capitalGain: number;
  taxIncome: number;
  taxSe: number;
  net: number;
}

export interface SellerResult {
  alloc: { inventory: number; equipment: number; nonCompete: number; goodwill: number };
  /** Character of the purchase price gain. */
  ordinaryGain: number;
  capitalGain: number;
  gross: number;
  taxIncome: number;
  taxSe: number;
  taxTotal: number;
  netNominal: number;
  netPV: number;
  /** Total tax / total gain-and-income. */
  effectiveRate: number | null;
  years: SellerTaxYear[];
}

/** Seller note cash flows on the note's own terms (standby, then level amortization), split into price principal and interest. */
export function sellerNoteFlows(principal: number, rate: number, standby: number, term: number, accrues: boolean) {
  const out: { year: number; pricePrincipal: number; interest: number }[] = [];
  if (principal <= 0) return out;
  // Clamp: untrusted inputs (share links, imports) could otherwise ask for billions of years.
  const s = Math.min(30, Math.max(0, Math.round(fin0(standby))));
  const T = Math.min(30, Math.max(1, Math.round(fin0(term) || 1)));
  const r = Math.min(1, Math.max(0, fin0(rate)));
  let bal = principal;
  for (let y = 1; y <= s; y++) {
    if (accrues) bal *= 1 + r;
    out.push({ year: y, pricePrincipal: 0, interest: 0 });
  }
  const B = bal;
  const pmt = r === 0 ? B / T : (B * r) / (1 - Math.pow(1 + r, -T));
  for (let k = 1; k <= T; k++) {
    const int = bal * r;
    const prin = k === T ? bal : pmt - int;
    bal -= prin;
    // principal repaid is part original price, part capitalized (accrued) interest
    const priceShare = prin * (principal / B);
    out.push({ year: s + k, pricePrincipal: priceShare, interest: int + (prin - priceShare) });
  }
  return out;
}

export function consultingByYear(total: number, months: number): number[] {
  const M = Math.min(60, Math.max(1, Math.round(fin0(months) || 1)));
  total = fin0(total);
  const out: number[] = [];
  for (let t = 1; 12 * (t - 1) < M; t++) out.push((Math.max(0, total) * Math.min(12, M - 12 * (t - 1))) / M);
  return out;
}

export function seTaxFor(consulting: number): number {
  const base = 0.9235 * Math.max(0, consulting);
  return 0.124 * Math.min(base, SS_WAGE_BASE_2026) + 0.029 * base;
}

export function sellerAfterTax(d: SellerDeal, tx: SellerTax): SellerResult {
  const price = Math.max(0, d.price);
  const inventory = Math.min(Math.max(0, d.inventory), price);
  const equipment = Math.min(Math.max(0, d.equipment), price - inventory);
  const nonCompete = Math.min(Math.max(0, d.nonCompete), price - inventory - equipment);
  const goodwill = price - inventory - equipment - nonCompete;
  let ordinaryGain: number;
  let capitalGain: number;
  if (d.structure === 'asset') {
    ordinaryGain = equipment - Math.max(0, d.equipBasis) + nonCompete; // inventory sold at cost: no gain
    capitalGain = goodwill;
  } else {
    ordinaryGain = 0;
    capitalGain = price - Math.max(0, d.stockBasis);
  }
  const note = Math.min(Math.max(0, d.noteAmount), price);
  const ordRate = Math.max(0, tx.ordRate) + Math.max(0, tx.stateRate);
  const cgRate = Math.max(0, tx.cgRate) + Math.max(0, tx.stateRate) + (tx.niit ? NIIT_RATE : 0);
  const intRate = ordRate + (tx.niit ? NIIT_RATE : 0);
  const flows = sellerNoteFlows(note, d.noteRate, d.noteStandby, d.noteTerm, d.noteAccrues);
  const cons = consultingByYear(d.consultingTotal, d.consultingMonths);
  const horizon = Math.max(flows.length ? flows[flows.length - 1].year : 0, cons.length);
  const years: SellerTaxYear[] = [];
  const disc = Math.max(0, tx.discountRate);
  let netPV = 0;
  for (let y = 0; y <= horizon; y++) {
    const f = flows.find((x) => x.year === y);
    const pricePrincipal = y === 0 ? price - note : (f?.pricePrincipal ?? 0);
    const interest = f?.interest ?? 0;
    const consulting = y === 0 ? 0 : (cons[y - 1] ?? 0);
    const ordinaryIncome = (y === 0 ? ordinaryGain : 0) + consulting;
    const cg = price > 0 ? capitalGain * (pricePrincipal / price) : 0;
    const taxIncome = ordinaryIncome * ordRate + interest * intRate + cg * cgRate;
    const taxSe = tx.seTax ? seTaxFor(consulting) : 0;
    const cash = pricePrincipal + interest + consulting;
    const net = cash - taxIncome - taxSe;
    netPV += net / Math.pow(1 + disc, y);
    years.push({ year: y, cash, pricePrincipal, interest, consulting, ordinaryIncome, capitalGain: cg, taxIncome, taxSe, net });
  }
  const gross = years.reduce((a, y) => a + y.cash, 0);
  const taxInc = years.reduce((a, y) => a + y.taxIncome, 0);
  const taxSe = years.reduce((a, y) => a + y.taxSe, 0);
  const base = ordinaryGain + capitalGain + years.reduce((a, y) => a + y.interest + y.consulting, 0);
  return {
    alloc: { inventory, equipment, nonCompete, goodwill },
    ordinaryGain,
    capitalGain,
    gross,
    taxIncome: taxInc,
    taxSe,
    taxTotal: taxInc + taxSe,
    netNominal: gross - taxInc - taxSe,
    netPV,
    effectiveRate: base > 0 ? (taxInc + taxSe) / base : null,
    years,
  };
}

export function sellerTaxOf(i: DealInputs): SellerTax {
  return { ordRate: i.sellerOrdRate, cgRate: i.sellerCgRate, niit: i.sellerNiit, stateRate: i.sellerStateRate, seTax: i.sellerSeTax, discountRate: i.sellerDiscountRate };
}

/** Seller deal implied by the model inputs (optionally overriding structure). */
export function sellerDealOf(i: DealInputs, structure: 'asset' | 'stock' = i.taxStructure === 'stock' ? 'stock' : 'asset'): SellerDeal {
  i = normalizeInputs(i);
  const price = Math.max(0, i.purchasePrice);
  return {
    structure,
    price,
    inventory: i.ppaInventory,
    equipment: i.ppaEquipment,
    nonCompete: i.ppaNonCompete,
    equipBasis: i.sellerEquipBasis,
    stockBasis: i.sellerStockBasis,
    noteAmount: Math.min(Math.max(i.sellerNotePct, 0), 1) * price,
    noteRate: i.sellerNoteRate,
    noteStandby: i.sellerNoteStandbyYears,
    noteTerm: i.sellerNoteTermYears,
    noteAccrues: i.sellerNoteAccrues,
    consultingTotal: i.consultingTotal,
    consultingMonths: i.consultingMonths,
  };
}

export interface StructureRow {
  id: string;
  label: string;
  structure: 'asset' | 'stock';
  price: number;
  notePct: number;
  consulting: number;
  seller: SellerResult;
  buyerIrr: number | null;
  buyerMinDscr: number | null;
  buyerEquity: number;
}

/** Inputs for the buyer model under a price / note / consulting / structure combination. */
export function buyerInputs(i: DealInputs, o: { price: number; notePct: number; consulting: number; consultingMonths: number; structure: 'asset' | 'stock' }): DealInputs {
  return { ...i, purchasePrice: o.price, sellerNotePct: o.notePct, consultingTotal: o.consulting, consultingMonths: o.consultingMonths, taxStructure: o.structure };
}

function row(i: DealInputs, id: string, label: string, structure: 'asset' | 'stock', price: number, notePct: number, consulting: number, months: number): StructureRow {
  const bi = buyerInputs(i, { price, notePct, consulting, consultingMonths: months, structure });
  const m = runModel(bi);
  const seller = sellerAfterTax(sellerDealOf(bi, structure), sellerTaxOf(i));
  return { id: id + '-' + structure, label, structure, price, notePct, consulting, seller, buyerIrr: m.headlineIrr, buyerMinDscr: m.minDscr, buyerEquity: m.su.totalEquity };
}

/** Same total consideration delivered four ways, each as an asset and a stock sale. */
export function structureComparison(i: DealInputs): StructureRow[] {
  i = normalizeInputs(i);
  // Every row delivers the same total consideration T = price + consulting as modeled.
  const P = Math.max(0, i.purchasePrice);
  const C = Math.max(0, i.consultingTotal);
  const T = P + C;
  const months = Math.min(24, Math.max(12, Math.round(i.consultingMonths)));
  const shift = C > 0 ? C : Math.round(T * 0.1);
  const notePct = i.sellerNotePct > 0 ? i.sellerNotePct : 0.1;
  const out: StructureRow[] = [];
  for (const s of ['asset', 'stock'] as const) {
    out.push(row(i, 'cash', 'All cash at close', s, T, 0, 0, months));
    out.push(row(i, 'note', 'Seller note ' + Math.round(notePct * 100) + '%', s, T, notePct, 0, months));
    out.push(row(i, 'consult', 'Shift ' + Math.round((shift / Math.max(1, T)) * 100) + '% to a ' + months + '-mo consulting agreement', s, Math.max(0, T - shift), notePct, shift, months));
    out.push(row(i, 'model', 'As modeled', s, P, i.sellerNotePct, C, i.consultingMonths));
  }
  return out;
}

export interface NegotiationOptions {
  minIrr: number;
  minDscr: number;
  priceSteps?: number[];
  notePcts?: number[];
  consultPcts?: number[];
  structures?: ('asset' | 'stock')[];
}
export interface NegotiationCombo {
  price: number;
  /** Total consideration = price + consulting. */
  total: number;
  priceMult: number;
  notePct: number;
  consultPct: number;
  structure: 'asset' | 'stock';
  buyerIrr: number | null;
  minDscr: number | null;
  sellerNetPV: number;
  sellerNetNominal: number;
  feasible: boolean;
}
export interface NegotiationResult {
  combos: NegotiationCombo[];
  feasible: NegotiationCombo[];
  best: NegotiationCombo | null;
  /** Seller PV under the current inputs (for the uplift comparison). */
  currentSellerPV: number;
  evaluated: number;
}

export const DEFAULT_PRICE_STEPS = [0.85, 0.875, 0.9, 0.925, 0.95, 0.975, 1.0, 1.025, 1.05, 1.075, 1.1];

/**
 * Grid search: price (as a multiple of the asking price) × seller note × consulting shift × asset/stock.
 * Keeps combos with buyer headline IRR ≥ minIrr and minimum DSCR ≥ minDscr; ranks by seller after-tax PV.
 */
export function negotiate(i: DealInputs, o: NegotiationOptions): NegotiationResult {
  i = normalizeInputs(i);
  const ask = i.askingPrice > 0 ? i.askingPrice : i.purchasePrice;
  const steps = o.priceSteps ?? DEFAULT_PRICE_STEPS;
  const notes = o.notePcts ?? [0, 0.05, 0.1, 0.15];
  const cons = o.consultPcts ?? [0, 0.05, 0.1];
  const structs = o.structures ?? ['asset', 'stock'];
  const months = Math.min(24, Math.max(12, Math.round(i.consultingMonths)));
  const tx = sellerTaxOf(i);
  const combos: NegotiationCombo[] = [];
  for (const s of structs)
    for (const pm of steps)
      for (const np of notes)
        for (const cp of cons) {
          const total = Math.round(ask * pm);
          const consulting = Math.round(total * cp);
          const price = total - consulting;
          const bi = buyerInputs(i, { price, notePct: np, consulting, consultingMonths: months, structure: s });
          const m = runModel(bi);
          const sr = sellerAfterTax(sellerDealOf(bi, s), tx);
          // SBA lenders test DSC on history, not projections (SOP 50 10 8.1 App. 15), so both must clear the bar.
          const hist = bi.seniorType === 'sba' ? m.historicalDscr : m.minDscr;
          const feasible = m.headlineIrr !== null && m.headlineIrr >= o.minIrr && m.minDscr !== null && m.minDscr >= o.minDscr && hist !== null && hist >= o.minDscr;
          combos.push({ price, total, priceMult: pm, notePct: np, consultPct: cp, structure: s, buyerIrr: m.headlineIrr, minDscr: m.minDscr, sellerNetPV: sr.netPV, sellerNetNominal: sr.netNominal, feasible });
        }
  const feasible = combos.filter((c) => c.feasible).sort((a, b) => b.sellerNetPV - a.sellerNetPV);
  const cur = sellerAfterTax(sellerDealOf(i), tx);
  return { combos, feasible, best: feasible[0] ?? null, currentSellerPV: cur.netPV, evaluated: combos.length };
}
