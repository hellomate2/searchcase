/**
 * The SearchCase engine. Everything in the app is a view of one pure function, `runModel(inputs)`.
 *
 * Pipeline (each step is its own exported function so it can be tested alone):
 *   1. earnings()        seller earnings + add-backs = SDE; minus a manager's pay = adjusted EBITDA
 *   2. sizeDeal()        sources & uses: price + working capital + closing costs + SBA fee, funded by loan, seller note, equity
 *   3. seniorSchedule()  monthly amortization of the bank loan, rolled up to years
 *   4. sellerSchedule()  the seller note: standby (accruing or not), then amortization
 *   5. taxSchedule()     buyer deductions from the structure: §197 amortization, equipment depreciation, consulting fees
 *   6. runModel() loop   year by year: revenue, EBITDA, taxes with NOL, debt service, DSCR, free cash flow to equity
 *   7. exit              enterprise value - costs - debts + cash kept = equity value
 *   8. waterfall()       splits equity value between investors and searcher; IRR and MOIC for each party
 *
 * Purity matters. No clocks, randomness or I/O in here: the same inputs always give the same outputs, which is what
 * lets the Monte Carlo, the solver, the Excel export and the tests all call this one function.
 * Units: dollars, rates as decimals (0.10 = 10%), time in years unless a name says "months". DSCR is
 * (EBITDA - seller consulting fees) / debt service, so a consulting agreement lowers coverage while it is paid.
 */
import { amortize, clamp, irr, pmt } from './finance';
import { SCENARIOS } from './scenarios';
import { SBA, guaranteedPortion, guarantyPct, maxSpreadOverPrime, upfrontGuarantyFee } from './sba';
import { normalizeInputs } from './limits';
import { addOnSchedule } from './addons';
import type { AddOnResult, BridgeItem, DealInputs, ModelResult, Returns, SbaCheck, SourcesUses, YearRow } from './types';

export const MAX_YEARS = 10;

/** MACRS 7-year GDS, half-year convention (IRS Pub. 946, Table A-1). */
export const MACRS7 = [0.1429, 0.2449, 0.1749, 0.1249, 0.0893, 0.0892, 0.0893, 0.0446];

const nz = (x: number) => (Number.isFinite(x) ? x : 0);

/** SBA upfront guaranty fee for a loan, honoring the 0% exemption (manufacturers, food supply chain, rural) for loans up to $700,000. */
export function feeFor(inputs: Pick<DealInputs, 'guarantyFeeExempt'>, loan: number): number {
  if (loan <= 0) return 0;
  if (inputs.guarantyFeeExempt && loan <= 700_000) return 0;
  return upfrontGuarantyFee(loan);
}

/**
 * Sources & uses, including the SBA guaranty-fee financing and the $5M 7(a) cap.
 *
 * Order of operations: project cost = price + working capital + closing costs (+ NWC true-up). Buyer equity is a
 * percent of project cost and the seller note a percent of price; the bank loan is what is left. When the fee is
 * financed, the loan L must satisfy L = base + fee(L), solved by three fixed-point passes (error under a dollar).
 * Anything over the $5M cap becomes an "equity gap" that the buyer must fund in cash. In search-fund mode the searcher's
 * cash is set separately and investors fund the rest.
 */
