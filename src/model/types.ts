export type Mode = 'search_fund' | 'self_funded';
export type SeniorType = 'sba' | 'conventional';
export type Scenario = 'base' | 'up' | 'down';
export type Level = 'low' | 'medium' | 'high';
/** Buyer tax treatment: 'simple' = a share of price amortized over 15 years; 'asset' = IRC §1060 allocation; 'stock' = no step-up. */
export type TaxStructure = 'simple' | 'asset' | 'stock';
export type EquipDepMethod = 'bonus' | 'macrs7';
import type { Financials } from './qoe';
import type { NwcState } from './nwc';
import type { OwnState } from './own';

/** One add-on acquisition (buy-and-build). Money in dollars, rates as decimals. */
export interface AddOn {
  name: string;
  /** Hold year it closes in (closes at the start of the year; 1-10). */
  year: number;
  /** Add-on revenue and EBITDA for the 12 months before it closes. */
  revenue: number;
  ebitda: number;
  /** Purchase multiple (x add-on EBITDA). Price = multiple x EBITDA. */
  multiple: number;
  /** Add-on revenue and EBITDA growth per year after close (the scenario overlay is added). */
  growth: number;
  /** Transaction costs as % of the add-on price (funded with the deal). */
  costsPct: number;
  /** Incremental term debt as a share of price + costs; the rest is new equity. */
  debtPct: number;
  debtRate: number;
  /** Term loan amortization (years, level annual payments). */
  debtTermYears: number;
  /** Run-rate EBITDA synergies (cost or revenue) once fully phased in. */
  synergies: number;
  /** Years to phase synergies in linearly. */
  synergyYears: number;
}

export interface Addback {
  label: string;
  amount: number;
}

/** Everything a user can change. Rates are decimals (0.08 = 8%). Money is whole US dollars. */
export interface DealInputs {
  v: 1;
  name: string;
  industry: string;
  /** 6-digit NAICS code for the industry data panel ('' = auto-match from the industry text). */
  naicsCode: string;
  /**
   * Historical SBA 7(a) charge-off rate for the industry (0-1; 0 = not used). A seasoned-cohort,
   * roughly lifetime rate from SBA FOIA data. Feeds a red flag and the Monte Carlo default overlay.
   */
  histChargeOffRate: number;
  location: string;
  /** Sample deals are illustrative and must be labeled as such in the UI. */
  isExample: boolean;
  exampleNote: string;

  // Listing / earnings
  askingPrice: number;
  revenue: number;
  /** Seller's reported pre-tax earnings before owner adjustments (EBITDA basis). */
  reportedEarnings: number;
  addbacks: Addback[];
  /** Share of addbacks assumed NOT to survive a quality-of-earnings review (0-1). */
  addbackHaircut: number;
  /** Market salary for the person who will run the business after close (deducted from SDE). */
  operatorSalary: number;

  // Deal
  purchasePrice: number;
  workingCapital: number;
  closingCosts: number;

  // Financing
  seniorType: SeniorType;
  primeRate: number;
  sbaSpread: number;
  financeGuarantyFee: boolean;
  /** Manufacturer / food-supply-chain / rural loans <= $700k get a 0% FY2027 upfront fee. */
  guarantyFeeExempt: boolean;
  conventionalRate: number;
  conventionalAmortYears: number;
  conventionalFeePct: number;
  /** Cash equity injection as % of project cost (before any financed SBA fee). */
  equityPct: number;
  sellerNotePct: number;
  sellerNoteRate: number;
  sellerNoteTermYears: number;
  /** Years with no payments. >= 10 with an SBA loan = full standby for the 7(a) term. */
  sellerNoteStandbyYears: number;
  sellerNoteAccrues: boolean;
  earnoutAmount: number;
  earnoutYear: number;
  earnoutEbitdaTarget: number;

  // Projections
  holdYears: number;
  revenueGrowth: number;
  /** Change in EBITDA margin per year, in decimal points (0.005 = +0.5 pts/yr). */
  marginChange: number;
  capexPct: number;
  nwcPct: number;
  taxRate: number;
  intangiblePct: number;
  exitMultiple: number;
  exitCostPct: number;
  scenario: Scenario;

