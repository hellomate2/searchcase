// Launch demo for X: node scripts/launch-video.mjs [wide|tall]   (needs the preview server on :4317)
// wide → docs/launch/searchcase-demo-1920x1080.mp4, tall → docs/launch/searchcase-demo-1080x1350.mp4
// Frames come from Chrome's screencast at device resolution (crisper than Playwright's built-in video), then ffmpeg
// assembles them at their real timing into H.264. Every number on screen is computed live by the app; the deals are
// the app's labeled, invented examples.
import { chromium } from 'playwright';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const LAYOUT = process.argv[2] === 'tall' ? 'tall' : 'wide';
const [W, H] = LAYOUT === 'tall' ? [864, 1080] : [1536, 864];
const DSF = 1.25; // 1536x864 CSS px → 1920x1080 frames; 864x1080 → 1080x1350
const OUT = 'docs/launch/searchcase-demo-' + W * DSF + 'x' + H * DSF + '.mp4';
const ROOT = process.env.ROOT || 'http://localhost:4317/';
const TMP = '/tmp/launch-video-' + LAYOUT;
rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });
mkdirSync('docs/launch', { recursive: true });

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox', '--hide-scrollbars'] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DSF });
await ctx.addInitScript(() => {
  localStorage.setItem('searchcase:pro', 'true');
  localStorage.setItem('searchcase:tour-done', 'true');
  addEventListener('DOMContentLoaded', () => {
    const st = document.createElement('style');
    st.textContent = [
      '#__cap{position:fixed;z-index:99998;left:50%;bottom:28px;transform:translate(-50%,8px);background:#0b1220;color:#fff;font:600 20px/1.35 Inter,system-ui,sans-serif;letter-spacing:-0.01em;padding:12px 20px;border-radius:10px;pointer-events:none;max-width:min(88vw,980px);text-align:center;opacity:0;transition:opacity .28s,transform .28s}',
      '#__cap.on{opacity:1;transform:translate(-50%,0)}',
      '#__cap b{color:#9db4ff;font-weight:700}',
      '#__hook{position:fixed;inset:0;z-index:99999;display:grid;place-items:center;background:rgba(246,247,251,.94);opacity:0;transition:opacity .35s;pointer-events:none}',
      '#__hook.on{opacity:1}',
      '#__hook div{max-width:min(86vw,1040px);padding:0 24px;font:700 52px/1.12 Inter,system-ui,sans-serif;letter-spacing:-0.025em;color:#0b1220}',
      '#__hook p{margin:22px 0 0;font:500 26px/1.35 Inter,system-ui,sans-serif;letter-spacing:-0.01em;color:#3b4a66}',
      '#__hook small{display:block;margin-top:26px;font:600 15px/1 Inter,system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#3b5bdb}',
      '#__cur{position:fixed;z-index:99997;left:0;top:0;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;background:rgba(59,91,219,.85);box-shadow:0 0 0 5px rgba(59,91,219,.18);pointer-events:none;transition:transform .08s}',
    ].join('');
    document.head.appendChild(st);
    for (const id of ['__cap', '__hook', '__cur']) {
      const e = document.createElement('div');
      e.id = id;
      document.body.appendChild(e);
    }
    const c = document.getElementById('__cur');
    addEventListener('mousemove', (e) => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; }, true);
    addEventListener('mousedown', () => (c.style.transform = 'scale(.7)'), true);
    addEventListener('mouseup', () => (c.style.transform = ''), true);
  });
});
const p = await ctx.newPage();
const wait = (ms) => p.waitForTimeout(ms);
const cap = (html) => p.evaluate((h) => { const c = document.getElementById('__cap'); if (!c) return; if (h) { c.innerHTML = h; c.classList.add('on'); } else c.classList.remove('on'); }, html);
const hook = (html) => p.evaluate((h) => { const c = document.getElementById('__hook'); if (!c) return; if (h) { c.innerHTML = '<div>' + h + '</div>'; c.classList.add('on'); } else c.classList.remove('on'); }, html);
async function to(loc) {
  await loc.scrollIntoViewIfNeeded();
  const b = await loc.boundingBox();
  if (b) await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 14 });
  await wait(90);
}
const click = async (loc) => { await to(loc); await loc.click(); };
const smooth = (y) => p.evaluate((y) => window.scrollTo({ top: y, behavior: 'smooth' }), y);
const scrollTo = (sel, block = 'start') => p.evaluate(([s, b]) => document.querySelector(s)?.scrollIntoView({ behavior: 'smooth', block: b }), [sel, block]);
const nav = (name) => click(p.getByRole('navigation', { name: 'Workspace' }).getByRole('button', { name, exact: true }));
const docs = async (name) => { await click(p.getByRole('button', { name: /Documents/ })); await click(p.getByRole('button', { name })); };

