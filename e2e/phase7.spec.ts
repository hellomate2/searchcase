import { expect, test, type Page } from '@playwright/test';
import { kpi, openSample, tab, watchErrors } from './helpers';

// Phase 7: landing page, first-run quick start, Simple/Pro inputs, grouped result tabs, dark mode.
const ROOT = 'http://localhost:4319/';

async function quickStart(page: Page) {
  await page.getByTestId('qs-price').fill('1,500,000');
  await page.getByTestId('qs-revenue').fill('2.5m');
  await page.getByTestId('qs-sde').fill('450k');
  await page.getByTestId('qs-industry').fill('HVAC');
  await page.getByTestId('qs-submit').click();
}

test.describe('phase 7: launch', () => {
  test('landing page: hero, features, credibility numbers, FAQ, privacy, footer, CTA into the app', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(ROOT);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('carry its debt');
    await expect(page.locator('.feature')).toHaveCount(3);
    await expect(page.locator('[data-stat=loans]')).toHaveText('949,395');
    await expect(page.locator('[data-stat=prime]')).toHaveText('7.25%');
    await expect(page.locator('#faq details')).toHaveCount(6);
    await expect(page.locator('#privacy')).toContainText('Your deal never leaves your browser');
    await expect(page.locator('footer')).toContainText('Built by Dev Lakhani · UC Berkeley');
    expect(await page.locator('.shot--light').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    await page.getByTestId('hero-cta').click();
    await expect(page).toHaveURL(/\/app\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('under a minute');
    expect(errors).toEqual([]);
  });

  test('old root share links redirect to the modeler; page anchors do not', async ({ page }) => {
    await page.goto(ROOT + '#example=dental');
    await expect(page).toHaveURL(/\/app\/#example=dental/);
    await expect(page.locator('.kpis')).toBeVisible();
    await page.goto(ROOT + '#faq');
    await expect(page).toHaveURL(ROOT + '#faq');
    await expect(page.locator('#faq')).toBeVisible();
  });

  test('first run: three numbers to a full model in well under 60 seconds, in Simple mode', async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await ctx.newPage();
    const errors = watchErrors(page);
    const t0 = Date.now();
    await page.goto('./');
    await quickStart(page);
    await expect(page.locator('.kpis')).toBeVisible();
    await expect(page.getByTestId('first-read')).toContainText('year-1 DSCR');
    expect(Date.now() - t0).toBeLessThan(60_000);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('HVAC acquisition');
    await expect(kpi(page, 'Price')).toHaveText('$1.50M');
    // Simple mode hides fee and tax detail; Pro shows it and is remembered.
    await expect(page.getByRole('textbox', { name: /^QoE haircut/ })).toHaveCount(0);
    await page.getByRole('radio', { name: 'Pro' }).click();
    await expect(page.getByRole('textbox', { name: /^QoE haircut/ })).toBeVisible();
    await page.waitForTimeout(800);
    await page.reload();
    await expect(page.getByRole('textbox', { name: /^QoE haircut/ })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('HVAC acquisition');
    expect(errors).toEqual([]);
    await ctx.close();
  });

  test('quick start validates input with one consistent error style', async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await ctx.newPage();
    await page.goto('./');
    await page.getByTestId('qs-submit').click();
    await expect(page.getByRole('alert')).toContainText('Enter the asking price');
    await page.getByTestId('qs-price').fill('1m');
    await page.getByTestId('qs-revenue').fill('500k');
    await page.getByTestId('qs-sde').fill('900k');
    await page.getByTestId('qs-submit').click();
    await expect(page.getByRole('alert')).toContainText('larger than revenue');
    await expect(page.locator('.notice--error')).toHaveCount(1);
    await page.getByRole('button', { name: 'Laundromat' }).click();
    await expect(page.locator('.kpis')).toBeVisible();
    await ctx.close();
  });

  test('result tabs: five groups with sub-tabs, keyboard navigation and a red-flag badge', async ({ page }) => {
    const errors = watchErrors(page);
    await openSample(page, 'hvac');
    const groups = page.locator('.tabs[role=tablist] > [role=tab]');
    await expect(groups).toHaveCount(5);
    await expect(page.locator('#tab-g-risk .badge')).toHaveText(/\d+/);
    await page.locator('#tab-g-overview').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#tab-g-cash')).toBeFocused();
    await expect(page.locator('#tab-g-cash')).toHaveAttribute('aria-selected', 'true');
    await tab(page, 'Sensitivity');
    await expect(page.locator('.panel')).toContainText('outlined cell');
    // the group remembers its last sub-tab
    await tab(page, 'Overview');
    await page.locator('#tab-g-returns').click();
    await expect(page.locator('.subtabs-row [aria-selected=true]')).toHaveText(/Sensitivity/);
    expect(errors).toEqual([]);
  });

  test('dark mode toggles, persists across reloads and carries to the landing page', async ({ page }) => {
    await openSample(page, 'hvac');
    await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'dark');
    await page.getByTestId('theme-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const bg = await page.evaluate(() => getComputedStyle(document.querySelector('.kpi')!).backgroundColor);
    expect(bg).not.toBe('rgb(255, 255, 255)');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.goto(ROOT);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.locator('#theme-toggle').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });

  test('empty states share one component with a next action', async ({ page }) => {
    await page.goto('#view=pipeline&example=hvac');
    const empty = page.locator('.state');
    await expect(empty).toContainText('No deals in your pipeline yet');
    await empty.getByRole('button', { name: 'Add the current deal' }).click();
    await expect(page.locator('.state')).toHaveCount(0);
    await page.goto('#view=own&example=hvac');
    await expect(page.locator('.card').first()).toBeVisible();
  });
});
