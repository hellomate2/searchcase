// Edge-case visual pass: negative EBITDA, no seller note, zero growth, over the SBA cap.
import { chromium } from 'playwright';
import LZString from 'lz-string';
const BASE = process.env.BASE || 'http://localhost:4317/app/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await (await b.newContext({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 })).newPage();
const errors = [];
p.on('pageerror', (e) => errors.push(String(e)));
p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await p.goto(BASE + '#example=hvac');
await p.waitForSelector('.kpis');
await p.waitForFunction(() => location.hash.includes('d='));
const base = await p.evaluate(() => JSON.parse(localStorage.getItem('dbg') || 'null'));
void base;
const hvac = JSON.parse(LZString.decompressFromEncodedURIComponent(await p.evaluate(() => location.hash.split('d=')[1] || '')) || 'null');
const cases = {
  'neg-ebitda': { ...hvac, name: 'Edge: negative EBITDA', isExample: false, reportedEarnings: -150000, addbacks: [] },
  'no-seller-zero-growth': { ...hvac, name: 'Edge: no seller note, zero growth', isExample: false, sellerNotePct: 0, revenueGrowth: 0, marginChange: 0 },
  'over-cap': { ...hvac, name: 'Edge: over the $5M SBA cap', isExample: false, purchasePrice: 8000000, revenue: 12000000, reportedEarnings: 1900000 },
};
for (const [k, d] of Object.entries(cases)) {
  await p.goto(BASE + '#d=' + LZString.compressToEncodedURIComponent(JSON.stringify(d)));
  await p.reload();
  await p.waitForSelector('.kpis');
  await p.screenshot({ path: 'screenshots-review/09-edge-' + k + '.png', fullPage: true });
}
console.log('hash ok', !!hvac, 'errors', JSON.stringify(errors));
await b.close();
