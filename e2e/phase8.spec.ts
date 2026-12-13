import { expect, test } from '@playwright/test';
import { watchErrors } from './helpers';

// Phase 8: in-app case studies.
test.describe('phase 8: case studies', () => {
  test('three cases, each opens in the model with one click', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('#view=cases');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Case studies');
    await expect(page.getByRole('tab')).toHaveCount(3);
    await expect(page.getByTestId('case-pest')).toContainText('Cedar Valley');
    await expect(page.getByTestId('case-table')).toContainText('Year-1 DSCR');
    await expect(page.getByTestId('case-pest')).toContainText('Illustrative only');

    // Case 2: the table shows the verdict flipping between the two variants.
    await page.getByTestId('case-tab-grill').click();
    await expect(page.getByTestId('case-grill')).toContainText('Harborside Grill');
    await expect(page.getByTestId('case-table')).toContainText('Passes DSCR');
    await expect(page.getByTestId('case-table')).toContainText('Fails the lender');

    // Case 3: open the restructured variant in the model.
    await page.getByTestId('case-tab-collision').click();
    await page.getByTestId('open-collision-restructured').click();
    await expect(page.locator('.kpis')).toBeVisible();
    await expect(page.getByText('Illustrative example. Not a real listing')).toBeVisible();
    await expect(page.getByText('Metro Auto Collision').first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('share links: #case=grill.qoe opens that variant; the picker lists the cases; the welcome page links to them', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('#case=grill.qoe');
    await expect(page.locator('.kpis')).toBeVisible();
    await expect(page.locator('.kpis')).toContainText('1.16x');
    await page.getByLabel('Load a deal').selectOption('case:pest.listed');
    await expect(page.getByText('Opened case study: Cedar Valley Pest Control')).toBeVisible();

    await page.evaluate(() => localStorage.removeItem('searchcase:last'));
    await page.goto('./');
    await page.evaluate(() => localStorage.removeItem('searchcase:last'));
    await page.reload();
    await page.getByRole('button', { name: 'Read the three case studies' }).click();
    await expect(page.getByTestId('cases')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('case studies are usable on a phone: no horizontal page scroll', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('#view=cases');
    await expect(page.getByTestId('cases')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});
