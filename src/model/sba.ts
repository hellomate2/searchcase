// SBA 7(a) program rules used by the model. Every constant is cited in README.md ("Methodology").
// Primary source: SBA SOP 50 10 8.1 (effective Oct 1, 2026) and SBA Information Notice 5000-881797 (FY2027 fees).

export const SBA = {
  sopVersion: 'SOP 50 10 8.1 (effective Oct 1, 2026)',
  maxLoan: 5_000_000, // SOP 50 10 8.1, Standard 7(a): max loan $5,000,000
  maxGuarantyAmount: 3_750_000, // Appendix 16
  guarantyPctSmall: 0.85, // loans <= $150,000 (Appendix 16)
  guarantyPctLarge: 0.75, // loans > $150,000 (Appendix 16)
  changeOfOwnershipMaxAmortYears: 10, // Appendix 15 B.1: change-of-ownership amortization may not exceed 10 years (no balloon)
  minEquityInjectionPct: 0.10, // Appendix 15: initial acquisition, cannot be reduced or waived
  maxLimitedSourceShare: 0.5, // Appendix 15: standby seller debt + minority investors <= half of required injection
  minDscrInitialAcquisition: 1.25, // Appendix 15: DSC for Initial Acquisition 1.25:1
  minDscrGeneral: 1.15, // SOP 50 10 8.1 Standard 7(a) credit: DSC >= 1.15 historical/projected
  sellerConsultingMaxMonths: 24, // Appendix 15 A.9
  qoeRequiredPurchasePrice: 3_000_000, // Appendix 15 C.1.iv.a.ii(a): Initial Acquisition / Business Expansion, price >= $3M
  earnoutsProhibited: true, // Appendix 15 A.8
  annualServiceFeePct: 0.0055, // FY2027 notice: lender's annual fee on guaranteed portion (paid by lender)
} as const;

/** Maximum spread over Prime for a variable-rate 7(a) loan (SOP 50 10 8.1 Appendix 18; 13 CFR 120.214). */
export function maxSpreadOverPrime(loan: number): number {
  if (loan <= 50_000) return 0.065;
  if (loan <= 250_000) return 0.06;
  if (loan <= 350_000) return 0.045;
  return 0.03;
}

export function guarantyPct(loan: number): number {
  return loan <= 150_000 ? SBA.guarantyPctSmall : SBA.guarantyPctLarge;
}

export function guaranteedPortion(loan: number): number {
  return Math.min(loan * guarantyPct(loan), SBA.maxGuarantyAmount);
}

/**
 * FY2027 upfront guaranty fee for maturities > 12 months (SBA Information Notice 5000-881797,
 * effective Oct 1, 2026; same tiers as SOP 50 10 8.1 Section A Ch. 4 max fee chart).
 * Exceptions (manufacturers / food supply chain / rural <= $700k = 0%) are handled by the caller via feeWaived.
 */
export function upfrontGuarantyFee(loan: number): number {
  if (loan <= 0) return 0;
  const g = guaranteedPortion(loan);
  if (loan <= 150_000) return 0.02 * g;
  if (loan <= 700_000) return 0.03 * g;
  return 0.035 * Math.min(g, 1_000_000) + 0.0375 * Math.max(g - 1_000_000, 0);
}

/**
 * Prime rate default 7.25%: the WSJ Prime Rate, "U.S. 7.25, effective 12/10/26" (wsj.com Money Rates, checked Dec 12,
 * 2026; base rate posted by at least 70% of the 10 largest U.S. banks), after the FOMC raised the fed funds target to
 * 4.00-4.25% on Dec 9. U.S. Bank announced the same move (7.00% to 7.25%, effective Dec 10). The Federal Reserve's H.15
 * release of Dec 11 still printed 7.00% for Dec 10 and FRED DPRIME had data only through Dec 3, so those lag.
 * Editable in the app.
 */
export const DEFAULT_PRIME = 0.0725;
export const PRIME_AS_OF = 'Dec 10, 2026';
export const PRIME_SOURCE = 'WSJ Prime Rate (Fed H.15 lags)';
export const PRIME_SOURCE_URL = 'https://www.wsj.com/market-data/bonds/moneyrates';
