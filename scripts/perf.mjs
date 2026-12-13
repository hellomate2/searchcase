// Quick performance probe: node scripts/perf.mjs (needs preview on :4317)
import { chromium } from 'playwright';
import { openTab } from './lib-tabs.mjs';
const BASE = process.env.BASE || 'http://localhost:4317/app/';
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const out = {};
for (let k = 0; k < 3; k++) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const p = await ctx.newPage();
  const t0 = Date.now();
  await p.goto(BASE + '#example=hvac');
  await p.waitForSelector('.kpis');
  const kpi = Date.now() - t0;
  const nav = await p.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; const fcp = performance.getEntriesByName('first-contentful-paint')[0]; return { dcl: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd), fcp: fcp ? Math.round(fcp.startTime) : null, transferKB: Math.round(performance.getEntriesByType('resource').reduce((s, r) => s + (r.transferSize || 0), 0) / 1024) }; });
  await openTab(p, 'Risk');
  await p.waitForFunction(() => /runs · seed/.test(document.querySelector('.mc-status')?.textContent || ''), null, { timeout: 15000 });
  const mc = (await p.textContent('.mc-status')).match(/(\d+) ms/)?.[1];
  const t1 = Date.now();
  await openTab(p, 'Industry data');
  await p.waitForSelector('.ind-kpis');
  const ind = Date.now() - t1;
  const t2 = Date.now();
  await p.fill('#naics-q', 'veterinary clinic');
  await p.waitForSelector('#naics-pick option[value="541940"]', { state: 'attached' });
  const search = Date.now() - t2;
  for (const [key, v] of Object.entries({ kpiVisibleMs: kpi, ...nav, mcMs: Number(mc), industryTabMs: ind, naicsSearchMs: search })) (out[key] ||= []).push(v);
  await ctx.close();
}
await browser.close();
for (const [k, v] of Object.entries(out)) console.log(k.padEnd(16), v.join(' / '));
