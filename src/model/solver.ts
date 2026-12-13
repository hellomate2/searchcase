import { runModel } from './model';
import { SBA } from './sba';
import type { DealInputs } from './types';

export interface PriceSolve {
  /** Highest price meeting the target, or null if even a $0 price fails. */
  price: number | null;
  /** True when the target is still met at the search ceiling (price is a lower bound). */
  atCeiling: boolean;
  multiple: number | null;
}

function bisect(inputs: DealInputs, ok: (i: DealInputs) => boolean, hiMult = 15): PriceSolve {
  const ebitda = runModel(inputs).adjEbitda;
  if (ebitda <= 0) return { price: null, atCeiling: false, multiple: null };
  const at = (p: number) => ok({ ...inputs, purchasePrice: p });
  let lo = 0;
  let hi = ebitda * hiMult;
  if (!at(lo)) return { price: null, atCeiling: false, multiple: null };
  if (at(hi)) return { price: hi, atCeiling: true, multiple: hiMult };
  for (let k = 0; k < 60 && hi - lo > 500; k++) {
    const mid = (lo + hi) / 2;
    if (at(mid)) lo = mid;
    else hi = mid;
  }
  const price = Math.floor(lo / 1000) * 1000;
  return { price, atCeiling: false, multiple: price / ebitda };
}

/** Max purchase price that keeps historical DSCR ((adj. EBITDA - yr-1 consulting) / year-1 debt service) at or above target. */
export function maxPriceForDscr(inputs: DealInputs, target = inputs.seniorType === 'sba' ? SBA.minDscrInitialAcquisition : 1.25): PriceSolve {
  return bisect(inputs, (i) => {
    const h = runModel(i).historicalDscr;
    return h === null || h >= target;
  });
}

/** Max purchase price that still delivers the target headline IRR (investor IRR for search funds, buyer IRR otherwise). */
export function maxPriceForIrr(inputs: DealInputs, target = 0.25): PriceSolve {
  return bisect(inputs, (i) => {
    const r = runModel(i).headlineIrr;
    return r !== null && r >= target;
  });
}
