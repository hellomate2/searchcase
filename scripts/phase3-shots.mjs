// Phase 3 visual checks: Industry data panel (SBA 7(a) FOIA)
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { openTab } from './lib-tabs.mjs';
const BASE = process.env.BASE || 'http://localhost:4317/app/';
const OUT = process.env.OUT || 'screenshots-review';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const only = process.argv.slice(2);
const want = (n) => only.length === 0 || only.includes(n);
for (const vp of [{ name: 'desktop', width: 1440, height: 960 }, ...(want('mobile') ? [{ name: 'mobile', width: 390, height: 844 }] : [])]) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('pageerror', (e) => errors.push(String(e)));
  for (const id of vp.name === 'mobile' ? ['hvac'] : ['hvac', 'dental', 'b2b', 'laundromat']) {
    await p.goto(BASE + '#example=' + id);
    await p.reload();
    await p.waitForSelector('.kpis');
    await openTab(p, 'Industry data');
    await p.waitForSelector('.ind-kpis', { timeout: 15000 });
    await p.selectOption('#ind-state', id === 'dental' ? 'CA' : id === 'b2b' ? 'OH' : id === 'laundromat' ? 'NY' : 'TX');
    const kpis = (await p.$$eval('.ind-kpis .kpi', (k) => k.map((x) => x.innerText.replace(/\n/g, ' ')))).join(' | ');
    console.log(vp.name, id, kpis);
    const panel = await p.$('.industry');
    if (vp.name === 'mobile') {
      const sw = await p.evaluate(() => document.documentElement.scrollWidth);
      console.log('mobile scrollWidth', sw);
      await p.screenshot({ path: OUT + '/18-mobile-industry.png', fullPage: false });
    } else await panel.screenshot({ path: OUT + '/18-industry-' + id + '.png' });
  }
  if (vp.name === 'desktop') {
    await p.goto(BASE + '#example=hvac');
    await p.reload();
    await p.waitForSelector('.kpis');
    await openTab(p, 'Risk');
    await p.waitForFunction(() => /runs · seed/.test(document.querySelector('.mc-status')?.textContent || ''), null, { timeout: 15000 });
    console.log('risk overlay:', await p.textContent('.mc-overlay'));
    await openTab(p, 'Red flags');
    console.log('flag:', (await p.textContent('.panel')).match(/Industry SBA charge-off[^.]*/)?.[0]);
    await openTab(p, 'Industry data');
    await p.fill('#naics-q', 'restaurant');
    await p.waitForTimeout(200);
    console.log('restaurant options:', (await p.$$eval('#naics-pick option', (o) => o.map((x) => x.textContent))).slice(0, 3).join(' / '));
  }
  await ctx.close();
}
console.log('errors', errors.length, errors.slice(0, 5));
await browser.close();
