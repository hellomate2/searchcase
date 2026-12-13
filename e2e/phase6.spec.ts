import ExcelJS from 'exceljs';
import { expect, test, type Page } from '@playwright/test';
import { openSample, tab, watchErrors } from './helpers';

async function nav(page: Page, name: string) {
  await page.getByRole('navigation', { name: 'Workspace' }).getByRole('button', { name, exact: true }).click();
}

async function startExample(page: Page) {
  await nav(page, 'Own');
  await page.getByTestId('own-close').fill('2027-01');
  await page.getByTestId('own-example').click();
  await expect(page.getByTestId('variance-table')).toBeVisible();
}

const CSV = ['Month,Revenue,EBITDA,Capex,Cash', ...Array.from({ length: 9 }, (_, k) => '2027-' + String(k + 1).padStart(2, '0') + ',"$' + (280000 - k * 6000).toLocaleString('en-US') + '",' + (44000 - k * 2500) + ',5000,' + (200000 - k * 15000))].join('\n');

test.describe('phase 6: add-ons, own mode, board pack', () => {
  test('add-on acquisitions flow into value creation, projections, the share link and Excel', async ({ page }) => {
    const errors = watchErrors(page);
    await openSample(page, 'hvac');
    await page.getByRole('button', { name: '+ Add an add-on acquisition' }).click();
    await expect(page.getByTestId('addon-summary-0')).toBeVisible();
    await tab(page, 'Value creation');
    await expect(page.getByTestId('vc-split')).toBeVisible();
    await expect(page.getByTestId('addon-table')).toContainText('Add-on 1');
    await expect(page.locator('figure svg[aria-label*="Add-on multiple arbitrage"]')).toHaveCount(1);
    await expect(page.getByTestId('addon-returns')).toContainText('Platform only');
    await tab(page, 'Projections');
    await expect(page.locator('#root')).toContainText('Add-on debt service');
    // survives a reload (state is in the URL, written after a short debounce)
    await page.waitForTimeout(800);
    await page.reload();
    await tab(page, 'Value creation');
    await expect(page.getByTestId('addon-table')).toContainText('Add-on 1');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export .xlsx' }).click()]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(await dl.path());
    const names = (wb as unknown as { definedNames: { model: { name: string }[] } }).definedNames.model.map((n) => n.name);
    for (const n of ['AoOn1', 'AoMult3', 'AoPayoff', 'BrArbitrage', 'BrEnd']) expect(names).toContain(n);
    const labels: string[] = [];
    wb.getWorksheet('Inputs')!.eachRow((r) => r.eachCell((c) => typeof c.value === 'string' && labels.push(c.value)));
    expect(labels.join(' ')).toContain('Add-on acquisitions');
    expect(errors).toEqual([]);
  });

  test('own mode: illustrative actuals, covenants, early warning and runway', async ({ page }) => {
    const errors = watchErrors(page);
    await openSample(page, 'hvac');
    await startExample(page);
    await expect(page.locator('.banner')).toContainText('Illustrative actuals');
    await expect(page.getByTestId('variance-table').locator('tbody tr')).toHaveCount(15);
    await expect(page.getByTestId('own-dscr')).toContainText('1.58x'); // 7.25% Prime (Dec 10, 2026)
    await expect(page.getByTestId('own-warning')).toContainText('Q3 2028');
    await expect(page.getByTestId('own-warning-text')).toContainText('DSCR covenant fails at the Q3 2028 test');
    await expect(page.getByTestId('covenant-table').locator('tbody tr')).toHaveCount(5);
    await expect(page.getByTestId('covenant-table')).not.toContainText('Breach');
    // a tighter covenant fails today
    const min = page.getByRole('textbox', { name: 'Minimum DSCR' });
    await min.fill('1.7');
    await min.blur();
    await expect(page.getByTestId('covenant-table')).toContainText('Breach');
    await expect(page.getByTestId('own-warning')).toContainText('In breach');
    // annual testing
    await page.getByRole('radio', { name: 'Annually' }).click();
    await expect(page.getByTestId('covenant-table').locator('tbody tr')).toHaveCount(1);
    // edit a cell
    const cell = page.getByRole('textbox', { name: 'Mar 2028 EBITDA' });
    await cell.fill('(10,000)');
    await cell.blur();
    await expect(page.getByRole('textbox', { name: 'Mar 2028 EBITDA' })).toHaveValue('-10000');
    await expect(page.locator('.banner')).toHaveCount(0);
    // persists through a reload (the URL updates after a short debounce)
    await expect(page).toHaveURL(/view=own/);
    await page.waitForTimeout(800);
    await page.reload();
    await expect(page.getByRole('textbox', { name: 'Mar 2028 EBITDA' })).toHaveValue('-10000');
    expect(errors).toEqual([]);
  });

  test('own mode: CSV import, paste, bad files, add a month and stop tracking', async ({ page }) => {
    const errors = watchErrors(page);
    await openSample(page, 'hvac');
    await nav(page, 'Own');
    await page.getByTestId('own-close').fill('2027-01');
    await page.getByTestId('own-start').click();
    await page.getByTestId('actuals-file').setInputFiles({ name: 'actuals.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
    await expect(page.getByTestId('variance-table').locator('tbody tr')).toHaveCount(9);
    await expect(page.getByRole('textbox', { name: 'Sep 2027 revenue' })).toHaveValue('232000');
    await expect(page.getByTestId('own-runway')).toContainText('months');
    await expect(page.getByTestId('runway-text')).toContainText('−$15,000/month');
    await page.getByTestId('actuals-file').setInputFiles({ name: 'bad.csv', mimeType: 'text/csv', buffer: Buffer.from('Revenue,EBITDA\n1,2') });
    await expect(page.getByTestId('actuals-error')).toContainText('Period');
    await expect(page.getByTestId('variance-table').locator('tbody tr')).toHaveCount(9);
    await page.getByRole('button', { name: 'Paste from a spreadsheet' }).click();
    await page.getByTestId('actuals-paste').fill('Quarter\tRevenue\tEBITDA\nQ1 2027\t840000\t130000\nQ2 2027\t860000\t120000');
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    await expect(page.getByTestId('variance-table').locator('tbody tr')).toHaveCount(2);
    await page.getByTestId('add-period').click();
    await expect(page.getByTestId('variance-table')).toContainText('Q3 2027');
    await expect(page.getByTestId('covenant-table').locator('tbody tr')).toHaveCount(3);
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export .csv' }).click()]);
    expect(dl.suggestedFilename()).toMatch(/actuals\.csv$/);
    await page.getByRole('button', { name: 'Stop tracking' }).click();
    await expect(page.getByTestId('own-start')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('board pack: quarters, prompts, copyable investor update and a print layout', async ({ page, context }) => {
    const errors = watchErrors(page);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openSample(page, 'hvac');
    await startExample(page);
    await page.getByTestId('open-board').click();
    await expect(page.getByTestId('board-pack')).toContainText('Q1 2028');
    await expect(page.getByTestId('board-quarter').locator('option')).toHaveCount(5);
    await expect(page.getByTestId('board-prompts').locator('li')).toHaveCount(6);
    await expect(page.getByTestId('board-prompts')).toContainText('Adj. EBITDA missed plan');
    await expect(page.getByTestId('board-covenants')).toContainText('Pass');
    await expect(page.getByTestId('board-cap')).toContainText('Lenders');
    await expect(page.locator('[data-testid=board-pack] figure svg[aria-label*="Equity value bridge"]')).toHaveCount(1);
    await page.getByTestId('board-quarter').selectOption({ label: 'Q2 2027' });
    await expect(page.getByTestId('board-pack')).toContainText('Board of directors · Q2 2027');
    await expect(page.getByTestId('update-subject')).toHaveValue(/Q2 2027 investor update/);
    const body = await page.getByTestId('update-body').inputValue();
    expect(body).toContain('LTM adj. EBITDA');
    expect(body).not.toMatch(/NaN|undefined|Infinity/);
    await page.getByTestId('copy-update').click();
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    expect(clip.startsWith('Subject: ')).toBe(true);
    expect(clip).toContain(body.slice(0, 40));
    // print: chrome hidden, pack visible
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.topbar')).toBeHidden();
    await expect(page.locator('.page--board .page__head')).toBeHidden();
    await expect(page.getByTestId('update-body')).toBeHidden();
    await expect(page.getByTestId('board-pack')).toBeVisible();
    await page.emulateMedia({ media: 'screen' });
    expect(errors).toEqual([]);
  });

  test('pipeline: a closed deal opens straight into actuals', async ({ page }) => {
    const errors = watchErrors(page);
    await openSample(page, 'laundromat');
    await nav(page, 'Pipeline');
    await page.getByRole('button', { name: 'Add the current deal' }).click();
    const card = page.locator('.pcard').filter({ hasText: 'aundromat' });
    await expect(card.getByTestId('track-actuals')).toHaveCount(0);
    const closedCol = page.locator('.col').filter({ has: page.locator('h2', { hasText: /^Closed/ }) });
    for (let k = 0; k < 10 && (await closedCol.locator('.pcard', { hasText: 'aundromat' }).count()) === 0; k++) await card.getByRole('button', { name: /forward/ }).click();
    await card.getByTestId('track-actuals').click();
    await expect(page.locator('h1')).toHaveText('Own: actuals & covenants');
    await expect(page.getByTestId('own-start')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('own and board pack fit a phone screen', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    const errors = watchErrors(page);
    await page.goto('#example=hvac&view=own');
    await page.getByTestId('own-close').fill('2027-01');
    await page.getByTestId('own-example').click();
    await expect(page.getByTestId('variance-table')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.getByTestId('open-board').click();
    await expect(page.getByTestId('board-pack')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(errors).toEqual([]);
    await ctx.close();
  });
});
