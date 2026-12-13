import { readFileSync } from 'node:fs';
import ExcelJS from 'exceljs';
import { expect, test, type Page } from '@playwright/test';
import { kpi, openSample, watchErrors } from './helpers';

const CSV = [
  'Line item,FY2023,FY2024,FY2025,TTM Sep-2026',
  'Gross sales,"2,000,000","2,100,000","2,300,000","2,350,000"',
  'Cost of goods sold,"(900,000)","(950,000)","(1,000,000)","(1,020,000)"',
  'Staff wages,"500,000","520,000","540,000","545,000"',
  "Owner's salary,"+'"150,000","150,000","150,000","150,000"',
  'Rent - owner affiliated LLC,"90,000","90,000","90,000","90,000"',
  'Lawsuit settlement,0,"45,000",0,0',
  'Supplies,"60,000","62,000","64,000","65,000"',
  'Total expenses,0,0,0,0',
].join('\n');

async function nav(page: Page, name: string) {
  await page.getByRole('navigation', { name: 'Workspace' }).getByRole('button', { name, exact: true }).click();
}

test.describe('phase 4: financials, NWC, structure', () => {
  test('QoE: upload a CSV, remap, decide adjustments, push into the model', async ({ page }) => {
    const errors = watchErrors(page);
    await openSample(page, 'hvac');
    await nav(page, 'Financials');
    await expect(page.getByRole('heading', { name: /Financials & quality of earnings/ })).toBeVisible();
    await page.getByTestId('pnl-file').setInputFiles({ name: 'pnl.csv', mimeType: 'text/csv', buffer: Buffer.from(CSV) });
    await expect(page.getByRole('status').filter({ hasText: 'Loaded 8 line items over 4 periods' })).toBeVisible();
    // smart defaults
    await expect(page.getByLabel("Category for Owner's salary")).toHaveValue('owner_comp');
    await expect(page.getByLabel('Category for Total expenses')).toHaveValue('ignore');
    await expect(page.getByLabel('Category for Supplies')).toHaveValue('opex');
    // remap supplies to COGS -> gross margin changes
    const gm = page.getByTestId('fin-summary').locator('tr', { hasText: 'Gross margin' });
    await expect(gm).toContainText('55.0%');
    await page.getByLabel('Category for Supplies').selectOption('cogs');
    await expect(gm).toContainText('52.0%');
    // market rent proposes a related-party adjustment; owner comp + lawsuit proposed automatically
    const rent = page.getByRole('textbox', { name: 'Market rent for the premises (annual)' });
    await rent.fill('70000');
    await rent.blur();
    const ledger = page.getByTestId('ledger');
    await expect(ledger).toContainText('Normalize rent to market (related-party lease)');
    await expect(ledger).toContainText('One-time: Lawsuit settlement');
    const gmPay = page.getByRole('textbox', { name: 'Market pay for a GM replacing the owner' });
    await gmPay.fill('110000');
    await gmPay.blur();
    await page.getByRole('radiogroup', { name: /Decision for Add back owner compensation/ }).getByRole('radio', { name: 'Accept' }).click();
    await page.getByRole('radiogroup', { name: /Decision for Normalize rent/ }).getByRole('radio', { name: 'Accept' }).click();
    await page.getByRole('radiogroup', { name: /Decision for One-time: Lawsuit/ }).getByRole('radio', { name: 'Reject' }).click();
    // user adjustment
    await page.getByRole('button', { name: '+ Add adjustment' }).click();
    await page.getByRole('textbox', { name: 'Adjustment label' }).fill('Excess family payroll');
    for (const per of ['FY2023', 'FY2024', 'FY2025', 'TTM Sep-2026']) {
      const c = page.getByRole('textbox', { name: 'Excess family payroll ' + per });
      await c.fill('10000');
      await c.blur();
    }
    // basis + push
    await page.getByRole('radio', { name: 'TTM' }).click();
    await expect(page.getByText('Not applied', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Use in model' }).click();
    await expect(page.getByText('In the model', { exact: true })).toBeVisible();
    // TTM: revenue 2,350,000; reported EBITDA = 2,350,000 - 1,020,000 - 65,000 - 545,000 - 150,000 - 90,000 = 480,000
    await nav(page, 'Model');
    await page.evaluate(() => document.querySelectorAll('.sidebar details').forEach((d) => ((d as HTMLDetailsElement).open = true)));
    await expect(page.getByLabel('Revenue (last FY)')).toHaveValue('2,350,000');
    await expect(page.getByRole('textbox', { name: /^Reported earnings/ })).toHaveValue('480,000');
    await expect(page.getByRole('textbox', { name: /^Market salary for whoever runs it/ })).toHaveValue('110,000');
    await expect.poll(() => page.$$eval('.sidebar input', (els) => els.map((e) => (e as HTMLInputElement).value))).toContain('Excess family payroll');
    // weighted basis gives a different number
    await nav(page, 'Financials');
    await page.getByRole('radio', { name: 'Weighted 3-2-1' }).click();
    await expect(page.getByText('Not applied', { exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('QoE: templates download, xlsx upload and anomalies', async ({ page }) => {
    const errors = watchErrors(page);
    await openSample(page, 'hvac');
    await nav(page, 'Financials');
    const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Template .csv' }).click()]);
    expect(csv.suggestedFilename()).toBe('searchcase-pnl-template.csv');
    expect(readFileSync(await csv.path(), 'utf8')).toMatch(/^Line item,FY2023,FY2024,FY2025,TTM/);
    const [xl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Template .xlsx' }).click()]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(await xl.path());
    const ws = wb.getWorksheet('P&L')!;
    expect(ws.getCell('A1').value).toBe('Line item');
    // fill the template and upload it back
    const rows: [string, number[]][] = [
      ['Revenue', [1_000_000, 900_000, 800_000, 780_000]],
      ['Cost of goods sold', [400_000, 380_000, 360_000, 350_000]],
      ['Wages & salaries (staff)', [200_000, 200_000, 200_000, 200_000]],
      ['Officer compensation (owner)', [100_000, 100_000, 100_000, 100_000]],
    ];
    const out = new ExcelJS.Workbook();
    const s = out.addWorksheet('P&L');
    s.addRow(['Line item', 'FY2023', 'FY2024', 'FY2025', 'TTM Sep-2026']);
    for (const [l, v] of rows) s.addRow([l, ...v]);
    s.addRow(['Gross profit', { formula: 'B2-B3', result: 600_000 }, 0, 0, 0]);
    const buf = Buffer.from(await out.xlsx.writeBuffer());
    await page.getByTestId('pnl-file').setInputFiles({ name: 'seller.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: buf });
    await expect(page.getByRole('status').filter({ hasText: 'from seller.xlsx' })).toBeVisible();
    await expect(page.getByLabel('Category for Gross profit')).toHaveValue('ignore');
    const an = page.getByTestId('fin-anomalies');
    await expect(an).toContainText('Revenue declining two years running');
    await expect(an).toContainText('EBITDA margin drop');
    // paste path
    await page.getByRole('textbox', { name: /paste from Excel/ }).fill('Item\tFY2024\tFY2025\nSales\t100\t120\nRent\t10\t10');
    await page.getByRole('button', { name: 'Import pasted table' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Loaded 2 line items over 2 periods' })).toBeVisible();
    // bad paste shows an error
    await page.getByRole('textbox', { name: /paste from Excel/ }).fill('just words\nmore words');
    await page.getByRole('button', { name: 'Import pasted table' }).click();
    await expect(page.getByRole('alert')).toContainText(/No numeric period columns/);
    expect(errors).toEqual([]);
  });

  test('NWC peg: trailing average, true-up into sources & uses', async ({ page }) => {
    const errors = watchErrors(page);
    await openSample(page, 'hvac');
    const cashBefore = await kpi(page, 'Cash to close').innerText();
    await nav(page, 'Financials');
    await page.getByRole('tab', { name: 'Working capital peg' }).click();
    await page.getByRole('button', { name: 'Blank (4 quarters)' }).click();
    const cell = async (label: string, v: string) => {
      const c = page.getByRole('textbox', { name: label, exact: true });
      await c.fill(v);
      await c.blur();
    };
    const q = [
      ['Q1', 300000, 100000, 120000, 30000],
      ['Q2', 320000, 110000, 130000, 30000],
      ['Q3', 280000, 90000, 110000, 30000],
      ['Q4', 300000, 100000, 120000, 30000],
    ] as const;
    for (const [l, ar, inv, ap, acc] of q) {
      await cell('Accounts receivable ' + l, String(ar));
      await cell('Inventory ' + l, String(inv));
      await cell('Accounts payable ' + l, String(ap));
      await cell('Accrued liabilities ' + l, String(acc));
    }
    // peg = avg(250k, 270k, 230k, 250k) = 250k; closing = 310k + 100k - 120k - 30k = 260k -> +10k
    await cell('Accounts receivable Est. closing', '310000');
    await cell('Inventory Est. closing', '100000');
    await cell('Accounts payable Est. closing', '120000');
    await cell('Accrued liabilities Est. closing', '30000');
    const sum = page.getByTestId('nwc-summary');
    await expect(sum).toContainText('$250,000');
    await expect(sum).toContainText('+$10,000');
    await page.getByRole('button', { name: 'Apply true-up to sources & uses' }).click();
    await expect(page.getByTestId('nwc-uses')).toContainText('NWC true-up at close (est.)');
    await expect(page.getByText('In sources & uses', { exact: true })).toBeVisible();
    await nav(page, 'Model');
    await expect(kpi(page, 'Cash to close')).not.toHaveText(cashBefore);
    await expect(page.locator('.tbl--su')).toContainText('NWC true-up');
    expect(errors).toEqual([]);
  });

  test('Structure: asset allocation, seller view, negotiation apply', async ({ page }) => {
    const errors = watchErrors(page);
    await openSample(page, 'hvac');
    await nav(page, 'Structure');
    await expect(page.locator('.disclaimer')).toContainText('Not tax advice');
    await expect(page.getByRole('link', { name: 'IRS Publication 544' })).toHaveAttribute('href', 'https://www.irs.gov/publications/p544');
    await page.getByRole('radio', { name: 'Asset purchase' }).click();
    for (const [l, v] of [['Class IV: inventory', '150000'], ['Class V: equipment & vehicles', '300000'], ['Class VI: non-compete', '50000']]) {
      const f = page.getByRole('textbox', { name: l });
      await f.fill(v);
      await f.blur();
    }
    await expect(page.getByTestId('goodwill')).toHaveText('$1,450,000');
    const shield = page.getByTestId('shield-table');
    await expect(shield.locator('tr', { hasText: 'Equipment depreciation' })).toContainText('$300K');
    await page.getByRole('radio', { name: '7-yr MACRS' }).click();
    await expect(shield.locator('tr', { hasText: 'Equipment depreciation' })).toContainText('$43K');
    const seller = page.getByTestId('seller-table');
    await expect(seller.locator('tbody tr')).toHaveCount(8);
    const caBefore = await seller.locator('tbody tr').first().locator('td').nth(6).innerText();
    await page.getByRole('combobox', { name: 'State' }).selectOption('tx');
    await expect(seller.locator('tbody tr').first().locator('td').nth(6)).not.toHaveText(caBefore);
    // negotiation
    const best = page.getByTestId('neg-best');
    await expect(best).toContainText('$');
    const irr = page.getByRole('textbox', { name: 'Buyer IRR at least' });
    await irr.fill('500');
    await irr.blur();
    await expect(best).toContainText('None');
    await irr.fill('25');
    await irr.blur();
    await page.getByTestId('neg-top').getByRole('button', { name: 'Apply' }).first().click();
    await expect(page.getByRole('status').filter({ hasText: /^Applied:/ })).toBeVisible();
    await nav(page, 'Model');
    await expect(kpi(page, 'Price')).not.toHaveText('$1.95M');
    expect(errors).toEqual([]);
  });

  test('Excel export and memo include the QoE ledger, NWC and structure', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('#view=financials&example=hvac');
    await page.getByRole('button', { name: 'Example with adjustments' }).click();
    await page.getByRole('button', { name: 'Use in model' }).click();
    await page.getByRole('tab', { name: 'Working capital peg' }).click();
    await page.getByRole('button', { name: 'Load 12-month example' }).click();
    await page.getByRole('button', { name: 'Apply true-up to sources & uses' }).click();
    await nav(page, 'Structure');
    await page.getByRole('radio', { name: 'Asset purchase' }).click();
    await nav(page, 'Model');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export .xlsx' }).click()]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(await dl.path());
    const q = wb.getWorksheet('QoE')!;
    expect(q).toBeTruthy();
    const text: string[] = [];
    q.eachRow((r) => r.eachCell((c) => typeof c.value === 'string' && text.push(c.value)));
    expect(text).toContain('Add back owner compensation (Officer compensation)');
    expect(text).toContain('Accepted');
    expect(wb.getWorksheet('NWC')).toBeTruthy();
    const inputs = wb.getWorksheet('Inputs')!;
    let ts = '';
    inputs.eachRow((r) => {
      if (String(r.getCell(1).value).startsWith('Buyer tax structure')) ts = String(r.getCell(2).value);
    });
    expect(ts).toBe('Asset');
    const src: string[] = [];
    wb.getWorksheet('Sources')!.eachRow((r) => src.push(String(r.getCell(2).value)));
    expect(src.join(' ')).toContain('https://www.irs.gov/instructions/i8594');
    // memo
    await page.getByRole('button', { name: /Documents/ }).click();
    await page.getByRole('button', { name: /One-page memo/ }).click();
    await expect(page.locator('.memo__qoe')).toContainText('Quality of earnings (TTM Sep-2026)');
    await expect(page.locator('.memo__qoe')).toContainText('Add back owner compensation');
    await expect(page.locator('.memo')).toContainText('Asset purchase');
    await expect(page.locator('.memo')).toContainText('NWC peg');
    expect(errors).toEqual([]);
  });

  test('new views fit a phone screen', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    const errors = watchErrors(page);
    await page.goto('#view=financials&example=hvac');
    await page.getByRole('button', { name: 'Example with adjustments' }).click();
    await expect(page.getByTestId('ledger')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.getByRole('tab', { name: 'Working capital peg' }).click();
    await page.getByRole('button', { name: 'Load 12-month example' }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.goto('#view=structure&example=hvac');
    await expect(page.getByTestId('neg-heat')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(errors).toEqual([]);
    await ctx.close();
  });

  test('deep links and share links keep the workbench state', async ({ page, context }) => {
    await page.goto('#view=financials&example=hvac');
    await page.getByRole('button', { name: 'Example with adjustments' }).click();
    await expect(page.getByTestId('ledger')).toBeVisible();
    await nav(page, 'Model');
    await page.getByRole('button', { name: 'Copy share link' }).click();
    const url = await page.evaluate(() => navigator.clipboard.readText());
    const fresh = await context.newPage();
    await fresh.goto(url.replace(/#/, '#view=financials&'));
    await expect(fresh.getByTestId('ledger')).toContainText('Normalize rent to market');
    await expect(fresh.getByRole('radiogroup', { name: /Decision for Add back owner compensation/ }).getByRole('radio', { name: 'Accept' })).toHaveAttribute('aria-checked', 'true');
    await fresh.goto(url.replace(/#/, '#view=structure&'));
    await expect(fresh.getByRole('heading', { name: 'Deal structure & taxes' })).toBeVisible();
  });
});