  // Equity
  mode: Mode;
  searchCapital: number;
  searchYears: number;
  stepUp: number;
  prefRate: number;
  searcherMaxPct: number;
  vestYears: number;
  irrHurdleLow: number;
  irrHurdleHigh: number;
  /** Search-fund mode: searcher co-invest in dollars. */
  searcherCash: number;
  /** Self-funded mode: share of the equity check that outside investors write (0-1). */
  investorEquityPct: number;
  searcherCommonPct: number;

  // Diligence / risk
  topCustomerPct: number;
  ownerDependence: Level;
  recurringRevenuePct: number;
  sellerTransitionMonths: number;
  yearsInBusiness: number;

  // Closing: net working capital
  /** Estimated NWC true-up paid at close (closing NWC minus the peg; negative = price reduction). Added to uses. */
  nwcTrueUp: number;

  // Structure & taxes (simplified; not tax advice)
  taxStructure: TaxStructure;
  /** IRC §1060 allocation (asset purchase): Class IV inventory, Class V equipment, Class VI non-compete; goodwill (Class VII) is the residual. */
  ppaInventory: number;
  ppaEquipment: number;
  ppaNonCompete: number;
  /** Acquired equipment: 100% bonus depreciation in year 1, or 7-year MACRS (half-year convention). */
  equipDepMethod: EquipDepMethod;
  /** Seller consulting agreement paid by the business after close (deductible to the buyer, ordinary income to the seller). */
  consultingTotal: number;
  consultingMonths: number;

  // Seller view tax assumptions
  sellerOrdRate: number;
  sellerCgRate: number;
  sellerNiit: boolean;
  sellerStateRate: number;
  sellerSeTax: boolean;
  /** Seller's adjusted tax basis in the equipment (gain above it is §1245 recapture). */
  sellerEquipBasis: number;
  /** Seller's basis in the stock / ownership interest (stock sale). */
  sellerStockBasis: number;
  sellerDiscountRate: number;

  /** Financials / QoE workbench (null = not used). */
  financials: Financials | null;
  /** NWC peg workbench (null = not used). */
  nwc: NwcState | null;
  /** Add-on acquisitions (0-3). */
  addOns: AddOn[];
  /** Post-close actuals and covenants (null = not tracking yet). */
  own: OwnState | null;
}

/** One projected year (year 1 is the first full year after closing). Null ratios mean there was no debt service or no positive EBITDA to divide by. */
export interface YearRow {
  year: number;
  revenue: number;
  margin: number;
  ebitda: number;
  capex: number;
  nwcChange: number;
  da: number;
  amort197: number;
  seniorInterest: number;
  seniorPrincipal: number;
  seniorBalance: number;
  sellerInterest: number;
  sellerPayment: number;
  sellerPrincipal: number;
  sellerBalance: number;
  taxableIncome: number;
  nolUsed: number;
  nolBalance: number;
  taxes: number;
  earnout: number;
  debtService: number;
  /** (EBITDA - seller consulting fees) / debt service. The lender's test. */
  dscr: number | null;
  /** Stricter: (EBITDA - consulting - capex - taxes) / debt service. */
  cashDscr: number | null;
  fcfe: number;
  cumulativeCash: number;
  /** Seller consulting fees paid this year (deducted below EBITDA, before debt service). */
  consulting: number;
  /** Tax depreciation on acquired equipment (asset purchase). */
  equipDep: number;
  /** Platform (original business) revenue, margin driver and EBITDA. revenue / ebitda above are consolidated. */
  platformRevenue: number;
  platformMargin: number;
  platformEbitda: number;
  /** Add-on revenue, EBITDA (before synergies) and phased-in synergies. */
  addOnRevenue: number;
  addOnEbitda: number;
  synergies: number;
  addOnInterest: number;
  addOnPrincipal: number;
  addOnBalance: number;
  addOnAmort: number;
  /** New equity called at the start of this year for add-ons. */
  addOnEquity: number;
  /** (Senior + add-on term debt) / EBITDA, end of year. */
  seniorLeverage: number | null;
  /** All debt incl. seller note / EBITDA, end of year. */
  totalLeverage: number | null;
}

/** One bar of the value-creation bridge (equity invested -> equity at exit). Steps are signed; 'start' and 'end' are totals. */
export interface BridgeItem {
  key: string;
  label: string;
  amount: number;
  /** 'start' and 'end' are totals; the rest are steps. */
  kind: 'start' | 'step' | 'end';
}

