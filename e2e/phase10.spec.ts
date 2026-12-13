import { expect, test } from '@playwright/test';
import { encodeDeal, SAMPLES } from '../src/model';
import { kpi, watchErrors } from './helpers';

const nav = (page: import('@playwright/test').Page, name: string) => page.getByRole('navigation', { name: 'Workspace' }).getByRole('button', { name, exact: true }).click();

// Phase 10: deal structure optimizer.
test.describe('phase 10: structure optimizer', () => {
  test('finds structures, shows the frontier, explains failures and applies the top pick in one click', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('#example=hvac');
    await expect(page.locator('.kpis')).toBeVisible();
    await nav(page, 'Optimize');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Structure optimizer');
    await expect(page.getByText('Hard constraints')).toBeVisible();
    await expect(page.getByText(/at least half must be your own cash/)).toBeVisible();
    await expect(page.getByTestId('opt-best')).toContainText('Top pick');
    await expect(page.getByTestId('frontier')).toBeVisible();
    await expect(page.getByTestId('opt-fail-table')).toContainText('Equity injection');
    await expect(page.getByTestId('opt-table').locator('tbody tr')).toHaveCount(8);

    const cash = (await page.getByTestId('opt-best').locator('tbody tr').first().locator('td.num').first().innerText()).trim();
    const compact = '$' + Math.round(Number(cash.replace(/[$,]/g, '')) / 1000) + 'K';
    await page.getByTestId('opt-apply-best').click();
    await nav(page, 'Model');
    await expect(kpi(page, 'Cash to close')).toHaveText(compact);
    // The applied structure now passes the optimizer's own test, so it is marked as the current one.
    await nav(page, 'Optimize');
    await expect(page.getByTestId('opt-table').getByText('Current').first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('ranking by least cash and the seller-note limits change the answer', async ({ page }) => {
    await page.goto('#view=optimize&example=hvac');
    await expect(page.getByTestId('opt-best')).toBeVisible();
    await page.getByLabel('Largest seller note you will accept (% of price)').fill('0');
    await page.getByLabel('Largest seller note you will accept (% of price)').blur();
    await expect(page.getByTestId('opt-best')).toContainText('no seller note');
    await page.getByRole('radio', { name: 'Least cash in' }).click();
    await expect(page.getByTestId('opt-best')).toContainText('no seller note');
  });

  test('a deal nothing can rescue says why', async ({ page }) => {
    const hvac = SAMPLES.find((s) => s.id === 'hvac')!.inputs;
    await page.goto('#d=' + encodeDeal({ ...hvac, purchasePrice: 9_000_000, askingPrice: 9_000_000 }));
    await expect(page.locator('.kpis')).toBeVisible();
    await nav(page, 'Optimize');
    const box = page.getByTestId('opt-infeasible');
    await expect(box).toContainText('No structure passes every constraint');
    await expect(box).toContainText('binding constraint is DSCR');
    await expect(box).toContainText('highest price at which any tested structure passes');
  });

  test('is usable on a phone: no horizontal page scroll', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('#view=optimize&example=hvac');
    await expect(page.getByTestId('frontier')).toBeVisible();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(1);
  });
});
