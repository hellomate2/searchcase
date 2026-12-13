// Phase 2 visual checks: risk, compare, pipeline, LOI, checklist, learn mode
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { openTab } from './lib-tabs.mjs';
const BASE = process.env.BASE || 'http://localhost:4317/app/';
const OUT = process.env.OUT || 'screenshots-review';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 2, acceptDownloads: true });
const p = await ctx.newPage();
p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
p.on('pageerror', (e) => errors.push(String(e)));
p.on('dialog', (d) => d.accept());
const only = process.argv.slice(2);
const want = (n) => only.length === 0 || only.includes(n);
async function open(hash) {
  await p.goto(BASE + hash);
  await p.reload();
  await p.waitForSelector('.kpis');
}
if (want('risk')) {
  for (const id of ['hvac', 'b2b']) {
    await open('#example=' + id);
    await openTab(p, 'Risk');
    await p.waitForSelector('.mc-tiles', { timeout: 15000 });
    await p.waitForFunction(() => /runs · seed/.test(document.querySelector('.mc-status')?.textContent || ''), null, { timeout: 15000 });
    console.log(id, await p.textContent('.mc-status'), '|', (await p.textContent('.mc-tiles')).slice(0, 220));
    await p.screenshot({ path: OUT + '/11-risk-' + id + '.png', fullPage: true });
  }
}

if (want('compare')) {
  await open('#example=hvac');
  await p.getByRole('button', { name: 'Compare', exact: true }).click();
  await p.getByRole('button', { name: 'Compare the four examples' }).click();
  await p.waitForSelector('.cmp-table');
  console.log('compare ranks:', (await p.$$eval('.cmp-table thead th', (t) => t.map((x) => x.textContent))).join(' | '));
  await p.screenshot({ path: OUT + '/12-compare.png', fullPage: true });
}
if (want('pipeline')) {
  await open('#example=hvac');
  await p.evaluate(() => { localStorage.removeItem('searchcase:pipeline'); localStorage.removeItem('searchcase:deals'); });
  await p.reload(); await p.waitForSelector('.kpis');
  await p.getByRole('button', { name: /^Pipeline/ }).click();
  await p.screenshot({ path: OUT + '/13-pipeline-empty.png' });
  await p.getByRole('button', { name: 'Add the current deal' }).click();
  // add three more example deals via the model page
  for (const [id, stage, step, date] of [['dental', 'loi', 'Send LOI redlines to broker', '2026-12-10'], ['b2b', 'cim', 'Model customer churn from CIM', '2026-12-12'], ['laundromat', 'nda', 'Sign NDA', '2026-12-18']]) {
    await p.getByRole('button', { name: 'Model', exact: true }).click();
    await p.selectOption('#deal-picker', id);
    await p.waitForTimeout(150);
    await p.getByRole('button', { name: /^Pipeline/ }).click();
    await p.getByRole('button', { name: /^\+ Add “/ }).click();
    const card = p.locator('.pcard').filter({ hasText: id === 'b2b' ? 'IT services' : id === 'dental' ? 'dental' : 'Laundromat' }).first();
    await card.getByRole('button', { name: 'Edit' }).click();
    const dlg = p.getByRole('dialog');
    await dlg.getByLabel('Stage', { exact: true }).selectOption(stage);
    await dlg.getByLabel('Next step', { exact: true }).fill(step);
    await dlg.getByLabel('Next step date').fill(date);
    await dlg.getByLabel('Broker / source').fill('Illustrative broker');
    await dlg.getByRole('button', { name: 'Save' }).click();
  }
  await p.locator('.pcard').filter({ hasText: 'HVAC' }).getByRole('button', { name: /forward/ }).click();
  await p.locator('.pcard').filter({ hasText: 'HVAC' }).getByRole('button', { name: /forward/ }).click();
  console.log('pipeline cols:', (await p.$$eval('.col', (c) => c.map((x) => x.querySelector('h2').textContent + ':' + x.querySelectorAll('.pcard').length))).join(' '));
  await p.screenshot({ path: OUT + '/13-pipeline.png', fullPage: true });
  const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Export JSON' }).click()]);
  await dl.saveAs(OUT + '/pipeline-export.json');
  // wipe, then import
  await p.evaluate(() => { localStorage.removeItem('searchcase:pipeline'); });
  await p.reload(); await p.waitForTimeout(300);
  await p.getByRole('button', { name: /^Pipeline/ }).click();
  await p.setInputFiles('input[type=file]', OUT + '/pipeline-export.json');
  await p.waitForTimeout(300);
  console.log('after import cards:', await p.locator('.pcard').count());
  await p.locator('.pcard').filter({ hasText: 'dental' }).getByRole('button', { name: 'Open model' }).click();
  console.log('opened:', await p.textContent('h1'));
}
if (want('diligence')) {
  await open('#example=dental');
  await openTab(p, 'Diligence');
  await p.waitForSelector('.cl-item');
  const boxes = p.locator('.cl-item > input[type=checkbox]');
  for (let k = 0; k < 5; k++) await boxes.nth(k).check();
  await p.locator('.cl-item').nth(1).getByRole('button', { name: /Note/ }).click();
  await p.locator('.cl-item').nth(1).locator('textarea').fill('Bank statements match revenue within 2%.');
  await p.getByLabel('Add your own item').fill('Shadow the office manager for a day');
  await p.getByRole('button', { name: 'Add', exact: true }).click();
  console.log('progress:', await p.textContent('.cl-progress'));
  await p.evaluate(() => document.querySelector('.tabs').scrollIntoView()); await p.waitForTimeout(100); await p.screenshot({ path: OUT + '/14-diligence-dental.png' });
  const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Lender package (.zip)' }).click()]);
  await dl.saveAs(OUT + '/lender-package.zip');
  console.log('package:', dl.suggestedFilename());
}
if (want('loi')) {
  await open('#example=hvac');
  await p.getByRole('button', { name: /Documents/ }).click();
  await p.getByRole('button', { name: /LOI draft/ }).click();
  await p.waitForSelector('.loi');
  await p.getByLabel('Buyer (your name)').fill('Jane Searcher');
  await p.getByLabel('Seller', { exact: true }).fill('Sam Seller');
  await p.getByLabel('Company legal name').fill('Example Cool Air LLC');
  await p.getByLabel('Governing law (state)').fill('Arizona');
  await p.screenshot({ path: OUT + '/15-loi-hvac.png', fullPage: true });
  const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Download .docx' }).click()]);
  await dl.saveAs(OUT + '/loi-draft.docx');
  await p.emulateMedia({ media: 'print' });
  await p.pdf({ path: OUT + '/15-loi-hvac.pdf', format: 'Letter', printBackground: true });
  await p.emulateMedia({ media: 'screen' });
}
if (want('learn')) {
  await open('#example=hvac');
  await p.getByRole('button', { name: /Learn/ }).click();
  await p.waitForSelector('.tour');
  await p.screenshot({ path: OUT + '/16-learn-tour-1.png' });
  await p.getByRole('button', { name: 'Next' }).click();
  await p.getByRole('button', { name: 'Next' }).click();
  await p.waitForTimeout(250);
  await p.screenshot({ path: OUT + '/16-learn-tour-3.png' });
  await p.getByRole('button', { name: 'End tour' }).click();
  await p.getByRole('button', { name: /What is DSCR/ }).first().click();
  await p.screenshot({ path: OUT + '/16-learn-tooltip.png' });
  await p.keyboard.press('Escape');
  await p.getByRole('button', { name: /Learn/ }).click();
}


