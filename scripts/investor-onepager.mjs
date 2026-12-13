// Builds docs/investor-onepager-example.pdf and .png: the investor one-pager for the invented HVAC example deal.
// The thesis fields are left blank on purpose (they print as "To be written by the searcher."); nothing is invented for them.
// The optimizer's pick is included by running it from the page. Needs the production preview on :4317.
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
await p.goto('http://localhost:4317/app/#view=investor&example=hvac');
await p.getByRole('button', { name: 'Run the optimizer and include its pick' }).click();
await p.waitForSelector('[data-testid=onep-pick]');
await p.waitForTimeout(400);
await p.screenshot({ path: 'docs/investor-onepager.png', fullPage: true });
await p.emulateMedia({ media: 'print' });
const pdf = await p.pdf({ path: 'docs/investor-onepager-example.pdf', format: 'Letter', printBackground: true });
const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
await p.setViewportSize({ width: 816, height: 1056 });
await p.locator('[data-testid=onepager]').screenshot({ path: 'docs/investor-onepager-example.png' });
await browser.close();
console.log('wrote docs/investor-onepager-example.pdf (' + pages + ' page' + (pages === 1 ? '' : 's') + ') and .png, docs/investor-onepager.png');
if (pages !== 1) process.exit(1);