export function sizeDeal(i: DealInputs): SourcesUses {
  const price = Math.max(0, nz(i.purchasePrice));
  const wc = Math.max(0, nz(i.workingCapital));
  const closing = Math.max(0, nz(i.closingCosts));
  const trueUp = Math.max(nz(i.nwcTrueUp), -(price + wc + closing));
  const pc = Math.max(0, price + wc + closing + trueUp);
  const sellerNote = clamp(nz(i.sellerNotePct), 0, 1) * price;
  let equityBase = clamp(nz(i.equityPct), 0, 1) * pc;
  let base = pc - equityBase - sellerNote;
  if (base < 0) {
    equityBase = Math.max(0, pc - sellerNote);
    base = 0;
  }
  let loan = 0;
  let fee = 0;
  let gap = 0;
  let feeFromEquity = 0;
  if (i.seniorType === 'sba') {
    if (i.financeGuarantyFee) {
      // The fee is charged on the loan that includes the financed fee: solve L = base + fee(L)
      // by fixed-point iteration (3 passes converge to well under $1; the xlsx does the same 3 passes).
      fee = feeFor(i, Math.min(base, SBA.maxLoan));
      for (let k = 0; k < 3; k++) fee = feeFor(i, Math.min(base + fee, SBA.maxLoan));
      loan = Math.min(base + fee, SBA.maxLoan);
      gap = base + fee - loan;
    } else {
      loan = Math.min(base, SBA.maxLoan);
      fee = feeFor(i, loan);
      gap = base - loan;
      feeFromEquity = fee;
    }
  } else {
    fee = clamp(nz(i.conventionalFeePct), 0, 0.2) * base;
    loan = base + fee;
  }
  const totalEquity = equityBase + gap + feeFromEquity;
  let searcherCash: number;
  if (i.mode === 'search_fund') {
    searcherCash = Math.min(Math.max(0, nz(i.searcherCash)), totalEquity);
  } else {
    searcherCash = totalEquity * (1 - clamp(nz(i.investorEquityPct), 0, 1));
  }
  const investorCash = totalEquity - searcherCash;
  const seniorLabel = i.seniorType === 'sba' ? 'SBA 7(a) loan' : 'Senior term loan';
  const feeLabel = i.seniorType === 'sba' ? 'SBA upfront guaranty fee' : 'Lender origination fee';
  const uses = [
    { label: 'Purchase price', amount: price },
    { label: 'Working capital (cash to balance sheet)', amount: wc },
    { label: 'Closing costs (legal, QoE, etc.)', amount: closing },
    ...(trueUp !== 0 ? [{ label: 'NWC true-up at close (est.)', amount: trueUp }] : []),
    { label: feeLabel, amount: fee },
  ];
  const sources = [
    { label: seniorLabel, amount: loan },
    { label: 'Seller note', amount: sellerNote },
    { label: i.mode === 'search_fund' ? 'Investor equity' : 'Outside investor equity', amount: investorCash },
    { label: i.mode === 'search_fund' ? 'Searcher co-invest' : 'Buyer cash equity', amount: searcherCash },
  ];
  const totalUses = uses.reduce((s, u) => s + u.amount, 0);
  const totalSources = sources.reduce((s, u) => s + u.amount, 0);
  return {
    uses,
    sources,
    totalUses,
    totalSources,
    projectCostPreFee: pc,
    seniorLoan: loan,
    seniorFee: fee,
    sellerNote,
    equityRequired: equityBase,
    equityGap: gap,
    totalEquity,
    investorCash,
    searcherCash,
  };
}

/** One year of the senior loan, summed from its monthly schedule. */
interface SeniorYear {
  interest: number;
  principal: number;
  balance: number;
}

/**
 * Bank loan schedule. The rate is Prime + spread for SBA (floating, modeled flat) or the conventional rate;
 * SBA change-of-ownership loans amortize over 10 years. Payments are monthly and summed to years, so year-N
 * interest and principal match what a lender's statement would show. `annualDs` is the level yearly payment.
 */
export function seniorSchedule(i: DealInputs, loan: number): { rate: number; years: SeniorYear[]; annualDs: number } {
  const rate = i.seniorType === 'sba' ? nz(i.primeRate) + nz(i.sbaSpread) : nz(i.conventionalRate);
  const nYears = i.seniorType === 'sba' ? SBA.changeOfOwnershipMaxAmortYears : clamp(Math.round(nz(i.conventionalAmortYears)), 1, 30);
  const rows = amortize(loan, rate / 12, nYears * 12);
  const years: SeniorYear[] = [];
  let bal = loan;
  for (let y = 1; y <= MAX_YEARS; y++) {
    let interest = 0;
    let principal = 0;
    for (const r of rows) {
      if (r.period > (y - 1) * 12 && r.period <= y * 12) {
        interest += r.interest;
        principal += r.principal;
      }
    }
    bal = Math.max(0, bal - principal);
    years.push({ interest, principal, balance: bal < 1e-6 ? 0 : bal });
  }
  return { rate, years, annualDs: loan > 0 ? pmt(rate / 12, nYears * 12, loan) * 12 : 0 };
}

export interface SellerYear {
  interest: number;
  payment: number;
  principal: number;
  balance: number;
}