// Screencast at device resolution.
const cdp = await ctx.newCDPSession(p);
const frames = [];
let n = 0;
cdp.on('Page.screencastFrame', (f) => {
  const file = TMP + '/f' + String(n++).padStart(5, '0') + '.jpg';
  writeFileSync(file, Buffer.from(f.data, 'base64'));
  frames.push({ file, t: f.metadata.timestamp });
  cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
});

await p.goto(ROOT + 'app/#example=hvac');
await p.waitForSelector('.kpis');
await wait(600);
await hook('Can you afford to buy this $2M HVAC business with an SBA loan?<p>SearchCase tells you in 10 seconds. Free, in your browser.</p><small>Illustrative example deal</small>');
await wait(500);
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: W * DSF, maxHeight: H * DSF, everyNthFrame: 1 });
const t0 = Date.now();
await wait(2600);
await hook('');
await p.mouse.move(W / 2, H / 3, { steps: 6 });

// 1. Paste a broker listing
await click(p.getByRole('button', { name: 'Paste listing' }));
await cap('Paste a broker listing. Fixed rules, no AI: every field gets a confidence level');
await click(p.getByRole('button', { name: 'Try an invented sample listing' }));
await p.waitForSelector('[data-testid=listing-review]');
await wait(500);
await p.evaluate(() => document.querySelector('[data-testid=listing-review]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
await wait(2600);
await p.keyboard.press('Escape');
await wait(250);

// 2. The model
await cap('The HVAC example: SBA 7(a) loan, cash to close, <b>DSCR 1.68x</b> vs the lender’s 1.25x, <b>54.3% IRR</b>');
await to(p.locator('.kpis'));
await wait(3200);

// 3. Optimizer
await nav('Optimize');
await p.waitForSelector('[data-testid=opt-best]');
await cap('Optimizer: 1,332 financing mixes tested against the SBA’s equity, loan-cap and DSCR rules');
await wait(1800);
await scrollTo('[data-testid=opt-best]', 'center');
await wait(1200);
await cap('Best mix: 6% cash + a 30% seller note on full standby. IRR <b>54.3% → 69.4%</b>, DSCR still 2.03x');
await wait(2600);
await scrollTo('[data-testid=frontier]', 'center');
await wait(1800);
await scrollTo('[data-testid=opt-best]', 'center');
await wait(500);
await click(p.getByTestId('opt-apply-best'));
await cap('One click applies it to the model');
await wait(1300);

// 4. Loan package and investor one-pager
await nav('Model');
await p.waitForSelector('.kpis');
await docs(/SBA loan package/);
await p.waitForSelector('.loanpkg');
await cap('SBA loan package: sources & uses, DSCR by year, global cash flow, guaranty summary');
await wait(1600);
await scrollTo('.loanpkg .memo__cols', 'center');
await wait(1500);
await nav('Model');
await p.waitForSelector('.kpis');
await docs(/Investor one-pager/);
await p.waitForSelector('[data-testid=onepager]');
await smooth(0);
await cap('Investor one-pager: your thesis in your words, the numbers from the model');
await wait(1500);
await scrollTo('.onep__risks', 'center');
await wait(1600);

// 5. Compare
await nav('Compare');
await click(p.getByRole('button', { name: 'Compare the three case studies with the HVAC example' }));
await p.waitForSelector('[data-testid=cmp-verdict]');
await smooth(0);
await cap('Compare deals: SBA pass/fail and a verdict computed only from the numbers');
await scrollTo('[data-testid=cmp-verdict]', 'start');
await wait(2000);
await scrollTo('[data-testid=cmp-sba]', 'center');
await wait(2200);
await cap('');

// End card
await hook('SearchCase<p>SBA 7(a) acquisition modeling, built on the current SOP and 949,395 real SBA loans. Free, no sign-up, runs in your browser.</p><small>Built by Dev Lakhani · UC Berkeley</small>');
await wait(3200);
await cdp.send('Page.stopScreencast');
await wait(200);
await browser.close();

// Assemble with real frame timing.
const lines = [];
for (let i = 0; i < frames.length; i++) {
  const dur = i + 1 < frames.length ? Math.max(0.001, frames[i + 1].t - frames[i].t) : 0.5;
  lines.push("file '" + frames[i].file + "'", 'duration ' + dur.toFixed(4));
}
lines.push("file '" + frames[frames.length - 1].file + "'");
writeFileSync(TMP + '/list.txt', lines.join('\n'));
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', TMP + '/list.txt', '-vf', 'scale=' + W * DSF + ':' + H * DSF + ':flags=lanczos,fps=30,format=yuv420p', '-c:v', 'libx264', '-crf', '17', '-preset', 'slow', '-movflags', '+faststart', OUT]);
console.log('wrote ' + OUT + ' (' + frames.length + ' frames, ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s recorded)');
