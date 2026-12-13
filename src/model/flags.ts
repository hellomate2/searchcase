import { SBA_7A_NATIONAL_CHARGE_OFF } from './industry';
import { SBA } from './sba';
import type { ModelResult } from './types';
import { finAnomalies, financialsPatch } from './qoe';
import { nwcSummary } from './nwc';

export type Severity = 'high' | 'medium' | 'low' | 'pass';

export interface Flag {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
}

const pct = (x: number) => (x * 100).toFixed(0) + '%';
const x2 = (x: number) => x.toFixed(2) + 'x';
const usd = (x: number) => (x < 0 ? '-' : '') + '$' + Math.abs(Math.round(x)).toLocaleString('en-US');

/** Plain-English diligence checks. Ordered high -> pass by the caller. */
export function redFlags(m: ModelResult): Flag[] {
  const i = m.inputs;
  const f: Flag[] = [];
  const isSba = i.seniorType === 'sba';
  const y1ds = m.years[0]?.debtService ?? 0;
  const proForma = m.historicalDscr;

  if (m.adjEbitda <= 0) {
    f.push({
      id: 'neg-ebitda',
      severity: 'high',
      title: 'Business does not cover a market salary',
      detail: 'After paying someone ' + usd(i.operatorSalary) + ' to run it, adjusted EBITDA is ' + usd(m.adjEbitda) + '. There is no cash flow to service acquisition debt; this is a turnaround, not a cash-flow buy, and an SBA lender will not underwrite it on these numbers.',
    });
  }

  // DSCR
  const minReq = isSba ? SBA.minDscrInitialAcquisition : 1.25;
  if (proForma !== null) {
    const sev: Severity = proForma < SBA.minDscrGeneral ? 'high' : proForma < minReq ? 'medium' : proForma < 1.5 ? 'low' : 'pass';
    f.push({
      id: 'dscr-proforma',
      severity: sev,
      title: 'Pro forma DSCR ' + x2(proForma) + (sev === 'pass' ? ' – comfortable' : sev === 'low' ? ' – thin cushion' : ' – below lender minimum'),
      detail:
        'Historical adjusted EBITDA (' + usd(m.adjEbitda) + ')' + ((m.years[0]?.consulting ?? 0) > 0 ? ' less year-1 seller consulting fees (' + usd(m.years[0].consulting) + ')' : '') + ' divided by year-1 debt service (' + usd(y1ds) + '). ' +
        (isSba
          ? 'SOP 50 10 8.1 requires at least 1.25x for an initial acquisition, measured on the last fiscal year or a two-year average; many lenders want 1.4–1.5x for comfort. '
          : 'Conventional lenders typically look for 1.25x or better. ') +
        (sev === 'pass' ? 'This deal clears that bar with room for a bad year.' : 'Lower the price, lengthen or shrink the debt, push more of the seller note onto standby, or add equity.'),
    });
  }
  if (i.histChargeOffRate > 0) {
    const r = i.histChargeOffRate;
    const nat = SBA_7A_NATIONAL_CHARGE_OFF;
    const thin = proForma !== null && proForma < 1.5;
    const sev: Severity = r >= 0.1 || (r >= nat && thin) ? 'medium' : r >= nat || (r >= 0.06 && thin) ? 'low' : 'pass';
    const p1 = (x: number) => (x * 100).toFixed(1) + '%';
    f.push({
      id: 'industry-chargeoff',
      severity: sev,
      title: 'Industry SBA charge-off rate ' + p1(r) + (r >= nat ? ' – at or above the 7(a) average' : ' – below the 7(a) average'),
      detail:
        'Of SBA 7(a) loans to this industry approved FY2010–2016 that have since been paid off or charged off, ' + p1(r) + ' were charged off (all 7(a) loans: ' + p1(nat) + '; SBA FOIA data as of Sep 30, 2026). ' +
        'A charge-off means the lender lost money, which usually means the owner lost their equity too. It is a base rate for loans, not for deals like this one: it mixes start-ups, expansions and acquisitions, and owners who sold or refinanced count as paid off. ' +
        (sev === 'medium' && thin ? 'With pro forma coverage under 1.5x, there is little cushion for the kind of bad year behind those losses.' : sev === 'pass' ? 'This industry has historically been a comparatively safe SBA credit.' : 'Stress the downside case and keep a cash reserve.'),
    });
  }

  if (m.minDscr !== null && m.minDscrYear !== null && m.minDscr < minReq) {
    f.push({
      id: 'dscr-min',
      severity: m.minDscr < 1.0 ? 'high' : 'medium',
      title: 'Projected DSCR dips to ' + x2(m.minDscr) + ' in year ' + m.minDscrYear,
      detail: m.minDscr < 1.0
        ? 'The business does not generate enough EBITDA to pay its debt that year. You would be funding debt service out of reserves or your own pocket.'
        : 'Coverage falls under ' + minReq.toFixed(2) + 'x. Usually caused by seller-note payments starting, an earnout, or a margin decline in the scenario. A covenant breach is possible.',
    });
  }

  // Liquidity
  if (m.minCash < 0) {
    const yr = m.years.find((y) => y.cumulativeCash + i.workingCapital < 0)?.year;
    f.push({
      id: 'liquidity',
      severity: 'high',
      title: 'Runs out of cash' + (yr ? ' in year ' + yr : ''),
      detail: 'Cumulative free cash flow after debt service drops below the ' + usd(i.workingCapital) + ' working-capital cushion funded at close. Plan a revolver or a larger cash reserve.',
    });
  }

  // Addbacks
  if (m.sde > 0) {
    const share = m.addbackTotal / m.sde;
    const sev: Severity = share > 0.4 ? 'high' : share > 0.25 ? 'medium' : 'pass';
    f.push({
      id: 'addbacks',
      severity: sev,
      title: 'Addbacks are ' + pct(share) + ' of SDE',
      detail: sev === 'pass'
        ? 'Most of the earnings show up in the seller\'s reported numbers rather than in adjustments. Still verify each addback against the general ledger.'
        : 'A big share of the "profit" comes from adjustments the seller made. Ask for the general ledger, bank statements and tax returns, and expect a quality-of-earnings (QoE) review to cut some of them. SOP 50 10 8.1 makes lenders reconcile seller financials to IRS tax transcripts.',
    });
  }

  // Concentration
  if (i.topCustomerPct >= 0.2) {
    f.push({
      id: 'concentration',
      severity: i.topCustomerPct >= 0.3 ? 'high' : 'medium',
      title: 'Top customer/payer is ' + pct(i.topCustomerPct) + ' of revenue',
      detail: 'Losing one relationship would erase a big chunk of EBITDA. Get contract terms and tenure, call the customer during diligence if the seller allows, and consider tying part of the price (a seller note, not an SBA earnout) to retention.',
    });
  } else {
    f.push({ id: 'concentration', severity: 'pass', title: 'No single customer above 20% of revenue', detail: 'Top customer is ' + pct(i.topCustomerPct) + ' of revenue.' });
  }

  // Owner dependence
  if (i.ownerDependence !== 'low') {
    f.push({
      id: 'owner',
      severity: i.ownerDependence === 'high' ? 'high' : 'medium',
      title: 'Owner dependence: ' + i.ownerDependence,
      detail: 'If customers, referrals, licenses or key know-how sit with the seller, revenue can walk out the door at close. Plan a documented transition' +
        (isSba ? ' (SBA caps a seller consulting period at 24 months)' : '') + ' and keep the seller note at risk.',
    });
  } else {
    f.push({ id: 'owner', severity: 'pass', title: 'Low owner dependence', detail: 'The business is described as running without the owner day to day.' });
  }

  if (isSba && i.sellerTransitionMonths > SBA.sellerConsultingMaxMonths) {
    f.push({
      id: 'transition',
      severity: 'medium',
      title: 'Seller transition longer than SBA allows',
      detail: 'Under SOP 50 10 8.1, after an initial acquisition the seller may stay only as a consultant for up to 24 months in total. You entered ' + i.sellerTransitionMonths + ' months.',
    });
  }

  // SBA specifics
  if (isSba && m.sba) {
    if (i.sbaSpread > m.sba.maxSpread + 1e-9) {
      f.push({
        id: 'rate-cap',
        severity: 'high',
        title: 'Rate is above the SBA maximum',
        detail: 'For a ' + usd(m.su.seniorLoan) + ' variable-rate 7(a) loan the cap is Prime + ' + (m.sba.maxSpread * 100).toFixed(1) + '%. You entered Prime + ' + (i.sbaSpread * 100).toFixed(2) + '%.',
      });
    }
    if (!m.sba.injectionOk) {
      f.push({
        id: 'injection',
        severity: 'high',
        title: 'Equity injection below the SBA 10% minimum',
        detail: 'Required: ' + usd(m.sba.requiredInjection) + ' (10% of total project cost). You have ' + usd(m.sba.cashInjection) + ' cash' +
          (m.sba.standbyCredit > 0 ? ' plus ' + usd(m.sba.standbyCredit) + ' credit for the full-standby seller note' : '') +
          '. At least half must be unborrowed cash; a full-standby seller note can cover up to half. For an initial acquisition this cannot be waived.',
      });
    } else {
      f.push({ id: 'injection', severity: 'pass', title: 'Meets the SBA 10% equity injection', detail: usd(m.sba.cashInjection) + ' cash' + (m.sba.standbyCredit > 0 ? ' + ' + usd(m.sba.standbyCredit) + ' full-standby seller note credit' : '') + ' vs. ' + usd(m.sba.requiredInjection) + ' required.' });
    }
    if (i.purchasePrice >= SBA.qoeRequiredPurchasePrice) {
      f.push({
        id: 'sba-qoe',
        severity: 'low',
        title: 'Lender must order a quality of earnings report (price of $3M or more)',
        detail: 'SOP 50 10 8.1 (Appendix 15, C.1) requires a QoE, prepared for the lender, on initial acquisitions priced at $3 million or more, including a cash proof reconciling bank statements to the P&L and tax returns. The lender must use the QoE earnings for DSCR, so unsupported add-backs will not count. Budget for it in closing costs.',
      });
    }
    if (i.earnoutAmount > 0) {
      f.push({
        id: 'earnout-sba',
        severity: 'high',
        title: 'Earnouts are not allowed with an SBA 7(a) loan',
        detail: 'SOP 50 10 8.1 (Appendix 15) prohibits seller earnouts on 7(a) changes of ownership. Restructure as a seller note, or a buyer rebate that pays down the 7(a) loan.',
      });
    }
    if (m.su.equityGap > 0) {
      f.push({
        id: 'sba-cap',
        severity: 'medium',
        title: 'Deal needs more than the $5M 7(a) maximum',
        detail: usd(m.su.equityGap) + ' of extra equity was added to close the gap. Alternatives: a pari-passu or conventional loan alongside the 7(a), a bigger seller note, or a lower price.',
      });
    }
    if (m.su.sellerNote > 0 && !m.sba.sellerNoteFullStandby) {
      f.push({
        id: 'standby',
        severity: 'low',
        title: 'Seller note is not on full standby',
        detail: 'Only seller debt with no principal or interest payments for the whole 7(a) term counts toward the equity injection. A note that pays sooner is fine, but the lender includes its payments in DSCR and it doesn\'t count as equity.',
      });
    }
    if (i.mode === 'search_fund' || i.investorEquityPct > 0) {
      f.push({
        id: 'guaranty',
        severity: 'low',
        title: 'Anyone owning 20%+ must personally guarantee the SBA loan',
        detail: 'SOP 50 10 8.1 requires an unlimited personal guaranty from every 20%+ owner, and investors counted toward the injection can only receive tax distributions until the loan is repaid. This is why most traditional search funds use conventional senior debt instead of SBA.',
      });
    }
  }

  // Leverage
  if (m.adjEbitda > 0) {
    const lev = (m.su.seniorLoan + m.su.sellerNote) / m.adjEbitda;
    if (lev > 4) {
      f.push({
        id: 'leverage',
        severity: lev > 5 ? 'high' : 'medium',
        title: 'Total debt is ' + lev.toFixed(1) + 'x adjusted EBITDA',
        detail: 'Heavy leverage on a small business leaves little room for a bad year. Run the Downside scenario and check that year-1 DSCR survives a 15-20% EBITDA drop.',
      });
    }
  }

  // Multiple expansion
  if (m.priceToEbitda !== null && m.effExitMultiple > m.priceToEbitda + 0.05) {
    f.push({
      id: 'multiple-expansion',
      severity: 'medium',
      title: 'Returns assume multiple expansion',
      detail: 'You buy at ' + x2(m.priceToEbitda) + ' adjusted EBITDA and sell at ' + x2(m.effExitMultiple) + '. That can happen when a business gets bigger and less owner-dependent, but don\'t count on it. Check the sensitivity table at an exit equal to the entry multiple.',
    });
  }

  if (m.effGrowth > 0.15) {
    f.push({ id: 'growth', severity: 'medium', title: 'Aggressive growth assumption (' + pct(m.effGrowth) + '/yr)', detail: 'Underwrite the deal so it works at flat growth, and treat growth as upside.' });
  }
  if (i.yearsInBusiness > 0 && i.yearsInBusiness < 3) {
    f.push({ id: 'history', severity: 'medium', title: 'Short operating history', detail: 'Lenders analyze the three most recent year-end financials. With under three years of history, expect tougher underwriting.' });
  }
  if (i.mode === 'self_funded' && i.operatorSalary <= 0) {
    f.push({ id: 'salary', severity: 'medium', title: 'No salary for the operator', detail: 'SDE is being treated as free cash flow. You still need to pay yourself or a manager, so enter a market salary to see the real EBITDA.' });
  }
  if (i.purchasePrice > i.askingPrice && i.askingPrice > 0) {
    f.push({ id: 'over-ask', severity: 'low', title: 'Offer is above asking price', detail: 'You are offering ' + usd(i.purchasePrice) + ' against an ask of ' + usd(i.askingPrice) + '.' });
  }
  if (i.mode === 'search_fund' && m.returns.investorIrrPrePerformance !== null && m.returns.investorIrrPrePerformance < i.irrHurdleLow) {
    f.push({ id: 'hurdle', severity: 'medium', title: 'Investor IRR below the performance-vesting hurdle', detail: 'Investors earn ' + pct(m.returns.investorIrrPrePerformance) + ' vs. a ' + pct(i.irrHurdleLow) + ' hurdle, so the searcher\'s performance tranche does not vest.' });
  }
  if (m.returns.equityValue <= 0) {
    f.push({ id: 'wipeout', severity: 'high', title: 'Equity is worth nothing at exit', detail: 'At the assumed exit multiple, the proceeds do not cover the remaining debt.' });
  }
  // Phase 4: QoE, NWC, structure
  if (i.financials) {
    const an = finAnomalies(i.financials);
    const hi = an.filter((a) => a.level === 'high').length;
    const med = an.filter((a) => a.level === 'medium').length;
    if (an.length)
      f.push({ id: 'qoe-anomalies', severity: hi ? 'high' : med ? 'medium' : 'low', title: 'QoE: ' + an.length + ' anomal' + (an.length === 1 ? 'y' : 'ies') + ' in the historical P&L', detail: an.slice(0, 3).map((a) => a.title).join('; ') + '. See the Financials view.' });
    const p = financialsPatch(i.financials);
    if (Math.abs(p.reportedEarnings - i.reportedEarnings) > 1 || Math.abs(p.revenue - i.revenue) > 1)
      f.push({ id: 'qoe-not-applied', severity: 'low', title: 'Model inputs differ from the QoE basis', detail: 'The Financials workbench gives revenue ' + usd(p.revenue) + ' and reported EBITDA ' + usd(p.reportedEarnings) + '; the model uses ' + usd(i.revenue) + ' and ' + usd(i.reportedEarnings) + '. Push the QoE result into the model, or note why not.' });
  }
  if (i.nwc) {
    const s = nwcSummary(i.nwc, i.revenue);
    if (Math.abs(s.trueUp - i.nwcTrueUp) > 1)
      f.push({ id: 'nwc-not-applied', severity: 'low', title: 'NWC true-up not applied', detail: 'The peg workbench estimates a ' + usd(s.trueUp) + ' true-up at close; the model uses ' + usd(i.nwcTrueUp) + '.' });
  }
  if (i.consultingTotal > 0 && isSba && i.consultingMonths > 24) {
    f.push({ id: 'consulting-term', severity: 'high', title: 'Seller consulting term longer than SBA allows', detail: 'In a complete change of ownership the seller may stay only as a consultant, for up to 24 months under SOP 50 10 8.1 (12 months under SOP 50 10 8). This deal has ' + i.consultingMonths + ' months.' });
  } else if (i.consultingTotal > 0 && i.consultingTotal > 0.15 * Math.max(1, i.purchasePrice)) {
    f.push({ id: 'consulting-size', severity: 'medium', title: 'Large consulting agreement (' + pct(i.consultingTotal / Math.max(1, i.purchasePrice)) + ' of price)', detail: 'Consulting fees far above the value of the services can be recharacterized as purchase price by the IRS or the lender. Tie them to real work.' });
  }
  // Add-on acquisitions (buy-and-build)
  const held = m.addOns.filter((a) => a.inHold);
  if (held.length) {
    const first = Math.min(...held.map((a) => a.year));
    const after = m.years.filter((y) => y.year >= first && y.dscr !== null);
    const minAfter = after.length ? Math.min(...after.map((y) => y.dscr as number)) : null;
    if (minAfter !== null && minAfter < 1.25) {
      f.push({ id: 'addon-dscr', severity: minAfter < 1 ? 'high' : 'medium', title: 'Coverage drops to ' + x2(minAfter) + ' after the add-ons', detail: 'Once the add-on term debt is layered on, DSCR (consolidated EBITDA less consulting, over all debt service) falls below 1.25x in at least one year. Fund more of the add-ons with equity, stretch the term, or phase the deals later.' });
    }
    const maxLev = Math.max(0, ...m.years.filter((y) => y.year >= first).map((y) => y.seniorLeverage ?? 0));
    if (maxLev > 4) f.push({ id: 'addon-leverage', severity: 'medium', title: 'Senior leverage peaks at ' + maxLev.toFixed(1) + 'x EBITDA', detail: 'Senior plus add-on term debt exceeds 4x consolidated EBITDA in at least one year. Lower-middle-market lenders often cap senior leverage around 3–4x.' });
    if (isSba && held.some((a) => a.debt > 0)) f.push({ id: 'addon-sba', severity: 'low', title: 'Add-on debt next to an SBA 7(a) loan', detail: 'SearchCase does not test SBA rules for the add-on loans. Check your 7(a) loan agreement and lender before adding debt or acquiring another business.' });
    const arb = held.reduce((s, a) => s + a.arbitrage, 0);
    if (arb < 0) f.push({ id: 'addon-arbitrage', severity: 'low', title: 'Add-ons bought above the exit multiple', detail: 'At a ' + m.effExitMultiple.toFixed(1) + 'x exit, the add-ons lose ' + usd(-arb) + ' of value on multiple alone. Buy-and-build usually relies on buying smaller companies at lower multiples than the combined business sells for.' });
  }
  if (m.addOns.some((a) => !a.inHold)) f.push({ id: 'addon-after-exit', severity: 'low', title: 'An add-on closes after the exit year', detail: 'Add-ons scheduled after year ' + m.returns.exitYear + ' are ignored in the returns. Move them earlier or extend the hold.' });
  const order: Record<Severity, number> = { high: 0, medium: 1, low: 2, pass: 3 };
  return f.sort((a, b) => order[a.severity] - order[b.severity]);
}
