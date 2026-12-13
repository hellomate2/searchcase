// Builds docs/loan-package-example.pdf: the SBA loan package for the HVAC example deal.
// Business numbers are the invented HVAC example. The personal figures typed in below are ALSO INVENTED, for illustration only.
// Needs the production preview on :4317 (npx vite build && npx vite preview --port 4317).
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
await p.goto('http://localhost:4317/app/#view=package&example=hvac');
await p.getByRole('button', { name: /Fill with example figures/ }).click();
await p.waitForTimeout(500);
await p.emulateMedia({ media: 'print' });
await p.pdf({ path: 'docs/loan-package-example.pdf', format: 'Letter', printBackground: true });
await browser.close();
console.log('wrote docs/loan-package-example.pdf');
