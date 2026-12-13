// docs/loan-package.png: the loan package screen (HVAC example; the personal figures are invented, for illustration only).
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await (await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 })).newPage();
await p.goto('http://localhost:4317/app/#view=package&example=hvac');
await p.getByRole('button', { name: /Fill with example figures/ }).click();
await p.waitForTimeout(500);
await p.screenshot({ path: 'docs/loan-package.png' });
await browser.close();
