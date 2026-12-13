// Add-on acquisitions (buy-and-build). Pure functions shared by the model, the Excel export and the UI.
import { pmt } from './finance';
import type { AddOn } from './types';

export const MAX_ADDONS = 3;
const BIG = 1e10;

export function defaultAddOn(k = 0): AddOn {
  return {
    name: 'Add-on ' + (k + 1),
    year: Math.min(10, 2 + k),
    revenue: 1_500_000,
    ebitda: 250_000,
    multiple: 3.5,
    growth: 0.03,
    costsPct: 0.05,
    debtPct: 0.6,
    debtRate: 0.09,
    debtTermYears: 7,
    synergies: 50_000,
    synergyYears: 2,
  };
}

export const ADDON_LIMITS: Record<Exclude<keyof AddOn, 'name'>, [number, number, boolean]> = {
  year: [1, 10, true],
  revenue: [0, BIG, false],
  ebitda: [-BIG, BIG, false],
  multiple: [0, 50, false],
  growth: [-0.5, 1, false],
  costsPct: [0, 0.5, false],
  debtPct: [0, 1, false],
  debtRate: [0, 0.5, false],
  debtTermYears: [1, 10, true],
  synergies: [-BIG, BIG, false],
  synergyYears: [1, 5, true],
};

/** Untrusted input (share links, imports) to at most three clean add-ons. */
export function sanitizeAddOns(raw: unknown): AddOn[] {
  if (!Array.isArray(raw)) return [];
  const out: AddOn[] = [];
  for (const r of raw.slice(0, 50)) {
    if (out.length >= MAX_ADDONS) break;
    if (!r || typeof r !== 'object' || Array.isArray(r)) continue;
    const o = r as Record<string, unknown>;
    const d = defaultAddOn(out.length);
    const a: AddOn = { ...d, name: typeof o.name === 'string' ? o.name.slice(0, 60) : d.name };
    for (const [k, [lo, hi, int]] of Object.entries(ADDON_LIMITS) as [Exclude<keyof AddOn, 'name'>, [number, number, boolean]][]) {
      let v = typeof o[k] === 'number' && Number.isFinite(o[k]) ? (o[k] as number) : d[k];
      if (int) v = Math.round(v);
      a[k] = Math.min(hi, Math.max(lo, v));
    }
    out.push(a);
  }
  return out;
}

export interface AddOnDeal {
  addOn: AddOn;
  index: number;
  price: number;
  costs: number;
  debt: number;
  equity: number;
  /** Annual level payment on the add-on term loan. */
  payment: number;
  growth: number;
}

export interface AddOnYear {
  revenue: number;
  /** EBITDA of the acquired businesses (before synergies). */
  ebitda: number;
  synergies: number;
  interest: number;
  principal: number;
  balance: number;
  /** Sec. 197 amortization of the add-on prices (asset deals assumed, 15 years). */
  amort: number;
  /** New equity called in this year to fund add-ons closing at the start of the year. */
  equityCall: number;
  /** Per add-on detail (same order as inputs). */
  each: { revenue: number; ebitda: number; synergies: number; beg: number; interest: number; principal: number; balance: number }[];
}

export function addOnDeal(a: AddOn, index: number, growthDelta = 0): AddOnDeal {
  const price = Math.max(0, a.multiple * a.ebitda);
  const costs = a.costsPct * price;
  const debt = a.debtPct * (price + costs);
  return { addOn: a, index, price, costs, debt, equity: price + costs - debt, payment: debt > 0 ? pmt(a.debtRate, a.debtTermYears, debt) : 0, growth: a.growth + growthDelta };
}

/**
 * Year-by-year add-on schedule for years 1..years. An add-on with year Y closes at the start of year Y: its EBITDA
 * counts from year Y (grown one year, like the platform), its term loan pays a level annual payment from the end of
 * year Y, and its equity is called at the start of year Y (cash-flow index Y-1).
 */
export function addOnSchedule(addOns: AddOn[], years: number, growthDelta = 0): { deals: AddOnDeal[]; years: AddOnYear[] } {
  const deals = addOns.slice(0, MAX_ADDONS).map((a, k) => addOnDeal(a, k, growthDelta));
  const bal = deals.map(() => 0);
  const out: AddOnYear[] = [];
  for (let t = 1; t <= years; t++) {
    const y: AddOnYear = { revenue: 0, ebitda: 0, synergies: 0, interest: 0, principal: 0, balance: 0, amort: 0, equityCall: 0, each: [] };
    deals.forEach((d, k) => {
      const a = d.addOn;
      const on = t >= a.year;
      const j = t - a.year + 1;
      const g = Math.pow(1 + d.growth, j);
      const revenue = on ? a.revenue * g : 0;
      const ebitda = on ? a.ebitda * g : 0;
      const synergies = on ? a.synergies * Math.min(1, j / Math.max(1, a.synergyYears)) : 0;
      const beg = on && t === a.year ? d.debt : bal[k];
      const interest = on ? beg * a.debtRate : 0;
      const principal = on && j <= a.debtTermYears && beg > 1e-6 ? (j === a.debtTermYears ? beg : d.payment - interest) : 0;
      bal[k] = Math.max(0, beg - principal);
      if (bal[k] < 1e-6) bal[k] = 0;
      y.each.push({ revenue, ebitda, synergies, beg, interest, principal, balance: bal[k] });
      y.revenue += revenue;
      y.ebitda += ebitda;
      y.synergies += synergies;
      y.interest += interest;
      y.principal += principal;
      y.balance += bal[k];
      y.amort += on ? d.price / 15 : 0;
      if (t === a.year) y.equityCall += d.equity;
    });
    out.push(y);
  }
  return { deals, years: out };
}