/**
 * Seller note. During the standby years nothing is paid; interest either accrues onto the balance (default) or is
 * waived. After standby the balance amortizes level over `sellerNoteTermYears`. Standby payments are zero, so the note
 * adds nothing to debt service (and nothing to the DSCR denominator) until it starts paying.
 */
export function sellerSchedule(i: DealInputs, amount: number): SellerYear[] {
  const r = Math.max(0, nz(i.sellerNoteRate));
  const s = Math.max(0, Math.round(nz(i.sellerNoteStandbyYears)));
  const term = Math.max(1, Math.round(nz(i.sellerNoteTermYears)));
  const out: SellerYear[] = [];
  let bal = amount;
  let pay = 0;
  for (let y = 1; y <= MAX_YEARS; y++) {
    if (y <= s) {
      const interest = i.sellerNoteAccrues ? bal * r : 0;
      bal += interest;
      out.push({ interest, payment: 0, principal: -interest, balance: bal });
      continue;
    }
    if (y === s + 1) pay = pmt(r, term, bal);
    if (y > s + term || bal <= 1e-6) {
      out.push({ interest: 0, payment: 0, principal: 0, balance: 0 });
      bal = 0;
      continue;
    }
    const interest = bal * r;
    const principal = y === s + term ? bal : pay - interest;
    bal = Math.max(0, bal - principal);
    out.push({ interest, payment: interest + principal, principal, balance: bal < 1e-6 ? 0 : bal });
  }
  return out;
}

/**
 * Buyer tax deductions from the deal structure, by hold year (index 0 = year 1).
 *  - stock purchase: no step-up, so no §197 amortization and no new equipment depreciation
 *  - asset purchase: goodwill and other §197 intangibles (price - inventory - equipment) amortize over 15 years;
 *    equipment is expensed (100% bonus) or follows MACRS 7-year
 *  - simple: a fixed share of price (`intangiblePct`) amortizes over 15 years
 *  - seller consulting fees are deductible in the months they are paid (spread over `consultingMonths`)
 */
export function taxSchedule(i: DealInputs, price: number) {
  const months = Math.max(1, Math.round(nz(i.consultingMonths)));
  const total = Math.max(0, nz(i.consultingTotal));
  const consulting: number[] = [];
  const equipDep: number[] = [];
  const equip = Math.max(0, nz(i.ppaEquipment));
  for (let t = 1; t <= MAX_YEARS; t++) {
    consulting.push((total * Math.max(0, Math.min(12, months - 12 * (t - 1)))) / months);
    let d = 0;
    if (i.taxStructure === 'asset') d = i.equipDepMethod === 'bonus' ? (t === 1 ? equip : 0) : t <= MACRS7.length ? equip * MACRS7[t - 1] : 0;
    equipDep.push(d);
  }
  let amort197: number;
  if (i.taxStructure === 'stock') amort197 = 0;
  else if (i.taxStructure === 'asset') amort197 = Math.max(0, price - Math.max(0, nz(i.ppaInventory)) - equip) / 15;
  else amort197 = (clamp(nz(i.intangiblePct), 0, 1) * price) / 15;
  return { consulting, equipDep, amort197 };
}

/**
 * SDE = reported earnings + add-backs (after the QoE haircut); adjusted EBITDA = SDE - the operator's market salary.
 * `baseMargin` (EBITDA / revenue) is the starting point that the projection's margin drift is added to.
 */
export function earnings(i: DealInputs) {
  const addbackTotal = i.addbacks.reduce((s, a) => s + nz(a.amount), 0) * (1 - clamp(nz(i.addbackHaircut), 0, 1));
  const sde = nz(i.reportedEarnings) + addbackTotal;
  const adjEbitda = sde - nz(i.operatorSalary);
  const baseMargin = i.revenue > 0 ? adjEbitda / i.revenue : 0;
  return { addbackTotal, sde, adjEbitda, baseMargin };
}

/**
 * Exit equity waterfall: compounding participating preferred, then common split. Exported for tests.
 *
 * Preferred owed = credited capital x (1 + prefRate)^years (credited capital includes the search-capital step-up).
 * Holders are paid the preferred first (pro rata if proceeds fall short), then the residual is split: the searcher gets
 * `sPct` and investors get the rest. Because investors also hold the preferred, they are "participating".
 * Later contributions (add-on equity) accrue preference from the year they went in.
 */
