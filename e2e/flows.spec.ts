import { readFileSync } from 'node:fs';
import ExcelJS from 'exceljs';
import { expect, test } from '@playwright/test';
import { kpi, openSample, tab, watchErrors } from './helpers';

test.describe('core flows', () => {
  test('loads each sample deal and labels it as an example', async ({ page }) => {
    const errors = watchErrors(page);
    await openSample(page, 'hvac');
    await expect(page.locator('h1')).toContainText('HVAC');
    await expect(page.locator('.banner')).toContainText(/example/i);
    await expect(kpi(page, 'Price')).toHaveText('$1.95M');
    await expect(kpi(page, 'Year-1 DSCR')).toHaveText(/^\d\.\d\dx$/);
    for (const [id, word] of [['dental', 'dental'], ['b2b', 'IT'], ['laundromat', 'aundromat']] as const) {
      await page.selectOption('#deal-picker', id);
      await expect(page.locator('h1')).toContainText(word);
    }
    expect(errors).toEqual([]);
  });

  test('import a listing: review with confidence, edit, then a new deal is created', async ({ page }) => {
    const errors = watchErrors(page);
    await openSample(page, 'hvac');
    await page.getByRole('button', { name: 'Paste listing' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel('Listing text').fill('Asking Price: $1,250,000\nGross Revenue: $2,400,000\nCash Flow (SDE): $410,000\nEstablished: 2011');
    const review = dlg.getByTestId('listing-review');
    await expect(review.locator('[data-field=askingPrice]')).toContainText('High');
    await expect(review.locator('[data-field=askingPrice] input')).toHaveValue('1,250,000');
    await expect(review.locator('[data-field=ebitda]')).toContainText('Not found');
    // Edit one field: it is marked as edited and flows into the deal.
    await review.locator('[data-field=revenue] input').fill('2,500,000');
    await expect(review.locator('[data-field=revenue]')).toContainText('Edited by you');
    await dlg.getByRole('button', { name: 'Create deal from listing' }).click();
    await expect(page.getByLabel('Asking price')).toHaveValue('1,250,000');
    await expect(page.getByLabel('Revenue (last FY)')).toHaveValue('2,500,000');
    await expect(kpi(page, 'Price')).toHaveText('$1.25M');
    await expect(page.locator('.banner')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('import a listing: the button stays off until price, revenue and earnings are present, and warnings show', async ({ page }) => {
    await openSample(page, 'hvac');
    await page.getByRole('button', { name: 'Paste listing' }).click();
    const dlg = page.getByRole('dialog');
    const create = dlg.getByRole('button', { name: 'Create deal from listing' });
    await expect(create).toBeDisabled();
    await dlg.getByLabel('Listing text').fill('Asking Price: $400,000\nRevenue: $300,000');
    await expect(dlg.getByTestId('listing-missing')).toContainText('SDE (cash flow) or EBITDA');
    await expect(create).toBeDisabled();
    await dlg.getByLabel('SDE / cash flow').fill('$90K');
    await expect(create).toBeEnabled();
    await dlg.getByLabel('Listing text').fill('Asking Price: $150,000\nRevenue: $400,000\nSDE: $900,000');
    await expect(dlg.getByTestId('listing-warnings')).toContainText('larger than revenue');
  });

  test('editing an input updates the KPIs and red flags', async ({ page }) => {
    await openSample(page, 'hvac');
    const dscrBefore = await kpi(page, 'Year-1 DSCR').innerText();
    const price = page.getByRole('textbox', { name: /^Purchase price/ });
    await price.fill('3500000');
    await price.blur();
    await expect(kpi(page, 'Price')).toHaveText('$3.50M');
    await expect(kpi(page, 'Year-1 DSCR')).not.toHaveText(dscrBefore);
    expect(parseFloat(await kpi(page, 'Year-1 DSCR').innerText())).toBeLessThan(parseFloat(dscrBefore));
    await tab(page, 'Red flags');
    await expect(page.locator('.panel')).toContainText(/DSCR/);
  });

  test('share link round-trips the whole deal', async ({ page, context }) => {
    await openSample(page, 'dental');
    const name = page.getByLabel('Deal name');
    await name.fill('Round trip dental');
    const price = page.getByRole('textbox', { name: /^Purchase price/ });
    await price.fill('1777000');
    await price.blur();
    await page.getByRole('button', { name: 'Copy share link' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Link copied' })).toBeVisible();
    const url = await page.evaluate(() => navigator.clipboard.readText());
    expect(url).toMatch(/#d=/);
    const fresh = await context.newPage();
    await fresh.goto(url);
    await expect(fresh.locator('h1')).toHaveText('Round trip dental');
    await expect(kpi(fresh, 'Price')).toHaveText('$1.78M');
    await fresh.evaluate(() => document.querySelectorAll('.sidebar details').forEach((d) => ((d as HTMLDetailsElement).open = true)));
    await expect(fresh.getByRole('textbox', { name: /^Purchase price/ })).toHaveValue('1,777,000');
    await expect(kpi(fresh, 'Year-1 DSCR')).toHaveText(await kpi(page, 'Year-1 DSCR').innerText());
    // A tampered link must not break the app.
    await fresh.goto('/#d=not-a-real-deal');
    await expect(fresh.locator('.kpis')).toBeVisible();
  });

  test('Excel export downloads a live-formula workbook', async ({ page }, info) => {
    await openSample(page, 'hvac');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export .xlsx' }).click()]);
    expect(dl.suggestedFilename()).toMatch(/\.xlsx$/);
    const path = info.outputPath('model.xlsx');
    await dl.saveAs(path);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(readFileSync(path) as unknown as ArrayBuffer);
    const names = wb.worksheets.map((w) => w.name);
    expect(names).toEqual(expect.arrayContaining(['Inputs', 'Loan schedule']));
    let formulas = 0;
    wb.eachSheet((ws) => ws.eachRow((row) => row.eachCell((c) => { if (c.type === ExcelJS.ValueType.Formula) formulas++; })));
    expect(formulas).toBeGreaterThan(500);
    const inputs = wb.getWorksheet('Inputs')!;
    let found = false;
    inputs.eachRow((row) => { if (String(row.getCell(1).value).startsWith('NAICS code')) found = row.getCell(2).value === '238220'; });
    expect(found).toBe(true);
  });

  test('Monte Carlo runs in the browser and is repeatable', async ({ page }) => {
    const errors = watchErrors(page);
    await openSample(page, 'hvac');
    await tab(page, 'Risk');
    await expect(page.locator('.mc-status')).toContainText('2,000 runs · seed 20270101', { timeout: 20_000 });
    const tiles = await page.locator('.mc-tiles').innerText();
    expect(tiles).toMatch(/Loses money/);
    await expect(page.locator('.mc-overlay')).toContainText('Industry default overlay on');
    await page.getByText('Simulation settings').click();
    const runs = page.getByRole('textbox', { name: 'Runs', exact: true });
    await runs.fill('500');
    await runs.blur();
    await expect(page.locator('.mc-status')).toContainText('500 runs', { timeout: 20_000 });
    await runs.fill('2000');
    await runs.blur();
    await expect(page.locator('.mc-status')).toContainText('2,000 runs', { timeout: 20_000 });
    expect(await page.locator('.mc-tiles').innerText()).toBe(tiles);
    expect(errors).toEqual([]);
  });

  test('compare ranks the four examples', async ({ page }) => {
    await openSample(page, 'hvac');
    await page.getByRole('button', { name: 'Compare', exact: true }).click();
    await page.getByRole('button', { name: 'Compare the four examples' }).click();
    const table = page.locator('.cmp-table');
    await expect(table).toBeVisible({ timeout: 30_000 });
    await expect(table.locator('thead th')).toHaveCount(5);
    await expect(table.locator('.is-best').first()).toBeVisible();
    await expect(table).toContainText(/risk-adjusted score/i);
  });

  test('pipeline: add, move, persist and reopen a deal', async ({ page }) => {
    await openSample(page, 'laundromat');
    await page.getByRole('button', { name: /^Pipeline/ }).click();
    await page.getByRole('button', { name: 'Add the current deal' }).click();
    const card = page.locator('.pcard').filter({ hasText: 'aundromat' });
    await expect(card).toHaveCount(1);
    await card.getByRole('button', { name: /forward/ }).click();
    await card.getByRole('button', { name: /forward/ }).click();
    const col = () => page.locator('.col').filter({ has: page.locator('.pcard', { hasText: 'aundromat' }) }).locator('h2');
    const stage = (await col().textContent()) ?? '';
    expect(stage).not.toMatch(/Sourced/i);
    await page.reload();
    await page.getByRole('button', { name: /^Pipeline/ }).click();
    await expect(col()).toHaveText(stage);
    await page.locator('.pcard').filter({ hasText: 'aundromat' }).getByRole('button', { name: 'Open model' }).click();
    await expect(page.locator('h1')).toContainText('aundromat');
  });

  test('LOI drafter fills terms and downloads a .docx', async ({ page }) => {
    await openSample(page, 'hvac');
    await page.getByRole('button', { name: /Documents/ }).click();
    await page.getByRole('button', { name: /LOI draft/ }).click();
    await expect(page.locator('.loi')).toBeVisible();
    await page.getByLabel('Buyer (your name)').fill('Jane Searcher');
    await page.getByLabel('Seller', { exact: true }).fill('Sam Seller');
    await expect(page.locator('.loi')).toContainText('Jane Searcher');
    await expect(page.locator('.loi')).toContainText('$1,950,000');
    await expect(page.locator('.loi')).toContainText(/not legal, tax or financial advice/i);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .docx' }).click()]);
    expect(dl.suggestedFilename()).toMatch(/\.docx$/);
  });

  test('industry data panel uses real SBA history and feeds the red flags', async ({ page }) => {
    const errors = watchErrors(page);
    await openSample(page, 'hvac');
    await tab(page, 'Industry data');
    await expect(page.locator('.ind-kpis')).toContainText('12,692');
    await expect(page.locator('.ind-kpis')).toContainText('6.4%');
    await expect(page.locator('#naics-pick')).toHaveValue('238220');
    await page.selectOption('#ind-state', 'TX');
    await expect(page.getByRole('heading', { name: 'Who lends here in TX' })).toBeVisible();
    await page.getByRole('switch', { name: /historical charge-off/ }).check({ force: true });
    await page.getByRole('switch', { name: /historical charge-off/ }).uncheck({ force: true });
    await tab(page, 'Red flags');
    await expect(page.locator('.panel')).not.toContainText('Industry SBA charge-off rate');
    await tab(page, 'Industry data');
    await page.fill('#naics-q', 'full service restaurant');
    await page.selectOption('#naics-pick', '722511');
    await page.getByRole('switch', { name: /historical charge-off/ }).check({ force: true });
    await tab(page, 'Red flags');
    await expect(page.locator('.panel')).toContainText('Industry SBA charge-off rate 10.2%');
    expect(errors).toEqual([]);
  });

  test('mobile layout does not scroll sideways', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await openSample(page, 'hvac');
    for (const t of ['Overview', 'Risk', 'Industry data', 'Diligence']) {
      await tab(page, t);
      await page.waitForTimeout(150);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    }
    await ctx.close();
  });
});
