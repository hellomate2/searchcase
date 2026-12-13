import { expect, test } from '@playwright/test';
import { watchErrors } from './helpers';

// Phase 9: lender-ready SBA loan package (print to PDF).
test.describe('phase 9: SBA loan package', () => {
  test('opens from the Documents menu, global DSCR responds to personal figures, and the print layout hides the form', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('#example=hvac');
    await expect(page.locator('.kpis')).toBeVisible();
    await page.getByRole('button', { name: /Documents/ }).click();
    await page.getByRole('button', { name: /SBA loan package/ }).click();
    const doc = page.getByRole('article', { name: 'Lender package' });
    await expect(doc).toContainText('SBA 7(a) loan package');
    await expect(doc).toContainText('Illustrative example');
    await expect(doc).toContainText('Sources & uses');
    await expect(doc).toContainText('Global cash flow');
    await expect(doc).toContainText('Personal guaranty summary');
    await expect(doc).toContainText('not provided');
    const kpi = doc.locator('.memo__kpis > div').filter({ hasText: 'Global DSCR' }).locator('b');
    const before = await kpi.innerText();

    await page.getByLabel('Guarantor name').fill('Example Guarantor');
    for (const [label, v] of [['Household living expenses (annual)', '95,000'], ['Personal debt payments (annual)', '30,000'], ['Liquid assets (cash, brokerage)', '400,000']] as const) {
      const f = page.getByLabel(label);
      await f.fill(v);
      await f.blur();
    }
    await expect(doc).toContainText('Example Guarantor');
    expect(await kpi.innerText()).not.toBe(before);
    await expect(doc).toContainText('months of household expenses');
    await expect(doc).not.toContainText('operator salary only');

    // The figures persist in this browser, not in the share link.
    await page.goto('#view=package&example=hvac');
    await page.reload();
    await expect(page.getByLabel('Guarantor name')).toHaveValue('Example Guarantor');
    expect(page.url()).not.toContain('Example');

    // Print layout: the form and toolbar disappear, and the package fits one to two Letter pages.
    await page.emulateMedia({ media: 'print' });
    await expect(page.getByLabel('Guarantor name')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Save as PDF' })).toBeHidden();
    const pdf = await page.pdf({ format: 'Letter', printBackground: true });
    const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
    expect(pages).toBeGreaterThanOrEqual(1);
    expect(pages).toBeLessThanOrEqual(2);
    expect(errors).toEqual([]);
  });

  test('example personal figures are loaded only on request and are labeled everywhere they show', async ({ page }) => {
    await page.goto('#view=package&example=hvac');
    const doc = page.getByRole('article', { name: 'Lender package' });
    await expect(page.getByTestId('example-figures-stamp')).toHaveCount(0);
    await page.getByRole('button', { name: /Fill with example figures/ }).click();
    await expect(page.getByTestId('example-figures-note')).toContainText('Example personal figures (invented)');
    await expect(page.getByTestId('example-figures-stamp')).toHaveText('Example personal figures (invented)');
    await expect(doc).toContainText('Example Guarantor (invented)');
    await page.getByRole('button', { name: 'Clear personal figures' }).click();
    await expect(page.getByTestId('example-figures-stamp')).toHaveCount(0);
    await expect(doc).toContainText('not provided');
  });

  test('#view=package opens the package directly', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('#view=package&example=hvac');
    await expect(page.getByRole('article', { name: 'Lender package' })).toContainText('Personal guaranty summary');
    expect(errors).toEqual([]);
  });

  test('the package is usable on a phone: no horizontal page scroll', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('#view=package&example=hvac');
    await expect(page.getByRole('article', { name: 'Lender package' })).toContainText('Global cash flow');
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(1);
  });
});