if (want('mobile')) {
  const m = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
  m.on('pageerror', (e) => errors.push(String(e)));
  m.on('dialog', (d) => d.accept());
  const sw = async (label) => console.log('mobile ' + label + ' scrollWidth', await m.evaluate(() => document.documentElement.scrollWidth));
  await m.goto(BASE + '#example=hvac'); await m.waitForSelector('.kpis');
  await m.screenshot({ path: OUT + '/17-mobile-top.png' }); await sw('model');
  await openTab(m, 'Risk'); await m.waitForSelector('.mc-tiles');
  await m.evaluate(() => document.querySelector('.tabs').scrollIntoView()); await m.waitForTimeout(150);
  await m.screenshot({ path: OUT + '/17-mobile-risk.png', fullPage: false }); await sw('risk');
  await openTab(m, 'Diligence');
  await m.evaluate(() => document.querySelector('.tabs').scrollIntoView()); await m.waitForTimeout(150);
  await m.screenshot({ path: OUT + '/17-mobile-diligence.png' }); await sw('diligence');
  await m.getByRole('button', { name: 'Compare', exact: true }).click();
  await m.getByRole('button', { name: 'Compare the four examples' }).click(); await m.waitForSelector('.cmp-table');
  await m.evaluate(() => document.querySelector('.cmp-table').scrollIntoView()); await m.waitForTimeout(150);
  await m.screenshot({ path: OUT + '/17-mobile-compare.png' }); await sw('compare');
  await m.getByRole('button', { name: /^Pipeline/ }).click(); await m.waitForTimeout(150);
  if (await m.locator('.pcard').count() === 0) await m.getByRole('button', { name: 'Add the current deal' }).click();
  await m.screenshot({ path: OUT + '/17-mobile-pipeline.png' }); await sw('pipeline');
  await m.getByRole('button', { name: 'Model', exact: true }).click();
  await m.getByRole('button', { name: /Documents/ }).click();
  await m.getByRole('button', { name: /LOI draft/ }).click(); await m.waitForSelector('.loi');
  await m.screenshot({ path: OUT + '/17-mobile-loi.png' }); await sw('loi');
  await m.getByRole('button', { name: /Back to model/ }).click();
  await m.getByRole('button', { name: /Learn/ }).click(); await m.waitForSelector('.tour'); await m.waitForTimeout(250);
  await m.screenshot({ path: OUT + '/17-mobile-tour.png' }); await sw('tour');
}


console.log('errors:', errors);
await browser.close();
