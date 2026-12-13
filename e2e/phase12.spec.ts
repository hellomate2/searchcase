import { expect, test } from '@playwright/test';
import { watchErrors } from './helpers';

const fresh = { cookies: [], origins: [{ origin: 'http://localhost:4319', localStorage: [{ name: 'searchcase:pro', value: 'true' }, { name: 'searchcase:tour-done', value: 'true' }] }] };

test.describe('phase 12: pipeline board', () => {
  test.use({ storageState: fresh });
  test('a new visitor sees the labeled examples; cards move by keyboard, take a pass reason and open their model', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('#view=pipeline&example=hvac');
    const cards = page.locator('.pcard');
    await expect(cards).toHaveCount(4);
    await expect(page.locator('.pcard__ex')).toHaveCount(4);
    await expect(page.getByTestId('pcard-screen').first()).toContainText(/(Passes|Fails) 1.25x DSCR at asking/);
    const hvac = page.locator('[data-card-id="example-hvac"]');
    await expect(hvac).toContainText('Asking $2.10M · 4.4x EBITDA');
    const col = (label: string) => page.locator('section.col', { has: page.getByRole('heading', { name: label, exact: true }) });
    await expect(col('LOI')).toContainText('Residential HVAC');

    await hvac.focus();
    await page.keyboard.press('ArrowRight');
    await expect(col('Diligence')).toContainText('Residential HVAC');
    await expect(page.getByTestId('pipe-live')).toHaveText('Moved Example: Residential HVAC service to Diligence.');
    await expect(hvac).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(col('LOI')).toContainText('Residential HVAC');

    await page.keyboard.press('Enter');
    const dlg = page.locator('dialog[open]');
    await dlg.getByLabel('Stage').selectOption('dead');
    await dlg.getByLabel('Pass reason').fill('Seller would not carry a note');
    await dlg.getByLabel('Broker').fill('Jane Broker');
    await dlg.getByRole('button', { name: 'Save' }).click();
    await expect(col('Passed')).toContainText('Passed: Seller would not carry a note');
    await page.reload();
    await expect(col('Passed')).toContainText('Jane Broker');

    await page.locator('[data-card-id="example-dental"]').getByRole('button', { name: 'Open model' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('dental');
    expect(errors).toEqual([]);
  });

  test('examples can be removed, and the board stays empty after that', async ({ page }) => {
    await page.goto('#view=pipeline&example=hvac');
    await page.getByRole('button', { name: 'Remove the 4 example cards' }).click();
    await expect(page.locator('.pcard')).toHaveCount(0);
    await page.reload();
    await expect(page.locator('.pcard')).toHaveCount(0);
  });
});
