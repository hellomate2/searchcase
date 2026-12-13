import { expect, test, type Page } from '@playwright/test';
import LZString from 'lz-string';
import { tab, watchErrors } from './helpers';

// Adversarial QA: hostile share links and imports must never crash the app or show NaN / Infinity.
const enc = (o: unknown) => LZString.compressToEncodedURIComponent(JSON.stringify(o));
const VIEWS = ['financials', 'structure', 'memo', 'loi', 'compare', 'pipeline', 'own', 'board'];
const RESULT_TABS = ['Overview', 'Projections', 'Debt', 'Returns', 'Value creation', 'Sensitivity', 'Risk', 'Industry data', 'Red flags', 'Diligence'];

async function noJunk(page: Page, where: string) {
  const text = await page.locator('#root').innerText();
  for (const bad of ['NaN', 'Infinity', 'undefined', '[object Object]']) expect(text.includes(bad), where + ' shows "' + bad + '"').toBe(false);
}

const HOSTILE: Record<string, unknown> = {
  huge: { purchasePrice: 1e308, revenue: 1e308, reportedEarnings: -1e308, holdYears: 1e9, sellerNoteStandbyYears: 1e9, sellerNoteTermYears: 1e12, consultingMonths: 1e15, consultingTotal: 1e300 },
  negative: { purchasePrice: -5e6, revenue: -1, equityPct: -3, sellerNotePct: -1, exitMultiple: -10, taxRate: -2, primeRate: -0.5, workingCapital: -1e6, closingCosts: -1e6 },
  wrongTypes: { purchasePrice: 'abc', revenue: null, seniorType: 'payday', mode: 42, addbacks: 'x', taxStructure: { a: 1 }, scenario: [], financials: 'oops', nwc: [1, 2, 3] },
  zeros: { revenue: 0, reportedEarnings: 0, purchasePrice: 0, addbacks: [], operatorSalary: 0 },
  hostileOwn: {
    addOns: [{ year: -3, multiple: 1e9, ebitda: 1e300, revenue: -1, debtPct: 9, debtTermYears: 1e9, synergies: 'x' }, 'x', null, { year: 2, ebitda: -5e5, multiple: 0 }, { year: 3 }, { year: 4 }],
    own: { closeMonth: '2027-01', frequency: 'weekly', dscrMin: 'a', leverageMax: 1e9, markMultiple: -5, minCash: 1e300, periods: [{ period: '2027-01', revenue: 1e300, ebitda: -1e300, cash: 'x' }, { period: '2027-02', revenue: 0, ebitda: 0, capex: -1e9 }, { period: '2027-03', revenue: null }, { period: '<script>', revenue: 1 }, { period: '2027-Q2', revenue: 1 }] },
  },
  zeroOwn: { revenue: 0, purchasePrice: 0, own: { closeMonth: '2027-01', periods: Array.from({ length: 15 }, (_, k) => ({ period: '2027-' + String((k % 12) + 1).padStart(2, '0'), revenue: 0, ebitda: 0, cash: 0 })) } },
  overOne: { equityPct: 5, sellerNotePct: 3, addbackHaircut: 9, intangiblePct: 7, topCustomerPct: 40, revenueGrowth: 50, marginChange: 3 },
};

test.describe('adversarial inputs', () => {
  for (const [name, deal] of Object.entries(HOSTILE)) {
    test('hostile share link "' + name + '": every tab and view renders without NaN or errors', async ({ page }) => {
      const errors = watchErrors(page);
      const d = enc(deal);
      await page.goto('#d=' + d);
      await expect(page.locator('.kpis')).toBeVisible();
      for (const t of RESULT_TABS) {
        await tab(page, t);
        await noJunk(page, name + ' / ' + t);
      }
      for (const v of VIEWS) {
        await page.goto('#view=' + v + '&d=' + d);
        await page.waitForTimeout(150);
        await noJunk(page, name + ' / ' + v);
      }
      expect(errors).toEqual([]);
    });
  }

  test('garbage hashes fall back to a working deal', async ({ page }) => {
    const errors = watchErrors(page);
    for (const h of ['#d=%%%', '#d=' + 'x'.repeat(5000), '#d=' + enc(null), '#d=' + enc([1, 2]), '#view=nope&d=', '#example=nope']) {
      await page.goto('about:blank');
      await page.goto('/' + h);
      await expect(page.locator('.kpis')).toBeVisible();
      await noJunk(page, h.slice(0, 20));
    }
    expect(errors).toEqual([]);
  });

  test('corrupt JSON import is rejected; a 100-card export imports cleanly', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('#view=pipeline');
    const input = page.locator('input[type=file][accept*="json"]');
    for (const [label, body] of [['corrupt', '{"app":"searchcase","version":1,'], ['wrong app', '{"app":"other"}'], ['proto', '{"app":"searchcase","version":1,"checklists":{"__proto__":{"items":{}}},"pipeline":[{"id":"p","name":"Proto test","stage":"__proto__"}]}']] as const) {
      await input.setInputFiles({ name: label + '.json', mimeType: 'application/json', buffer: Buffer.from(body) });
      await page.waitForTimeout(200);
      await noJunk(page, 'import ' + label);
    }
    const cards = Array.from({ length: 100 }, (_, k) => ({ id: 'card' + k, name: 'Deal ' + (k + 1), stage: ['sourced', 'nda', 'cim', 'loi'][k % 4], notes: 'n'.repeat(k), nextStep: '', nextDate: '', broker: '', createdAt: k, updatedAt: k }));
    await input.setInputFiles({ name: 'big.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'searchcase', version: 1, exportedAt: '', pipeline: cards, savedDeals: [], checklists: {} })) });
    await expect(page.getByText('Deal 100', { exact: true })).toBeVisible();
    await expect(page.getByText('Deal 1', { exact: true })).toBeVisible();
    await noJunk(page, 'pipeline 100');
    expect(errors).toEqual([]);
  });

  test('the same numbers appear on the Overview, Structure, memo and LOI', async ({ page }) => {
    await page.goto('#example=hvac');
    const irr = (await page.locator('.kpis .kpi').filter({ hasText: /IRR/ }).first().locator('b').innerText()).trim();
    await page.goto('#example=hvac&view=memo');
    await page.goto('#view=memo');
    const memoKpi = await page.locator('.memo__kpis').innerText();
    expect(memoKpi).toContain(irr);
    const offer = (await page.locator('.memo__kpis > div').first().locator('b').innerText()).trim();
    await page.goto('#view=structure');
    // HVAC uses the simple buyer tax, so the table says why its IRRs differ; the current row only highlights for asset/stock.
    await expect(page.getByTestId('simple-tax-note')).toBeVisible();
    await expect(page.locator('[data-testid=seller-table] tr.is-current')).toHaveCount(0);
    await page.getByText('Asset purchase', { exact: true }).click();
    const cur = page.locator('[data-testid=seller-table] tr.is-current');
    await expect(cur).toHaveCount(1);
    await page.goto('#view=model');
    const irrAsset = (await page.locator('.kpis .kpi').filter({ hasText: /IRR/ }).first().locator('b').innerText()).trim();
    await page.goto('#view=structure');
    await expect(page.locator('[data-testid=seller-table] tr.is-current')).toContainText(irrAsset);
    await page.goto('#view=loi');
    await expect(page.locator('#root')).toContainText(offer);
  });
});
