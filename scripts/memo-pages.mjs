import { chromium } from 'playwright';
const BASE = 'http://localhost:4317/app/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p = await (await browser.newContext({ viewport: { width: 1440, height: 960 } })).newPage();
for (const withQoe of [false, true]) {
  await p.goto(BASE + '#view=financials&example=hvac');
  await p.reload();
  if (withQoe) {
    await p.getByRole('button', { name: 'Example with adjustments' }).click();
    await p.getByRole('button', { name: 'Use in model' }).click();
    await p.getByRole('tab', { name: 'Working capital peg' }).click();
    await p.getByRole('button', { name: 'Load 12-month example' }).click();
    await p.getByRole('button', { name: 'Apply true-up to sources & uses' }).click();
    await p.getByRole('button', { name: 'Structure', exact: true }).click();
    await p.getByRole('radio', { name: 'Asset purchase' }).click();
    await p.getByRole('textbox', { name: 'Class V: equipment & vehicles' }).fill('350000');
    await p.getByRole('textbox', { name: 'Class V: equipment & vehicles' }).blur();
    await p.getByRole('textbox', { name: 'Consulting fees (total)' }).fill('60000');
    await p.getByRole('textbox', { name: 'Consulting fees (total)' }).blur();
  }
  await p.getByRole('button', { name: 'Model', exact: true }).click();
  await p.getByRole('button', { name: /Documents/ }).click();
  await p.getByRole('button', { name: /One-page memo/ }).click();
  await p.waitForSelector('.memo');
  await p.waitForTimeout(800);
  await p.emulateMedia({ media: 'print' });
  const pdf = await p.pdf({ format: 'Letter', printBackground: true });
  const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
  console.log('memo', withQoe ? 'with QoE' : 'plain', 'pages', pages);
  if (withQoe) await p.screenshot({ path: 'screenshots-review/25-memo-qoe.png', fullPage: true });
  await p.emulateMedia({ media: 'screen' });
}
await browser.close();
