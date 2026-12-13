import { expect, test } from '@playwright/test';

const firstVisit = { cookies: [], origins: [{ origin: 'http://localhost:4319', localStorage: [{ name: 'searchcase:pro', value: 'true' }] }] };

test.describe('phase 12: first-run tour', () => {
  test.use({ storageState: firstVisit });
  test('walks model → optimizer → compare → loan package → pipeline, then never shows again', async ({ page }) => {
    await page.goto('');
    await page.getByRole('button', { name: 'Residential HVAC service', exact: true }).click();
    const tour = page.getByRole('dialog', { name: 'The model' });
    await expect(tour).toBeVisible();
    await expect(tour).toBeFocused();
    await expect(tour).toContainText('1 of 5');
    const h1 = page.getByRole('heading', { level: 1 });
    for (const [title, heading] of [['A structure the lender will approve', 'Structure optimizer'], ['Compare deals side by side', 'Compare deals'], ['Hand the lender a package', 'Residential HVAC'], ['Track every deal you look at', 'Deal pipeline']]) {
      await page.getByTestId('first-run-tour').getByRole('button', { name: 'Next' }).click();
      await expect(page.getByRole('dialog', { name: title })).toBeVisible();
      await expect(h1).toContainText(heading);
    }
    await page.getByTestId('first-run-tour').getByRole('button', { name: 'Back' }).click();
    await expect(page.getByRole('dialog', { name: 'Hand the lender a package' })).toBeVisible();
    await page.getByTestId('first-run-tour').getByRole('button', { name: 'Next' }).click();
    await page.getByTestId('first-run-tour').getByRole('button', { name: 'Done' }).click();
    await expect(page.getByTestId('first-run-tour')).toHaveCount(0);
    await expect(page.locator('.kpis')).toBeVisible();
    await page.goto('');
    await page.reload();
    await page.waitForTimeout(500);
    await expect(page.getByTestId('first-run-tour')).toHaveCount(0);
  });

  test('Escape or Skip dismisses it for good; share links never start it', async ({ page }) => {
    await page.goto('#example=hvac');
    await expect(page.locator('.kpis')).toBeVisible();
    await expect(page.getByTestId('first-run-tour')).toHaveCount(0);
    await page.goto('about:blank');
    await page.goto('http://localhost:4319/app/');
    await page.evaluate(() => localStorage.removeItem('searchcase:last'));
    await page.reload();
    await page.getByRole('button', { name: 'Laundromat', exact: true }).click();
    await expect(page.getByTestId('first-run-tour')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('first-run-tour')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('searchcase:tour-done'))).toBe('true');
  });
});
