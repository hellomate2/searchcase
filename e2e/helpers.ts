import { expect, type Page } from '@playwright/test';

/** Collects page errors and console errors so every test can assert a clean run. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('dialog', (d) => d.accept());
  return errors;
}

export async function openSample(page: Page, id: 'hvac' | 'dental' | 'b2b' | 'laundromat') {
  await page.goto('#example=' + id);
  await expect(page.locator('.kpis')).toBeVisible();
  // Open every collapsed input section so fields are reachable.
  await page.evaluate(() => document.querySelectorAll('.sidebar details').forEach((d) => ((d as HTMLDetailsElement).open = true)));
}

export const kpi = (page: Page, label: string) => page.locator('.kpis .kpi').filter({ hasText: label }).locator('b');

/** Result views live in five groups; each old tab name maps to its group and the sub-tab's label. */
export const TAB_MAP: Record<string, [group: string, sub: string | null]> = {
  Overview: ['overview', null],
  Projections: ['cash', 'Projections'],
  Debt: ['cash', 'Debt'],
  Returns: ['returns', 'Returns'],
  'Value creation': ['returns', 'Value creation'],
  Sensitivity: ['returns', 'Sensitivity'],
  'Red flags': ['risk', 'Red flags'],
  Risk: ['risk', 'Simulation'],
  Simulation: ['risk', 'Simulation'],
  'Industry data': ['risk', 'Industry data'],
  Diligence: ['diligence', null],
};

export async function tab(page: Page, name: string) {
  const [group, sub] = TAB_MAP[name] ?? [null, name];
  if (group) await page.locator('#tab-g-' + group).click();
  if (sub) await page.locator('.subtabs-row').getByRole('tab', { name: new RegExp('^' + sub) }).click();
}
