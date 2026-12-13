// Phase 12 screenshots (all invented example deals). Needs the preview on :4317.
//   docs/pipeline.png        the seeded pipeline board with the DSCR quick-screen badges
//   docs/loi-draft.png       the LOI draft for the HVAC example
//   docs/first-run-tour.png  step 2 of the first-run tour
import { chromium } from 'playwright';
const BASE = 'http://localhost:4317/app/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const p = await ctx.newPage();
await p.goto(BASE);
await p.evaluate(() => (localStorage.clear(), localStorage.setItem('searchcase:pro', 'true'), localStorage.setItem('searchcase:tour-done', 'true')));
await p.reload();
await p.goto(BASE + '#example=hvac');
await p.waitForSelector('.kpis');
await p.getByRole('button', { name: /^Pipeline/ }).click();
await p.waitForSelector('[data-card-id]');
await p.waitForTimeout(400);
await p.screenshot({ path: 'docs/pipeline.png' });
await p.goto(BASE + '#example=hvac');
await p.waitForSelector('.kpis');
await p.getByRole('button', { name: /Documents/ }).click();
await p.getByRole('menuitem', { name: /LOI draft/ }).or(p.getByRole('button', { name: /LOI draft/ })).first().click();
await p.waitForSelector('.loi');
await p.waitForTimeout(300);
await p.screenshot({ path: 'docs/loi-draft.png' });
await p.evaluate(() => (localStorage.removeItem('searchcase:tour-done'), localStorage.removeItem('searchcase:last')));
await p.goto('about:blank');
await p.goto(BASE);
await p.getByRole('button', { name: 'Residential HVAC service', exact: true }).click();
await p.getByTestId('first-run-tour').getByRole('button', { name: 'Next' }).click();
await p.waitForSelector('.opt, [data-testid=opt-best], h1');
await p.waitForTimeout(800);
await p.screenshot({ path: 'docs/first-run-tour.png' });
await browser.close();
console.log('wrote docs/pipeline.png, docs/loi-draft.png, docs/first-run-tour.png');
