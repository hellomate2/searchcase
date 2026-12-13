import LZString from 'lz-string';
import { expect, test } from '@playwright/test';

test('copy share link: opens the same deal elsewhere and never carries personal guarantor figures', async ({ page, browser }) => {
  await page.goto('#view=package&example=hvac');
  await page.getByRole('button', { name: /Fill with example figures/ }).click();
  await page.getByRole('button', { name: 'Back to model' }).first().click().catch(() => {});
  await page.goto('#example=hvac');
  await page.getByLabel('Asking price').fill('2,050,000');
  await page.getByLabel('Asking price').blur();
  await page.getByRole('button', { name: 'Copy share link' }).click();
  const url = await page.evaluate(() => navigator.clipboard.readText());
  expect(url).toMatch(/\/app\/#d=/);
  const json = LZString.decompressFromEncodedURIComponent(url.split('#d=')[1])!;
  for (const k of ['liquidAssets', 'otherAssets', 'personalLiabilities', 'livingExpenses', 'guarantor', 'Example Guarantor']) expect(json).not.toContain(k);
  // A different browser profile (no local storage) opens the same deal from the link alone.
  const other = await (await browser.newContext({ storageState: { cookies: [], origins: [] } })).newPage();
  await other.goto(url);
  await expect(other.getByRole('heading', { level: 1 })).toContainText('Residential HVAC');
  await expect(other.getByLabel('Asking price')).toHaveValue(/2,050,000/);
});
