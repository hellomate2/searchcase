// Four 1600x900 launch images of real views (the app's labeled, invented example deals) → docs/launch/0N-*.png
// Needs the preview server on :4317.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
mkdirSync('docs/launch', { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--hide-scrollbars'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.25 });
await ctx.addInitScript(() => {
  localStorage.setItem('searchcase:pro', 'true');
  localStorage.setItem('searchcase:tour-done', 'true');
});
const p = await ctx.newPage();
const BASE = 'http://localhost:4317/app/';
const label = (text) =>
  p.evaluate((t) => {
    document.getElementById('__lbl')?.remove();
    const e = document.createElement('div');
    e.id = '__lbl';
    e.textContent = t;
    e.style.cssText = 'position:fixed;z-index:99999;left:20px;bottom:18px;background:#0b1220;color:#fff;font:600 15px/1.3 Inter,system-ui,sans-serif;letter-spacing:-0.005em;padding:9px 14px;border-radius:8px;max-width:70vw';
    document.body.appendChild(e);
  }, text);
const center = (sel) => p.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: 'center' }), sel);
const shot = async (name) => { await p.waitForTimeout(350); await p.screenshot({ path: 'docs/launch/' + name }); console.log('wrote docs/launch/' + name); };

await p.goto(BASE + '#example=hvac');
await p.waitForSelector('.kpis');
await label('SBA 7(a) loan, cash to close, the lender’s DSCR test and your IRR (illustrative HVAC deal)');
await shot('01-model.png');

await p.goto(BASE + '#view=optimize&example=hvac');
await p.waitForSelector('[data-testid=opt-best]');
await center('[data-testid=opt-best]');
await label('Structure optimizer: 1,332 financing mixes tested against SBA rules. IRR 54.3% → 69.4%');
await shot('02-optimizer.png');

await p.goto(BASE + '#view=compare&example=hvac');
await p.getByRole('button', { name: 'Compare the three case studies with the HVAC example' }).click();
await p.waitForSelector('[data-testid=cmp-verdict]');
await p.evaluate(() => document.querySelector('[data-testid=cmp-verdict]')?.scrollIntoView({ block: 'start' }));
await p.evaluate(() => window.scrollBy(0, -16));
await label('Compare deals: SBA pass/fail and a verdict computed from the numbers (invented case studies)');
await shot('03-compare.png');

await p.goto(BASE + '#view=package&example=hvac');
await p.waitForSelector('.loanpkg');
await label('SBA loan package: sources & uses, DSCR by year, global cash flow, guaranty summary');
await shot('04-loan-package.png');
await browser.close();
