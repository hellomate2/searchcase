// Visual check: drives the built app in headless Chrome and saves screenshots to ./screenshots-review
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { openTab } from './lib-tabs.mjs';
const BASE = process.env.BASE || 'http://localhost:4317/app/';
const OUT = process.env.OUT || 'screenshots-review';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
async function page(vp) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, acceptDownloads: true });
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('pageerror', (e) => errors.push(String(e)));
  return p;
}
const only = process.argv.slice(2);
const want = (n) => only.length === 0 || only.includes(n);
const desk = await page({ width: 1440, height: 960 });
await desk.goto(BASE + '#example=hvac');
await desk.waitForSelector('.kpis');
if (want('overview')) await desk.screenshot({ path: OUT + '/01-overview-hvac.png', fullPage: true });
for (const [k, t] of [['projections', 'Projections'], ['debt', 'Debt'], ['returns', 'Returns'], ['sensitivity', 'Sensitivity'], ['flags', 'Red flags']]) {
  if (!want(k)) continue;
  await openTab(desk, t);
  await desk.waitForTimeout(150);
  await desk.screenshot({ path: OUT + '/02-' + k + '-hvac.png', fullPage: true });
}
if (want('b2b')) {
  await desk.goto(BASE + '#example=b2b');
  await desk.reload();
  await desk.waitForSelector('.kpis');
  await openTab(desk, 'Returns');
  await desk.screenshot({ path: OUT + '/03-returns-searchfund-b2b.png', fullPage: true });
  await openTab(desk, 'Overview');
  await desk.screenshot({ path: OUT + '/03-overview-b2b.png', fullPage: true });
}
if (want('dental')) {
  await desk.goto(BASE + '#example=dental');
  await desk.reload();
  await desk.waitForSelector('.kpis');
  await openTab(desk, 'Red flags');
  await desk.screenshot({ path: OUT + '/04-flags-dental.png', fullPage: true });
  await desk.getByRole('radio', { name: 'Downside' }).click();
  await openTab(desk, 'Overview');
  await desk.screenshot({ path: OUT + '/04-downside-dental.png', fullPage: true });
}
if (want('memo')) {
  await desk.goto(BASE + '#example=hvac');
  await desk.reload();
  await desk.waitForSelector('.kpis');
  await desk.getByRole('button', { name: /Documents/ }).click();
  await desk.getByRole('button', { name: /One-page memo/ }).click();
  await desk.waitForSelector('.memo');
  await desk.screenshot({ path: OUT + '/05-memo-hvac.png', fullPage: true });
  await desk.pdf?.call(desk, { path: OUT + '/05-memo-hvac.pdf', format: 'Letter', printBackground: true }).catch((e) => errors.push('pdf: ' + e.message));
}
if (want('paste')) {
  await desk.goto(BASE + '#example=hvac');
  await desk.reload();
  await desk.waitForSelector('.kpis');
  await desk.getByRole('button', { name: 'Paste listing' }).click();
  await desk.fill('#paste-text', 'Profitable Commercial Cleaning Company - Long-Term Contracts\nLocation: Denver, CO\nAsking Price: $1,450,000\nGross Revenue: $2,300,000\nCash Flow (SDE): $455,000\nEBITDA: $360,000\nFF&E: $120,000\nEstablished: 2009');
  await desk.screenshot({ path: OUT + '/06-paste-dialog.png' });
  await desk.getByRole('button', { name: 'Create deal from listing' }).click();
  await desk.waitForTimeout(200);
  await desk.screenshot({ path: OUT + '/06-after-paste.png', fullPage: true });
}
if (want('xlsx')) {
  await desk.goto(BASE + '#example=b2b');
  await desk.reload();
  await desk.waitForSelector('.kpis');
  const [dl] = await Promise.all([desk.waitForEvent('download'), desk.getByRole('button', { name: 'Export .xlsx' }).click()]);
  await dl.saveAs(OUT + '/' + dl.suggestedFilename());
  console.log('downloaded', dl.suggestedFilename());
}
if (want('mobile')) {
  const mob = await page({ width: 390, height: 844 });
  await mob.goto(BASE + '#example=laundromat');
  await mob.waitForSelector('.kpis');
  await mob.screenshot({ path: OUT + '/07-mobile-overview.png', fullPage: true });
  await mob.getByRole('button', { name: 'Edit assumptions' }).click();
  await mob.screenshot({ path: OUT + '/07-mobile-inputs.png' });
  await mob.getByRole('button', { name: 'Hide assumptions' }).click();
  await openTab(mob, 'Sensitivity');
  await mob.screenshot({ path: OUT + '/07-mobile-sensitivity.png', fullPage: true });
  const sw = await mob.evaluate(() => document.documentElement.scrollWidth);
  console.log('mobile scrollWidth', sw);
}
console.log('errors:', JSON.stringify(errors));
await browser.close();
