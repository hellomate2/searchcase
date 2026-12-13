import { SBA } from './sba';
import type { ModelResult } from './types';

/**
 * Lender-package math: global cash flow and the personal-guarantee picture.
 *
 * Everything about the business comes from the model. Everything personal comes from what the borrower types in; nothing is
 * assumed except the personal tax rate, which starts at a labeled placeholder. Empty fields are treated as "not provided"
 * where a ratio would otherwise be meaningless, so the package never invents a personal balance sheet.
 */
export interface GuarantorProfile {
  name: string;
  /** Share of the borrower entity this person will own (0-1). 20% or more means an unlimited personal guaranty under the SBA's rules. */
  ownershipPct: number;
  /** Household income other than the business's operator salary: spouse wages, rental income and the like (annual, pre-tax). */
  otherIncome: number;
  /** Effective personal income tax rate applied to the operator salary plus other income. */
  taxRate: number;
  /** Annual household living expenses. */
  livingExpenses: number;
  /** Annual payments on personal debt (mortgage, auto, student and card minimums). */
  personalDebtPayments: number;
  liquidAssets: number;
  otherAssets: number;
  personalLiabilities: number;
  /** True once the user has typed any personal figure, so the package can say which numbers are theirs. */
  touched: boolean;
  /** True while the invented example figures (EXAMPLE_FIGURES) are loaded; the page labels them so nobody mistakes them for real ones. */
  example: boolean;
}

export const PLACEHOLDER_TAX_RATE = 0.2;

export function defaultProfile(): GuarantorProfile {
  return { name: '', ownershipPct: 1, otherIncome: 0, taxRate: PLACEHOLDER_TAX_RATE, livingExpenses: 0, personalDebtPayments: 0, liquidAssets: 0, otherAssets: 0, personalLiabilities: 0, touched: false, example: false };
}

/** Invented personal figures for trying the page out. Always labeled "Example personal figures (invented)" wherever they show. */
export const EXAMPLE_FIGURES: GuarantorProfile = {
  name: 'Example Guarantor (invented)',
  ownershipPct: 1,
  otherIncome: 45_000,
  taxRate: 0.2,
  livingExpenses: 84_000,
  personalDebtPayments: 28_000,
  liquidAssets: 260_000,
  otherAssets: 540_000,
  personalLiabilities: 310_000,
  touched: true,
  example: true,
};

export function sanitizeProfile(raw: unknown): GuarantorProfile {
  const d = defaultProfile();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Record<string, unknown>;
  const num = (k: keyof GuarantorProfile, lo: number, hi: number) => (typeof r[k] === 'number' && Number.isFinite(r[k]) ? Math.min(hi, Math.max(lo, r[k] as number)) : (d[k] as number));
  return {
    name: typeof r.name === 'string' ? r.name.slice(0, 120) : '',
    ownershipPct: num('ownershipPct', 0, 1),
    otherIncome: num('otherIncome', 0, 1e8),
    taxRate: num('taxRate', 0, 0.6),
    livingExpenses: num('livingExpenses', 0, 1e8),
    personalDebtPayments: num('personalDebtPayments', 0, 1e8),
    liquidAssets: num('liquidAssets', 0, 1e10),
    otherAssets: num('otherAssets', 0, 1e10),
    personalLiabilities: num('personalLiabilities', 0, 1e10),
    touched: r.touched === true,
    example: r.example === true,
  };
}

export interface GlobalCashFlow {
  /** Year-1 EBITDA less seller consulting fees less business income taxes: what the business can send to its owner and lender. */
  businessCash: number;
  businessDebtService: number;
  /** Operator salary the business pays (already deducted inside EBITDA), received by the guarantor as personal income. */
  operatorSalary: number;
  otherIncome: number;
  personalTax: number;
  livingExpenses: number;
  personalDebtPayments: number;
  /** Business cash + operator salary + other income - personal tax - living expenses. */
  globalCash: number;
  /** Business debt service + personal debt payments. */
  globalDebtService: number;
  globalDscr: number | null;
  /** Whether the guarantor entered any personal figure (otherwise this is the business plus the operator's salary only). */
  personalProvided: boolean;
}

