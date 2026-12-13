// Builds docs/hero-1600x900.png for the X post and public/og.png (1200x630): node scripts/hero.mjs (needs preview on :4317)
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import { readFileSync, mkdirSync } from 'node:fs';
import { openTab } from './lib-tabs.mjs';
const BASE = process.env.BASE || 'http://localhost:4317/app/';
mkdirSync('/tmp/hero', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
await ctx.addInitScript(() => localStorage.setItem('searchcase:pro', 'true'));
const p = await ctx.newPage();
await p.goto(BASE + '#example=hvac');
await p.waitForSelector('.kpis');
await p.screenshot({ path: '/tmp/hero/app.png' });
await openTab(p, 'Value creation');
await p.waitForSelector('[data-testid=vc-split]');
await p.waitForTimeout(400);
await p.getByTestId('vc-split').screenshot({ path: '/tmp/hero/vc.png' });
await p.getByRole('navigation', { name: 'Workspace' }).getByRole('button', { name: 'Own', exact: true }).click();
await p.getByTestId('own-close').fill('2027-01');
await p.getByTestId('own-example').click();
await p.waitForSelector('[data-testid=own-kpis]');
await p.waitForTimeout(400);
await p.getByTestId('own-kpis').screenshot({ path: '/tmp/hero/own.png' });
await ctx.close();
const b64 = (f) => 'data:image/png;base64,' + readFileSync(f).toString('base64');
const html = '<!doctype html><html><head><style>' +
  '*{box-sizing:border-box}body{margin:0;width:1600px;height:900px;overflow:hidden;font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif;background:radial-gradient(1200px 700px at 85% 20%,#3b5bdb33,transparent 60%),linear-gradient(135deg,#0b1222,#111c38 55%,#0f172a);color:#fff;position:relative}' +
  '.l{position:absolute;left:72px;top:92px;width:560px}' +
  '.logo{display:flex;align-items:center;gap:14px;font-weight:800;font-size:30px;letter-spacing:-.02em}.logo i{width:44px;height:44px;border-radius:11px;background:#3b5bdb;display:grid;place-items:center;font-style:normal}' +
  'h1{font-size:58px;line-height:1.04;letter-spacing:-.035em;margin:38px 0 22px;font-weight:800}h1 em{font-style:normal;color:#91a7ff}' +
  'p.s{font-size:22px;line-height:1.45;color:#cbd5e1;margin:0 0 30px}' +
  '.chips{display:flex;flex-wrap:wrap;gap:10px}.chips span{border:1px solid #334155;background:#ffffff0d;border-radius:999px;padding:8px 14px;font-size:16px;font-weight:600;color:#e2e8f0}' +
  '.foot{position:absolute;left:72px;bottom:58px;font-size:17px;color:#94a3b8}.foot b{color:#e2e8f0}' +
  '.win{position:absolute;left:690px;top:84px;width:1010px;border-radius:14px;overflow:hidden;box-shadow:0 30px 80px #0009,0 0 0 1px #ffffff1f;background:#fff}' +
  '.bar{height:34px;background:#e2e8f0;display:flex;align-items:center;gap:7px;padding:0 14px}.bar b{width:11px;height:11px;border-radius:50%;background:#f87171}.bar b:nth-child(2){background:#fbbf24}.bar b:nth-child(3){background:#34d399}' +
  '.win img{display:block;width:1010px}' +
  '.card{position:absolute;border-radius:14px;overflow:hidden;box-shadow:0 24px 60px #000a,0 0 0 1px #ffffff26;background:#f5f7fb;padding:10px}.card img{display:block;width:100%}' +
  '.card .t{font:700 13px/1 system-ui;color:#334155;text-transform:uppercase;letter-spacing:.06em;margin:4px 4px 10px}' +
  '.c1{left:670px;top:500px;width:760px}.c2{left:1010px;top:640px;width:560px}' +
  '</style></head><body>' +
  '<div class="l"><div class="logo"><i>↗</i>SearchCase</div>' +
  '<h1>Know if a small business can carry its debt <em>before you offer.</em></h1>' +
  '<p class="s">Three numbers from a listing in; SBA 7(a) loan sized to the current SOP, year-by-year DSCR and your IRR out. Stress it, track it after close, export live-formula Excel. Built on 949,395 real SBA loans.</p>' +
  '<div class="chips"><span>60-second first run</span><span>Simple & Pro modes</span><span>Monte Carlo</span><span>Value-creation bridge</span><span>Covenant early warning</span><span>Board pack</span><span>Live-formula Excel</span><span>Dark mode</span></div></div>' +
  '<div class="foot"><b>Free, no sign-up.</b> Runs entirely in your browser. Example deal shown is illustrative. Built by Dev Lakhani · UC Berkeley</div>' +
  '<div class="win"><div class="bar"><b></b><b></b><b></b></div><img src="' + b64('/tmp/hero/app.png') + '"></div>' +
  '<div class="card c1"><div class="t">Own mode · actuals vs. covenants</div><img src="' + b64('/tmp/hero/own.png') + '"></div>' +
  '<div class="card c2"><div class="t">Value creation · where the return comes from</div><img src="' + b64('/tmp/hero/vc.png') + '"></div>' +
  '</body></html>';
const hp = await (await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 })).newPage();
await hp.setContent(html, { waitUntil: 'load' });
await hp.screenshot({ path: 'docs/hero-1600x900.png' });
// OG card: the same composition cropped to 1.905:1 and scaled to 1200x630.
await hp.screenshot({ path: '/tmp/hero/og-src.png', clip: { x: 0, y: 30, width: 1600, height: 840 } });
execFileSync('python3', ['-c', 'import sys;from PIL import Image;Image.open(sys.argv[1]).convert("RGB").resize((1200,630),Image.LANCZOS).save(sys.argv[2],optimize=True)', '/tmp/hero/og-src.png', 'public/og.png']);
await browser.close();
console.log('wrote docs/hero-1600x900.png and public/og.png');