/** What one add-on acquisition costs, how it is funded and what it is worth (arbitrage = exit multiple x its EBITDA - price). */
export interface AddOnResult {
  name: string;
  year: number;
  /** Closes within the hold period (otherwise ignored). */
  inHold: boolean;
  price: number;
  costs: number;
  debt: number;
  equity: number;
  multiple: number;
  /** Exit value of the EBITDA bought minus price paid: (exit multiple - purchase multiple) x acquired EBITDA. */
  arbitrage: number;
  exitEbitda: number;
}

/** The sources & uses table plus the amounts other calculations need (loan, fee, seller note, equity split). Sources always equal uses. */
export interface SourcesUses {
  uses: { label: string; amount: number }[];
  sources: { label: string; amount: number }[];
  totalUses: number;
  totalSources: number;
  projectCostPreFee: number;
  seniorLoan: number;
  seniorFee: number;
  sellerNote: number;
  equityRequired: number;
  equityGap: number;
  totalEquity: number;
  investorCash: number;
  searcherCash: number;
}

export interface SbaCheck {
  maxSpread: number;
  rate: number;
  guaranteedPortion: number;
  guarantyPct: number;
  requiredInjection: number;
  cashInjection: number;
  standbyCredit: number;
  injectionOk: boolean;
  sellerNoteFullStandby: boolean;
}

export interface Returns {
  exitYear: number;
  exitEbitda: number;
  enterpriseValue: number;
  exitCosts: number;
  debtPayoff: number;
  sellerPayoff: number;
  cashAtExit: number;
  equityValue: number;
  // Deal-level (all equity together)
  totalEquityIrr: number | null;
  totalEquityMoic: number | null;
  // Waterfall
  prefOwed: number;
  prefPaid: number;
  residual: number;
  searcherPct: number;
  searcherPctPrePerformance: number;
  performanceVest: number;
  investorIrrPrePerformance: number | null;
  investorProceeds: number;
  investorInvested: number;
  investorIrr: number | null;
  investorMoic: number | null;
  searcherProceeds: number;
  searcherInvested: number;
  searcherIrr: number | null;
  searcherMoic: number | null;
  investorFlows: { year: number; amount: number }[];
  /** Add-on term debt repaid at exit. */
  addOnDebtPayoff: number;
  /** New equity invested in add-ons (closing within the hold). */
  addOnEquityInvested: number;
  /** Value-creation bridge from equity invested to exit equity. Items sum to the end value. */
  bridge: BridgeItem[];
}

/**
 * Everything `runModel` returns. `minDscr` is the lowest projected DSCR across the hold; `year1Dscr` the first year's;
 * `historicalDscr` divides today's documented adjusted EBITDA (no growth) by year-1 debt service, the way many lenders test.
 * `headlineIrr` is the return the UI leads with: investor IRR in search-fund mode, otherwise the searcher's/buyer's.
 */
export interface ModelResult {
  inputs: DealInputs;
  sde: number;
  addbackTotal: number;
  adjEbitda: number;
  baseMargin: number;
  priceToSde: number | null;
  priceToEbitda: number | null;
  effGrowth: number;
  effMarginChange: number;
  effExitMultiple: number;
  su: SourcesUses;
  sba: SbaCheck | null;
  seniorRate: number;
  seniorAnnualDebtService: number;
  years: YearRow[];
  returns: Returns;
  minDscr: number | null;
  minDscrYear: number | null;
  year1Dscr: number | null;
  /**
   * Lender-style historical DSCR: historical adjusted EBITDA less year-1 seller consulting fees, divided by year-1
   * debt service. SOP 50 10 8.1 App. 15 measures DSC on the last fiscal year (or a two-year average) and does not
   * let the lender rely on projections, so this is the number the 1.25x test applies to.
   */
  historicalDscr: number | null;
  minCash: number;
  addOns: AddOnResult[];
  /** Platform-only results when add-ons are modeled (null when there are none). */
  standalone: { headlineIrr: number | null; headlineMoic: number | null; equityValue: number; minDscr: number | null } | null;
  /** Headline IRR: investor IRR in search-fund mode, buyer (searcher) IRR in self-funded mode. */
  headlineIrr: number | null;
  headlineMoic: number | null;
}