export interface GuaranteeSummary {
  /** The full loan, not just the SBA-guaranteed share: the personal guaranty covers everything the borrower owes the lender. */
  loanAmount: number;
  sbaGuaranteedPortion: number;
  /** True at 20% or more ownership. */
  guarantyRequired: boolean;
  ownershipPct: number;
  /** Senior loan balance at the end of each of years 1-5. */
  exposureByYear: { year: number; balance: number }[];
  annualDebtService: number;
  cashToClose: number;
  liquidAfterClose: number | null;
  /** Months of living expenses plus personal debt payments covered by liquid assets left after closing. */
  liquidityMonths: number | null;
  netWorth: number | null;
  netWorthToLoan: number | null;
}

export interface LoanPackage {
  gcf: GlobalCashFlow;
  guarantee: GuaranteeSummary | null;
  /** Business DSCR the lender tests first: historical, then projected year 1 and minimum. */
  threshold: number;
  historicalPass: boolean | null;
}

const div = (a: number, b: number) => (b > 0 ? a / b : null);

export function globalCashFlow(m: ModelResult, p: GuarantorProfile): GlobalCashFlow {
  const y1 = m.years[0];
  const businessCash = y1 ? y1.ebitda - y1.consulting - y1.taxes : 0;
  const businessDebtService = y1 ? y1.debtService : 0;
  const operatorSalary = m.inputs.operatorSalary;
  const personalIncome = operatorSalary + p.otherIncome;
  const personalTax = personalIncome * p.taxRate;
  const globalCash = businessCash + personalIncome - personalTax - p.livingExpenses;
  const globalDebtService = businessDebtService + p.personalDebtPayments;
  return {
    businessCash,
    businessDebtService,
    operatorSalary,
    otherIncome: p.otherIncome,
    personalTax,
    livingExpenses: p.livingExpenses,
    personalDebtPayments: p.personalDebtPayments,
    globalCash,
    globalDebtService,
    globalDscr: div(globalCash, globalDebtService),
    personalProvided: p.touched,
  };
}

export function buildLoanPackage(m: ModelResult, p: GuarantorProfile): LoanPackage {
  const threshold = m.inputs.seniorType === 'sba' ? SBA.minDscrInitialAcquisition : 1.25;
  const gcf = globalCashFlow(m, p);
  let guarantee: GuaranteeSummary | null = null;
  if (m.inputs.seniorType === 'sba') {
    const have = p.touched && (p.liquidAssets > 0 || p.otherAssets > 0 || p.personalLiabilities > 0);
    const liquidAfterClose = p.touched && p.liquidAssets > 0 ? p.liquidAssets - m.su.totalEquity : null;
    const monthly = (p.livingExpenses + p.personalDebtPayments) / 12;
    const netWorth = have ? p.liquidAssets + p.otherAssets - p.personalLiabilities : null;
    guarantee = {
      loanAmount: m.su.seniorLoan,
      sbaGuaranteedPortion: m.sba?.guaranteedPortion ?? 0,
      guarantyRequired: p.ownershipPct >= 0.2,
      ownershipPct: p.ownershipPct,
      exposureByYear: m.years.slice(0, 5).map((y) => ({ year: y.year, balance: y.seniorBalance })),
      annualDebtService: m.seniorAnnualDebtService,
      cashToClose: m.su.totalEquity,
      liquidAfterClose,
      liquidityMonths: liquidAfterClose !== null && monthly > 0 ? Math.max(0, liquidAfterClose) / monthly : null,
      netWorth,
      netWorthToLoan: netWorth !== null && m.su.seniorLoan > 0 ? netWorth / m.su.seniorLoan : null,
    };
  }
  return { gcf, guarantee, threshold, historicalPass: m.historicalDscr === null ? null : m.historicalDscr >= threshold - 1e-9 };
}
