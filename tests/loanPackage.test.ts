import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SAMPLES, runModel } from '../src/model';
import { buildLoanPackage, defaultProfile, globalCashFlow, sanitizeProfile, type GuarantorProfile } from '../src/model/loanPackage';
import { LoanPackageView } from '../src/ui/LoanPackage';
import { loanPackageHtml } from '../src/export/package';
import { usd } from '../src/ui/format';

const hvac = runModel(SAMPLES.find((s) => s.id === 'hvac')!.inputs);
const profile = (over: Partial<GuarantorProfile> = {}): GuarantorProfile => ({ ...defaultProfile(), touched: true, ...over });

describe('loan package: global cash flow', () => {
  it('is business cash plus personal income, tax and spending, over business plus personal debt service (hand-computed)', () => {
    const y1 = hvac.years[0];
    const p = profile({ otherIncome: 60_000, taxRate: 0.25, livingExpenses: 90_000, personalDebtPayments: 30_000 });
    const g = globalCashFlow(hvac, p);
    const business = y1.ebitda - y1.consulting - y1.taxes;
    const personalIncome = hvac.inputs.operatorSalary + 60_000;
    const expectedCash = business + personalIncome * 0.75 - 90_000;
    expect(g.businessCash).toBeCloseTo(business, 6);
    expect(g.globalCash).toBeCloseTo(expectedCash, 6);
    expect(g.globalDebtService).toBeCloseTo(y1.debtService + 30_000, 6);
    expect(g.globalDscr).toBeCloseTo(expectedCash / (y1.debtService + 30_000), 9);
  });

  it('more personal debt or spending never raises the global DSCR; more income never lowers it', () => {
    const base = globalCashFlow(hvac, profile({ otherIncome: 40_000, livingExpenses: 70_000, personalDebtPayments: 12_000 })).globalDscr!;
    expect(globalCashFlow(hvac, profile({ otherIncome: 40_000, livingExpenses: 70_000, personalDebtPayments: 20_000 })).globalDscr!).toBeLessThan(base);
    expect(globalCashFlow(hvac, profile({ otherIncome: 40_000, livingExpenses: 95_000, personalDebtPayments: 12_000 })).globalDscr!).toBeLessThan(base);
    expect(globalCashFlow(hvac, profile({ otherIncome: 80_000, livingExpenses: 70_000, personalDebtPayments: 12_000 })).globalDscr!).toBeGreaterThan(base);
  });

  it('with no personal figures it is the business plus the operator salary, and says so', () => {
    const g = globalCashFlow(hvac, defaultProfile());
    expect(g.personalProvided).toBe(false);
    expect(g.personalDebtPayments).toBe(0);
    expect(g.globalDebtService).toBeCloseTo(hvac.years[0].debtService, 6);
  });

  it('the business-only DSCR in the package matches the model', () => {
    const pkg = buildLoanPackage(hvac, defaultProfile());
    expect(pkg.threshold).toBe(1.25);
    expect(pkg.historicalPass).toBe(hvac.historicalDscr! >= 1.25);
  });
});

describe('loan package: personal guaranty summary', () => {
  it('covers the full loan, flags 20%+ owners and shows the year-by-year balance', () => {
    const gu = buildLoanPackage(hvac, profile({ ownershipPct: 0.2 })).guarantee!;
    expect(gu.guarantyRequired).toBe(true);
    expect(buildLoanPackage(hvac, profile({ ownershipPct: 0.19 })).guarantee!.guarantyRequired).toBe(false);
    expect(gu.loanAmount).toBe(hvac.su.seniorLoan);
    expect(gu.sbaGuaranteedPortion).toBeLessThan(gu.loanAmount);
    expect(gu.exposureByYear).toHaveLength(5);
    expect(gu.exposureByYear[0].balance).toBeLessThan(gu.loanAmount);
    for (let k = 1; k < 5; k++) expect(gu.exposureByYear[k].balance).toBeLessThan(gu.exposureByYear[k - 1].balance);
  });

  it('computes liquidity and net worth only from what was entered', () => {
    const none = buildLoanPackage(hvac, defaultProfile()).guarantee!;
    expect(none.liquidAfterClose).toBeNull();
    expect(none.netWorth).toBeNull();
    expect(none.liquidityMonths).toBeNull();
    const p = profile({ liquidAssets: hvac.su.totalEquity + 120_000, otherAssets: 400_000, personalLiabilities: 250_000, livingExpenses: 72_000, personalDebtPayments: 24_000 });
    const gu = buildLoanPackage(hvac, p).guarantee!;
    expect(gu.liquidAfterClose).toBeCloseTo(120_000, 6);
    expect(gu.liquidityMonths).toBeCloseTo(120_000 / 8_000, 9);
    expect(gu.netWorth).toBe(hvac.su.totalEquity + 120_000 + 400_000 - 250_000);
    expect(gu.netWorthToLoan).toBeCloseTo(gu.netWorth! / hvac.su.seniorLoan, 9);
  });

  it('conventional loans get no SBA guaranty section', () => {
    const conv = runModel({ ...hvac.inputs, seniorType: 'conventional' });
    expect(buildLoanPackage(conv, defaultProfile()).guarantee).toBeNull();
  });
});

describe('loan package: stored profile is sanitized', () => {
  it('clamps hostile values and falls back to defaults', () => {
    expect(sanitizeProfile(null)).toEqual(defaultProfile());
    const p = sanitizeProfile({ name: 'x'.repeat(500), ownershipPct: 7, taxRate: -1, livingExpenses: Number.NaN, liquidAssets: Infinity, otherIncome: '5', touched: 'yes' });
    expect(p.name).toHaveLength(120);
    expect(p.ownershipPct).toBe(1);
    expect(p.taxRate).toBe(0);
    expect(p.livingExpenses).toBe(0);
    expect(p.liquidAssets).toBe(0);
    expect(p.otherIncome).toBe(0);
    expect(p.touched).toBe(false);
  });
});

describe('loan package: the printed page', () => {
  const html = (p: GuarantorProfile, m = hvac) => renderToStaticMarkup(createElement(LoanPackageView, { m, profile: p, setProfile: () => {}, onBack: () => {}, say: () => {} }));

  it('shows the loan, cash to close, sources equal to uses and the example label', () => {
    const h = html(defaultProfile());
    expect(h).toContain(usd(hvac.su.seniorLoan));
    expect(h).toContain(usd(hvac.su.totalUses));
    expect(h).toContain(usd(hvac.su.totalSources));
    expect(hvac.su.totalUses).toBeCloseTo(hvac.su.totalSources, 2);
    expect(h).toContain('Illustrative example');
    expect(h).toContain('not provided');
    expect(h).toContain('unlimited personal guaranty');
  });

  it('escapes the guarantor name and prints entered figures', () => {
    const h = html(profile({ name: 'A <b>Guarantor</b>', liquidAssets: 500_000 }));
    expect(h).not.toContain('<b>Guarantor</b>');
    expect(h).toContain('A &lt;b&gt;Guarantor&lt;/b&gt;');
    expect(h).toContain('unverified');
  });
});

describe('loan package: standalone file', () => {
  it('is a full HTML page without the editing form or toolbar', () => {
    const h = loanPackageHtml(hvac, profile({ name: 'Pat Guarantor' }));
    expect(h.startsWith('<!doctype html>')).toBe(true);
    expect(h).toContain('Pat Guarantor');
    expect(h).not.toContain('Guarantor details');
    expect(h).not.toContain('Save as PDF');
  });
});