export function waterfall(
  equityValue: number,
  n: number,
  invCred: number,
  sCred: number,
  prefRate: number,
  sPct: number,
  /** Later contributions (add-on equity): investor and searcher dollars and years of preference accrual to exit. */
  extra: { inv: number; s: number; years: number }[] = [],
) {
  const p = Math.max(0, prefRate);
  const g = Math.pow(1 + p, n);
  let invOwed = invCred * g;
  let sOwed = sCred * g;
  for (const e of extra) {
    const ge = Math.pow(1 + p, e.years);
    invOwed += e.inv * ge;
    sOwed += e.s * ge;
  }
  const prefOwed = invOwed + sOwed;
  const prefPaid = Math.min(equityValue, prefOwed);
  const residual = equityValue - prefPaid;
  const shareInv = prefOwed > 0 ? invOwed / prefOwed : 0;
  const pct = prefOwed > 0 ? sPct : 1;
  const investor = prefPaid * shareInv + residual * (1 - pct) * shareInv;
  const searcher = equityValue - investor;
  return { prefOwed, prefPaid, residual, investor, searcher, pct };
}

/**
 * Runs the whole deal. Inputs are clamped to sane ranges first (see limits.ts), so every caller sees the same
 * finite numbers. The scenario (base / upside / downside) shifts growth, margin and exit multiple before the loop.
 * Returns the sources & uses, a year-by-year table, SBA rule checks, returns and the value-creation bridge.
 */
