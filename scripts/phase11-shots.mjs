// Phase 11 screenshots → docs/compare-cases.png (the three case studies with the HVAC example, all invented businesses).
// The investor one-pager images come from scripts/investor-onepager.mjs. Needs the preview on :4317.
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
await p.goto('http://localhost:4317/app/#view=compare&example=hvac');
await p.getByRole('button', { name: 'Compare the three case studies with the HVAC example' }).click();
await p.waitForSelector('[data-testid=cmp-verdict]');
await p.waitForTimeout(500);
await p.screenshot({ path: 'docs/compare-cases.png', fullPage: true });
await browser.close();
console.log('wrote docs/compare-cases.png');
