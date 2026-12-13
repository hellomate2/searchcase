// Records the launch demo (landing → first run → case study (Harborside Grill fails after QoE) → Own mode → Excel export):
// node scripts/record-demo.mjs  (needs the preview server on :4317)
// Output: docs/searchcase-demo.mp4 (+ .gif) via Playwright video capture, converted with ffmpeg.
import { chromium } from 'playwright';
import { mkdirSync, rmSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { openTab } from './lib-tabs.mjs';
const ROOT = process.env.ROOT || 'http://localhost:4317/';
const TMP = '/tmp/searchcase-video';
rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });
const W = 1280, H = 800;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, recordVideo: { dir: TMP, size: { width: W, height: H } }, acceptDownloads: true });
// Visible cursor + caption bar (Playwright video does not draw the OS cursor).
await ctx.addInitScript(() => {
  addEventListener('DOMContentLoaded', () => {
    const c = document.createElement('div');
    c.id = '__cursor';
    c.style.cssText = 'position:fixed;z-index:99999;left:0;top:0;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:rgba(59,91,219,.9);box-shadow:0 0 0 5px rgba(59,91,219,.25);pointer-events:none;transition:transform .08s';
    document.body.appendChild(c);
    addEventListener('mousemove', (e) => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; }, true);
    addEventListener('mousedown', () => (c.style.transform = 'scale(.7)'), true);
    addEventListener('mouseup', () => (c.style.transform = ''), true);
    const cap = document.createElement('div');
    cap.id = '__caption';
    cap.style.cssText = 'position:fixed;z-index:99998;left:50%;bottom:22px;transform:translateX(-50%);background:rgba(15,23,42,.94);color:#fff;font:600 19px/1.35 Inter,system-ui,sans-serif;padding:11px 20px;border-radius:14px;box-shadow:0 12px 32px -8px rgba(0,0,0,.45);pointer-events:none;max-width:80vw;text-align:center;opacity:0;transition:opacity .25s';
    document.body.appendChild(cap);
  });
});
const p = await ctx.newPage();
const wait = (ms) => p.waitForTimeout(ms);
const caption = (t) => p.evaluate((t) => { const c = document.getElementById('__caption'); if (c) { c.textContent = t; c.style.opacity = t ? '1' : '0'; } }, t);
async function to(loc) {
  await loc.scrollIntoViewIfNeeded();
  const b = await loc.boundingBox();
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
  await wait(120);
}
async function click(loc) { await to(loc); await loc.click(); }
const t0 = Date.now();
const scrollBy = (y) => p.evaluate((y) => window.scrollBy({ top: y, behavior: 'smooth' }), y);
const top = () => p.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
const nav = (name) => click(p.getByRole('navigation', { name: 'Workspace' }).getByRole('button', { name, exact: true }));

// 1. Landing page
await p.goto(ROOT);
await p.waitForSelector('.hero');
await p.mouse.move(640, 300);
await caption('SearchCase: know if a small business can carry its debt, before you offer');
await wait(3000);
await caption('Built on 949,395 real SBA loans and the current SBA SOP');
await to(p.locator('#data h2'));
await wait(1800);
await top();
await wait(300);
await caption('');
await click(p.getByTestId('hero-cta'));

// 2. Quick start: three numbers to a result
await p.waitForSelector('[data-testid=qs-submit]');
await caption('First run: type three numbers from any listing');
for (const [id, v] of [['qs-price', '1,500,000'], ['qs-revenue', '2,500,000'], ['qs-sde', '450,000'], ['qs-industry', 'HVAC']]) {
  const f = p.getByTestId(id);
  await to(f);
  await f.pressSequentially(v, { delay: 22 });
}
await click(p.getByTestId('qs-submit'));
await p.waitForSelector('.kpis');
await caption('Seconds later: SBA loan, cash to close, year-1 DSCR and your IRR');
await to(p.getByTestId('first-read'));
await wait(3000);

// 3. Case study: Harborside Grill fails after a quality-of-earnings review
await caption('Case studies: three invented deals, real SBA industry data');
await nav('Case studies');
await p.waitForSelector('[data-testid=cases]');
await wait(1800);
await click(p.getByTestId('case-tab-grill'));
await caption('A restaurant that looks fine on the seller\u2019s numbers: 3.55x SDE, DSCR passes');
await to(p.getByTestId('case-table'));
await wait(3600);
await caption('After a quality-of-earnings review the same price fails the lender\u2019s 1.25x test');
await scrollBy(300);
await wait(4200);
await caption('Restaurants: 10.2% of resolved SBA loans were charged off (real data)');
await scrollBy(520);
await wait(3400);
await top();
await click(p.getByTestId('open-grill-qoe'));
await p.waitForSelector('.kpis');
await caption('One click opens it in the full model: DSCR under 1.25x, equity worth nothing');
await wait(3200);
await openTab(p, 'Red flags');
await caption('Five high-severity red flags, each in plain English');
await wait(900);
await scrollBy(330);
await wait(2900);
await top();

// 4. Own mode on a healthy deal
await p.getByLabel('Load a deal').selectOption('hvac');
await wait(500);
await caption('After close, Own mode tests your lender covenants against actuals');
await nav('Own');
await p.getByTestId('own-close').fill('2027-01');
await click(p.getByTestId('own-example'));
await p.waitForSelector('[data-testid=variance-table]');
await wait(1500);
await to(p.getByTestId('own-warning-text'));
await caption('\u2026and spots a covenant breach before it lands');
await wait(3600);
await top();

// 5. Excel export
await nav('Model');
await caption('Export an Excel model with live formulas. Nothing leaves your browser.');
const [dl] = await Promise.all([p.waitForEvent('download'), click(p.getByRole('button', { name: 'Export .xlsx' }))]);
await dl.path();
await wait(1800);

// 6. Lender-ready loan package
await click(p.getByRole('button', { name: /Documents/ }));
await click(p.getByRole('button', { name: /SBA loan package/ }));
await p.waitForSelector('.loanpkg');
await caption('One click: a lender-ready SBA loan package, saved as a PDF');
await wait(1800);
await click(p.getByRole('button', { name: /Fill with example figures/ }));
await wait(900);
await caption('Global cash flow and the personal guaranty, with example personal figures (invented)');
await to(p.getByRole('heading', { name: 'Personal guaranty summary' }));
await wait(2600);
await caption('Free \u00b7 no sign-up \u00b7 built by Dev Lakhani, UC Berkeley');
await wait(2400);
console.log('scripted seconds', ((Date.now() - t0) / 1000).toFixed(1));
const video = p.video();
await ctx.close();
await browser.close();
const src = await video.path();
mkdirSync('docs', { recursive: true });
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'slow', '-crf', '22', '-movflags', '+faststart', '-r', '30', 'docs/searchcase-demo.mp4']);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', 'docs/searchcase-demo.mp4', '-vf', 'fps=10,scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=4', 'docs/searchcase-demo.gif']);
const dur = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', 'docs/searchcase-demo.mp4']).toString().trim();
console.log('mp4', statSync('docs/searchcase-demo.mp4').size, 'bytes,', dur, 's; gif', statSync('docs/searchcase-demo.gif').size, 'bytes');
