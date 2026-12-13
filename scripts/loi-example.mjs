// LOI draft for the invented HVAC example → docs/loi-example-hvac.pdf and .docx. Party names and dates are left blank
// (bracketed placeholders), exactly as the app produces them. Needs the preview on :4317.
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
await ctx.addInitScript(() => localStorage.setItem('searchcase:tour-done', 'true'));
const p = await ctx.newPage();
await p.goto('http://localhost:4317/app/#view=loi&example=hvac');
await p.waitForSelector('.loi');
const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: /\.docx/ }).click()]);
await dl.saveAs('docs/loi-example-hvac.docx');
await p.emulateMedia({ media: 'print' });
const pdf = await p.pdf({ path: 'docs/loi-example-hvac.pdf', format: 'Letter', printBackground: true });
const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
await browser.close();
console.log('wrote docs/loi-example-hvac.pdf (' + pages + ' pages) and docs/loi-example-hvac.docx');
