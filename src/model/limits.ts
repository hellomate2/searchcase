// Input bounds. Every DealInputs number is clamped to these ranges before the model runs and when a deal arrives
// from an untrusted place (share link, saved deal, JSON import). Bounds are wide on purpose: they only stop values
// that would overflow the math (1e308 prices, NaN rates, billion-year notes), never a plausible deal.
import { DEFAULT_INPUTS } from './defaults';
import type { DealInputs } from './types';
import { sanitizeAddOns } from './addons';

type NumKey = { [K in keyof DealInputs]: DealInputs[K] extends number ? K : never }[keyof DealInputs];

const BIG = 1e10; // $10B: far above any SBA or search-fund deal
export const INPUT_LIMITS: Record<NumKey, [number, number]> = {
  v: [1, 1],
  histChargeOffRate: [0, 0.6],
  askingPrice: [0, BIG],
  revenue: [0, BIG],
  reportedEarnings: [-BIG, BIG],
  addbackHaircut: [0, 1],
  operatorSalary: [0, 1e8],
  purchasePrice: [0, BIG],
  workingCapital: [0, BIG],
  closingCosts: [0, BIG],
  primeRate: [0, 0.3],
  sbaSpread: [0, 0.1],
  conventionalRate: [0, 0.5],
  conventionalAmortYears: [1, 30],
  conventionalFeePct: [0, 0.2],
  equityPct: [0, 1],
  sellerNotePct: [0, 1],
  sellerNoteRate: [0, 0.5],
  sellerNoteTermYears: [1, 30],
  sellerNoteStandbyYears: [0, 30],
  earnoutAmount: [0, BIG],
  earnoutYear: [1, 10],
  earnoutEbitdaTarget: [-BIG, BIG],
  holdYears: [1, 10],
  revenueGrowth: [-0.9, 2],
  marginChange: [-0.5, 0.5],
  capexPct: [0, 1],
  nwcPct: [-1, 1],
  taxRate: [0, 0.9],
  intangiblePct: [0, 1],
  exitMultiple: [0, 100],
  exitCostPct: [0, 1],
  searchCapital: [0, BIG],
  searchYears: [0, 5],
  stepUp: [0, 10],
  prefRate: [0, 1],
  searcherMaxPct: [0, 1],
  vestYears: [0, 20],
  irrHurdleLow: [-1, 10],
  irrHurdleHigh: [-1, 10],
  searcherCash: [0, BIG],
  investorEquityPct: [0, 1],
  searcherCommonPct: [0, 1],
  topCustomerPct: [0, 1],
  recurringRevenuePct: [0, 1],
  sellerTransitionMonths: [0, 120],
  yearsInBusiness: [0, 500],
  nwcTrueUp: [-BIG, BIG],
  ppaInventory: [0, BIG],
  ppaEquipment: [0, BIG],
  ppaNonCompete: [0, BIG],
  consultingTotal: [0, BIG],
  consultingMonths: [1, 60],
  sellerOrdRate: [0, 0.6],
  sellerCgRate: [0, 0.6],
  sellerStateRate: [0, 0.6],
  sellerEquipBasis: [0, BIG],
  sellerStockBasis: [0, BIG],
  sellerDiscountRate: [0, 0.6],
};

/** Whole-number inputs (years, months). */
const INTEGER_KEYS = new Set<NumKey>(['conventionalAmortYears', 'sellerNoteTermYears', 'sellerNoteStandbyYears', 'earnoutYear', 'holdYears', 'searchYears', 'consultingMonths']);

export function clampNumber(key: NumKey, v: unknown): number {
  const [lo, hi] = INPUT_LIMITS[key];
  const def = DEFAULT_INPUTS[key] as number;
  let n = typeof v === 'number' && Number.isFinite(v) ? v : def;
  if (INTEGER_KEYS.has(key)) n = Math.round(n);
  return Math.min(hi, Math.max(lo, n));
}

const ENUMS: Partial<Record<keyof DealInputs, readonly string[]>> = {
  seniorType: ['sba', 'conventional'],
  mode: ['search_fund', 'self_funded'],
  scenario: ['base', 'up', 'down'],
  ownerDependence: ['low', 'medium', 'high'],
  taxStructure: ['simple', 'asset', 'stock'],
  equipDepMethod: ['bonus', 'macrs7'],
};

/**
 * Returns a copy of the inputs with every number finite and inside INPUT_LIMITS, enums valid, strings capped and
 * add-backs sane. Objects that are not plain numbers/strings (financials, nwc) are passed through unchanged; the
 * share-link decoder sanitizes those separately.
 */
export function normalizeInputs(i: DealInputs): DealInputs {
  const out = { ...i } as Record<string, unknown>;
  for (const key of Object.keys(INPUT_LIMITS) as NumKey[]) out[key] = clampNumber(key, (i as unknown as Record<string, unknown>)[key]);
  for (const [k, allowed] of Object.entries(ENUMS)) {
    if (!allowed!.includes(out[k] as string)) out[k] = DEFAULT_INPUTS[k as keyof DealInputs];
  }
  for (const [k, def] of Object.entries(DEFAULT_INPUTS)) {
    if (typeof def === 'string') out[k] = typeof out[k] === 'string' ? (out[k] as string).slice(0, 300) : def;
    else if (typeof def === 'boolean') out[k] = typeof out[k] === 'boolean' ? out[k] : def;
  }
  out.addbacks = Array.isArray(i.addbacks)
    ? i.addbacks
        .filter((a) => a && typeof a === 'object')
        .slice(0, 30)
        .map((a) => {
          const amt = Number(a.amount);
          return { label: String(a.label ?? '').slice(0, 120), amount: Number.isFinite(amt) ? Math.min(BIG, Math.max(-BIG, amt)) : 0 };
        })
    : [];
  out.addOns = sanitizeAddOns(i.addOns);
  const d = out as unknown as DealInputs;
  d.naicsCode = /^\d{6}$/.test(d.naicsCode) ? d.naicsCode : '';
  return d;
}
