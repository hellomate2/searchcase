import { expect, test } from '@playwright/test';
import { watchErrors } from './helpers';

const nav = (page: import('@playwright/test').Page, name: string) => page.getByRole('navigation', { name: 'Workspace' }).getByRole('button', { name, exact: true }).click();

test.describe('phase 11: compare and the investor one-pager', () => {
  test('compare: the three case studies with the HVAC example, best values marked, SBA pass/fail and a verdict', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('#example=hvac');
    await expect(page.locator('.kpis')).toBeVisible();
    await nav(page, 'Compare');
    await page.getByRole('button', { name: 'Compare the three case studies with the HVAC example' }).click();
    const table = page.locator('.cmp-table');
    await expect(table).toBeVisible({ timeout: 30_000 });
    await expect(table.locator('thead th')).toHaveCount(5);
    for (const row of ['Price / adj. EBITDA', 'Cash to close', 'Senior loan', 'Year-1 DSCR', 'Lowest DSCR in hold', 'Buyer IRR (base)', 'Buyer MOIC (base)', 'Payback year (cash flow to equity)', 'Industry SBA charge-off rate'])
      await expect(table.locator('tbody th', { hasText: row }).first()).toBeVisible();
    const sba = page.getByTestId('cmp-sba');
    await expect(sba.locator('.pill--good')).toHaveCount(3);
    await expect(sba.locator('.pill--bad')).toHaveCount(1);
    await expect(sba).toContainText('Historical DSCR is 1.09x');
    const v = page.getByTestId('cmp-verdict');
    await expect(v).toContainText('Case 1: Cedar Valley Pest Control is the strongest of these 4 deals on the computed numbers: it passes every SBA test');
    await expect(v).toContainText('Case 2: Harborside Grill (after QoE) fails the SBA tests');
    await expect(table.locator('.is-best').first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('investor one-pager: blank thesis placeholders, typed thesis persists, optimizer pick only when run on this deal', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('#example=hvac');
    await expect(page.locator('.kpis')).toBeVisible();
    await page.getByRole('button', { name: /Documents/ }).click();
    await page.getByRole('button', { name: /Investor one-pager/ }).click();
    const doc = page.getByTestId('onepager');
    await expect(doc).toContainText('Deal summary for investors');
    await expect(doc.getByText('To be written by the searcher.')).toHaveCount(5);
    await expect(doc).toContainText('Total sources = uses');
    await expect(doc).toContainText('Debt coverage: lowest DSCR 1.68x');
    await expect(doc).toContainText('Industry SBA charge-off rate 6.4%');
    await expect(page.getByTestId('onep-pick')).toHaveCount(0);

    await page.getByLabel('Investment thesis').fill('Our own words about the business.');
    await expect(doc).toContainText('Our own words about the business.');
    await expect(doc.getByText('To be written by the searcher.')).toHaveCount(4);

    // Running the optimizer (in its own view) puts its pick on the page.
    await nav(page, 'Optimize');
    await expect(page.getByTestId('opt-best')).toBeVisible();
    await nav(page, 'Model');
    await page.getByRole('button', { name: /Documents/ }).click();
    await page.getByRole('button', { name: /Investor one-pager/ }).click();
    await expect(page.getByTestId('onep-pick')).toContainText('6% cash, 30% seller note on full standby: cash in $130,200');

    await page.reload();
    await expect(page.locator('.kpis')).toBeVisible();
    await page.getByRole('button', { name: /Documents/ }).click();
    await page.getByRole('button', { name: /Investor one-pager/ }).click();
    await expect(page.getByLabel('Investment thesis')).toHaveValue('Our own words about the business.');
    // A reload ends the session, so the pick is gone until the optimizer runs again.
    await expect(page.getByTestId('onep-pick')).toHaveCount(0);
    await page.getByRole('button', { name: 'Run the optimizer and include its pick' }).click();
    await expect(page.getByTestId('onep-pick')).toContainText('Not applied');
    expect(errors).toEqual([]);
  });

  test('the one-pager is usable on a phone and its print layout hides the form', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('#view=investor&example=hvac');
    await expect(page.getByTestId('onepager')).toBeVisible();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(1);
    await page.emulateMedia({ media: 'print' });
    await expect(page.getByRole('complementary', { name: 'Thesis' })).toBeHidden();
  });
});