export function runModel(inputs: DealInputs): ModelResult {
  // Every caller (UI, Monte Carlo, Excel, negotiation) gets the same clamped, finite inputs.
  const i = normalizeInputs(inputs);
  const sc = SCENARIOS[i.scenario] ?? SCENARIOS.base;
  const effGrowth = nz(i.revenueGrowth) + sc.growth;
  const effMarginChange = nz(i.marginChange) + sc.margin;
  const effExitMultiple = Math.max(0, nz(i.exitMultiple) + sc.exit);
  const { addbackTotal, sde, adjEbitda, baseMargin } = earnings(i);
  const su = sizeDeal(i);
  const senior = seniorSchedule(i, su.seniorLoan);
  const seller = sellerSchedule(i, su.sellerNote);
  const n = clamp(Math.round(nz(i.holdYears)), 1, MAX_YEARS);
  const price = su.uses[0].amount;
  const tax = taxSchedule(i, price);
  const ao = addOnSchedule(i.addOns, MAX_YEARS, sc.growth);

  const years: YearRow[] = [];
  let prevRev = nz(i.revenue);
  let nol = 0;
  let cum = 0;
  for (let t = 1; t <= n; t++) {
    const ay = ao.years[t - 1];
    const platformRevenue = nz(i.revenue) * Math.pow(1 + effGrowth, t);
    const platformMargin = baseMargin + effMarginChange * t;
    const platformEbitda = platformRevenue * platformMargin;
    const revenue = platformRevenue + ay.revenue;
    const ebitda = platformEbitda + ay.ebitda + ay.synergies;
    const margin = revenue > 0 ? ebitda / revenue : platformMargin;
    const capex = nz(i.capexPct) * revenue;
    const da = capex;
    const nwcChange = nz(i.nwcPct) * (revenue - prevRev);
    prevRev = revenue;
    const sy = senior.years[t - 1];
    const sl = seller[t - 1];
    const consulting = tax.consulting[t - 1];
    const equipDep = tax.equipDep[t - 1];
    const amort197 = tax.amort197;
    const taxable = ebitda - consulting - da - amort197 - equipDep - sy.interest - sl.interest - ay.interest - ay.amort;
    const nolUsed = Math.min(nol, Math.max(taxable, 0));
    const taxes = nz(i.taxRate) * (Math.max(taxable, 0) - nolUsed);
    nol = nol - nolUsed + Math.max(-taxable, 0);
    const earnout = t === Math.round(i.earnoutYear) && i.earnoutAmount > 0 && ebitda >= i.earnoutEbitdaTarget ? i.earnoutAmount : 0;
    const seniorPI = sy.interest + sy.principal;
    const aoPI = ay.interest + ay.principal;
    const debtService = seniorPI + sl.payment + aoPI;
    const fcfe = ebitda - consulting - capex - nwcChange - taxes - seniorPI - sl.payment - aoPI - earnout;
    cum += fcfe;
    years.push({
      year: t,
      revenue,
      margin,
      ebitda,
      capex,
      nwcChange,
      da,
      amort197,
      seniorInterest: sy.interest,
      seniorPrincipal: sy.principal,
      seniorBalance: sy.balance,
      sellerInterest: sl.interest,
      sellerPayment: sl.payment,
      sellerPrincipal: sl.principal,
      sellerBalance: sl.balance,
      taxableIncome: taxable,
      nolUsed,
      nolBalance: nol,
      taxes,
      earnout,
      debtService,
      dscr: debtService > 0.5 ? (ebitda - consulting) / debtService : null,
      cashDscr: debtService > 0.5 ? (ebitda - consulting - capex - taxes) / debtService : null,
      fcfe,
      cumulativeCash: cum,
      consulting,
      equipDep,
      platformRevenue,
      platformMargin,
      platformEbitda,
      addOnRevenue: ay.revenue,
      addOnEbitda: ay.ebitda,
      synergies: ay.synergies,
      addOnInterest: ay.interest,
      addOnPrincipal: ay.principal,
      addOnBalance: ay.balance,
      addOnAmort: ay.amort,
      addOnEquity: ay.equityCall,
      seniorLeverage: ebitda > 0 ? (sy.balance + ay.balance) / ebitda : null,
      totalLeverage: ebitda > 0 ? (sy.balance + sl.balance + ay.balance) / ebitda : null,
    });
  }

  // Exit: sell at the exit multiple on final-year EBITDA, pay costs, repay the bank and the seller note, keep the cash.
  const last = years[n - 1];
  const enterpriseValue = Math.max(0, last.ebitda * effExitMultiple);
  const exitCosts = enterpriseValue * clamp(nz(i.exitCostPct), 0, 1);
  const addOnDebtPayoff = last.addOnBalance;
  const equityValue = Math.max(0, enterpriseValue - exitCosts - last.seniorBalance - last.sellerBalance - addOnDebtPayoff + last.cumulativeCash);
  // Add-on equity calls within the hold, split between investors and the searcher/buyer like the equity at close.
  const sShare = su.totalEquity > 0 ? su.searcherCash / su.totalEquity : 0;
  const calls = ao.deals.filter((d) => d.addOn.year <= n && d.equity > 0).map((d) => ({ year: d.addOn.year, amount: d.equity }));
  const addOnEquityInvested = calls.reduce((s, c) => s + c.amount, 0);
  const extra = calls.map((c) => ({ inv: c.amount * (1 - sShare), s: c.amount * sShare, years: n - c.year + 1 }));

  const isSF = i.mode === 'search_fund';
  const searchCap = isSF ? Math.max(0, nz(i.searchCapital)) : 0;
  const invCred = su.investorCash + (isSF ? nz(i.stepUp) * searchCap : 0);
  const sCred = su.searcherCash;
  const searchYears = clamp(Math.round(nz(i.searchYears)), 0, 5);

  const investorFlowsFor = (proceeds: number) => {
    const flows: number[] = [];
    const lead = isSF && searchCap > 0 ? searchYears : 0;
    for (let k = -lead; k <= n; k++) flows.push(0);
    if (isSF && searchCap > 0) flows[0] -= searchCap;
    flows[lead] -= su.investorCash;
    for (const c of calls) flows[lead + c.year - 1] -= c.amount * (1 - sShare);
    flows[lead + n] += proceeds;
    return { flows, lead };
  };

  // Searcher share in search-fund mode: one third of the maximum at close, one third vesting linearly over `vestYears`,
  // and one third earned by performance (scaled between the two investor-IRR hurdles). Self-funded mode uses a flat common share.
  let sPctPre: number;
  let perf = 0;
  let irrPre: number | null = null;
  if (isSF) {
    const third = clamp(nz(i.searcherMaxPct), 0, 1) / 3;
    sPctPre = third + third * Math.min(n / Math.max(1, nz(i.vestYears)), 1);
    const pre = waterfall(equityValue, n, invCred, sCred, i.prefRate, sPctPre, extra);
    irrPre = irr(investorFlowsFor(pre.investor).flows);
    const span = nz(i.irrHurdleHigh) - nz(i.irrHurdleLow);
    perf = irrPre === null ? 0 : span > 0 ? clamp((irrPre - i.irrHurdleLow) / span, 0, 1) : irrPre >= i.irrHurdleHigh ? 1 : 0;
  } else {
    sPctPre = clamp(nz(i.searcherCommonPct), 0, 1);
  }
  const sPct = isSF ? sPctPre + (clamp(nz(i.searcherMaxPct), 0, 1) / 3) * perf : sPctPre;
  const wf = waterfall(equityValue, n, invCred, sCred, i.prefRate, sPct, extra);
  const { flows: invFlows, lead } = investorFlowsFor(wf.investor);
  const investorInvested = su.investorCash + searchCap + addOnEquityInvested * (1 - sShare);
  const investorIrr = investorInvested > 0 ? irr(invFlows) : null;
  const searcherInvested = su.searcherCash + addOnEquityInvested * sShare;
  const sFlows = Array.from({ length: n + 1 }, () => 0);
  sFlows[0] = -su.searcherCash;
  for (const c of calls) sFlows[c.year - 1] -= c.amount * sShare;
  sFlows[n] += wf.searcher;
  const searcherIrr = searcherInvested > 0 ? irr(sFlows) : null;
  const totalInvested = su.totalEquity + addOnEquityInvested;
  const tFlows = Array.from({ length: n + 1 }, () => 0);
  tFlows[0] = -su.totalEquity;
  for (const c of calls) tFlows[c.year - 1] -= c.amount;
  tFlows[n] += equityValue;

  const returns: Returns = {
    exitYear: n,
    exitEbitda: last.ebitda,
    enterpriseValue,
    exitCosts,
    debtPayoff: last.seniorBalance,
    sellerPayoff: last.sellerBalance,
    cashAtExit: last.cumulativeCash,
    equityValue,
    totalEquityIrr: totalInvested > 0 ? irr(tFlows) : null,
    totalEquityMoic: totalInvested > 0 ? equityValue / totalInvested : null,
    prefOwed: wf.prefOwed,
    prefPaid: wf.prefPaid,
    residual: wf.residual,
    searcherPct: wf.pct,
    searcherPctPrePerformance: sPctPre,
    performanceVest: perf,
    investorIrrPrePerformance: irrPre,
    investorProceeds: wf.investor,
    investorInvested,
    investorIrr,
    investorMoic: investorInvested > 0 ? wf.investor / investorInvested : null,
    searcherProceeds: wf.searcher,
    searcherInvested,
    searcherIrr,
    searcherMoic: searcherInvested > 0 ? wf.searcher / searcherInvested : null,
    investorFlows: invFlows.map((amount, k) => ({ year: k - lead, amount })),
    addOnDebtPayoff,
    addOnEquityInvested,
    bridge: [],
  };

  // Add-on results and the value-creation bridge (equity invested -> exit equity).
  const M = effExitMultiple;
  const addOns: AddOnResult[] = ao.deals.map((d) => {
    const inHold = d.addOn.year <= n;
    const e = ao.years[n - 1].each[d.index];
    return {
      name: d.addOn.name,
      year: d.addOn.year,
      inHold,
      price: d.price,
      costs: d.costs,
      debt: d.debt,
      equity: d.equity,
      multiple: d.addOn.multiple,
      arbitrage: inHold ? M * d.addOn.ebitda - d.price : 0,
      exitEbitda: inHold ? e.ebitda + e.synergies : 0,
    };
  });
  {
    const held = ao.deals.filter((d) => d.addOn.year <= n);
    const E0 = adjEbitda;
    const Epe = last.platformEbitda;
    const organic = E0 > 0 ? (price / E0) * (Epe - E0) : 0;
    const multiple = E0 > 0 ? (M - price / E0) * Epe : M * Epe - price;
    const arbitrage = held.reduce((s, d) => s + M * d.addOn.ebitda - d.price, 0);
    const aoGrowth = held.reduce((s, d) => {
      const e = ao.years[n - 1].each[d.index];
      return s + M * (e.ebitda + e.synergies - d.addOn.ebitda);
    }, 0);
    const leakage = su.totalEquity - (price - su.seniorLoan - su.sellerNote);
    const aoCosts = held.reduce((s, d) => s + d.costs, 0);
    const aoDebt = held.reduce((s, d) => s + d.debt, 0);
    const items: BridgeItem[] = [
      { key: 'equity', label: 'Equity invested at close', amount: su.totalEquity, kind: 'start' },
    ];
    const step = (key: string, label: string, amount: number) => {
      if (Math.abs(amount) >= 0.5) items.push({ key, label, amount, kind: 'step' });
    };
    step('aoEquity', 'Add-on equity invested', addOnEquityInvested);
    step('leakage', 'Fees, closing costs & working capital', -leakage);
    step('aoCosts', 'Add-on transaction costs', -aoCosts);
    step('organic', 'Platform EBITDA growth (at entry multiple)', organic);
    step('multiple', 'Platform multiple expansion / contraction', multiple);
    step('arbitrage', 'Add-on multiple arbitrage', arbitrage);
    step('aoGrowth', 'Add-on EBITDA growth and synergies', aoGrowth);
    step('paydown', 'Acquisition debt paydown', su.seniorLoan + su.sellerNote - last.seniorBalance - last.sellerBalance);
    step('aoPaydown', 'Add-on debt paydown', aoDebt - addOnDebtPayoff);
    step('cash', 'Cash generated and kept', last.cumulativeCash);
    step('exitCosts', 'Exit costs', -exitCosts);
    const sum = items.reduce((s, it) => s + it.amount, 0);
    step('floor', 'Value floors (EV and equity cannot go below zero)', equityValue - sum);
    items.push({ key: 'exit', label: 'Equity value at exit', amount: equityValue, kind: 'end' });
    returns.bridge = items;
  }

  let sba: SbaCheck | null = null;
  if (i.seniorType === 'sba') {
    const required = SBA.minEquityInjectionPct * su.totalUses;
    const fullStandby = i.sellerNoteStandbyYears >= SBA.changeOfOwnershipMaxAmortYears;
    const standbyCredit = fullStandby ? Math.min(su.sellerNote, SBA.maxLimitedSourceShare * required) : 0;
    const cash = su.totalEquity;
    sba = {
      maxSpread: maxSpreadOverPrime(su.seniorLoan),
      rate: senior.rate,
      guaranteedPortion: guaranteedPortion(su.seniorLoan),
      guarantyPct: guarantyPct(su.seniorLoan),
      requiredInjection: required,
      cashInjection: cash,
      standbyCredit,
      injectionOk: cash + standbyCredit >= required - 0.5 && cash >= SBA.maxLimitedSourceShare * required - 0.5,
      sellerNoteFullStandby: fullStandby,
    };
  }

  const dscrs = years.filter((y) => y.dscr !== null);
  let minDscr: number | null = null;
  let minDscrYear: number | null = null;
  for (const y of dscrs) {
    if (minDscr === null || (y.dscr as number) < minDscr) {
      minDscr = y.dscr;
      minDscrYear = y.year;
    }
  }
  const minCash = Math.min(0, ...years.map((y) => y.cumulativeCash)) + Math.max(0, nz(i.workingCapital));
  const headlineIrr = isSF ? investorIrr : su.searcherCash > 0 ? searcherIrr : returns.totalEquityIrr;
  const headlineMoic = isSF ? returns.investorMoic : su.searcherCash > 0 ? returns.searcherMoic : returns.totalEquityMoic;

  return {
    inputs: i,
    sde,
    addbackTotal,
    adjEbitda,
    baseMargin,
    priceToSde: sde > 0 ? price / sde : null,
    priceToEbitda: adjEbitda > 0 ? price / adjEbitda : null,
    effGrowth,
    effMarginChange,
    effExitMultiple,
    su,
    sba,
    seniorRate: senior.rate,
    seniorAnnualDebtService: senior.annualDs,
    years,
    returns,
    minDscr,
    minDscrYear,
    year1Dscr: years[0]?.dscr ?? null,
    historicalDscr: years[0] && years[0].debtService > 0.5 ? (adjEbitda - years[0].consulting) / years[0].debtService : null,
    minCash,
    addOns,
    standalone:
      i.addOns.length > 0
        ? (() => {
            const s = runModel({ ...i, addOns: [] });
            return { headlineIrr: s.headlineIrr, headlineMoic: s.headlineMoic, equityValue: s.returns.equityValue, minDscr: s.minDscr };
          })()
        : null,
    headlineIrr,
    headlineMoic,
  };
}
