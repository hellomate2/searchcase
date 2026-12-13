// Link-preview image (1200x630) from the real UI → public/og.png and docs/launch/og-image.png,
// plus PNG favicons from public/favicon.svg (favicon-32.png, apple-touch-icon.png). Needs the preview on :4317.
import { chromium } from 'playwright';
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
mkdirSync('docs/launch', { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--hide-scrollbars'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 });
await ctx.addInitScript(() => (localStorage.setItem('searchcase:pro', 'true'), localStorage.setItem('searchcase:tour-done', 'true')));
const p = await ctx.newPage();
await p.goto('http://localhost:4317/app/#example=hvac');
await p.waitForSelector('.kpis');
await p.waitForTimeout(500);
const k = await p.locator('.kpis').boundingBox();
// The model's KPI cards and the DSCR chart under them: the real modeler, cropped.
await p.screenshot({ path: '/tmp/og-ui.png', clip: { x: k.x - 16, y: k.y - 16, width: Math.min(k.width + 32, 860), height: 620 } });
const ui = 'data:image/png;base64,' + readFileSync('/tmp/og-ui.png').toString('base64');
const font = readFileSync('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2').toString('base64');
const og = await (await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })).newPage();
await og.setContent(
  '<style>@font-face{font-family:Inter;src:url(data:font/woff2;base64,' + font + ') format("woff2");font-weight:100 900}' +
    'body{margin:0;width:1200px;height:630px;overflow:hidden;background:#f6f7fb;font-family:Inter,sans-serif;color:#0b1220}' +
    '.l{position:absolute;left:64px;top:70px;width:470px}.b{display:flex;align-items:center;gap:12px;font-weight:700;font-size:24px;letter-spacing:-.01em}' +
    'h1{margin:44px 0 0;font-size:50px;line-height:1.08;letter-spacing:-.03em;font-weight:750}h1 span{color:#3b5bdb}' +
    'p{margin:22px 0 0;font-size:21px;line-height:1.4;color:#3b4a66}.t{margin-top:30px;font-size:15px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:#3b5bdb}' +
    '.s{position:absolute;left:584px;top:70px;width:700px;border:1px solid #dfe3ee;border-radius:14px;overflow:hidden;box-shadow:0 24px 60px -28px rgba(11,18,32,.35);background:#fff}.s img{display:block;width:100%}</style>' +
    '<div class="l"><div class="b"><svg viewBox="0 0 32 32" width="34" height="34"><rect width="32" height="32" rx="8" fill="#3b5bdb"/><path d="M8 21.5l5-5 4 3.5 7-8" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="24" cy="12" r="2" fill="#fff"/></svg>SearchCase</div>' +
    '<h1>Can this business carry an <span>SBA loan?</span></h1><p>Loan sizing to the current SOP, the lender’s DSCR test, the financing mix that passes, and your IRR.</p>' +
    '<div class="t">Free · No sign-up · Runs in your browser</div></div><div class="s"><img src="' + ui + '"></div>',
);
await og.waitForTimeout(300);
await og.screenshot({ path: 'public/og.png' });
copyFileSync('public/og.png', 'docs/launch/og-image.png');
const svg = readFileSync('public/favicon.svg', 'utf8');
for (const [size, out] of [[32, 'public/favicon-32.png'], [180, 'public/apple-touch-icon.png']]) {
  const f = await (await browser.newContext({ viewport: { width: size, height: size } })).newPage();
  await f.setContent('<style>body{margin:0}svg{display:block;width:' + size + 'px;height:' + size + 'px}</style>' + svg);
  await f.screenshot({ path: out, omitBackground: true });
}
await browser.close();
console.log('wrote public/og.png, docs/launch/og-image.png, public/favicon-32.png, public/apple-touch-icon.png');
