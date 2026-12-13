import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { SAMPLES, runModel } from '../src/model';
import { emptyChecklist } from '../src/model/checklist';
import { buildLoi, defaultLoiTerms } from '../src/model/loi';
import { checklistHtml, lenderPackage, memoHtml, readme } from '../src/export/package';
import { loiDocx } from '../src/export/loiDocx';

const dental = runModel(SAMPLES.find((s) => s.id === 'dental')!.inputs);

describe('document exports', () => {
  it('memo HTML is standalone, labeled as an example and escapes user text', () => {
    const html = memoHtml(runModel({ ...dental.inputs, name: 'A <script>alert(1)</script> deal' }));
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('<style>');
    expect(html).not.toContain('<script>alert');
    expect(html).toContain('Illustrative example');
    expect(html).toMatch(/chance of losing money/);
  });

  it('checklist HTML shows status and notes', () => {
    const st = emptyChecklist();
    st.items['fin-qoe'] = { status: 'done', note: 'Engaged <Acme CPA>' };
    const html = checklistHtml(dental, st);
    expect(html).toContain('Engaged &lt;Acme CPA&gt;');
    expect(html).toContain('Done');
  });

  it('lender package zips memo, live-formula model and checklist', async () => {
    const blob = await lenderPackage(dental, emptyChecklist());
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    expect(Object.keys(files).sort()).toEqual(['00-README.txt', '01-deal-memo.html', '02-model.xlsx', '03-diligence-checklist.csv', '03-diligence-checklist.html', '04-loan-package.html']);
    expect(strFromU8(files['00-README.txt'])).toContain('ILLUSTRATIVE EXAMPLE');
    // xlsx is itself a zip with a workbook inside
    const x = unzipSync(files['02-model.xlsx']);
    expect(Object.keys(x)).toContain('xl/workbook.xml');
    expect(strFromU8(files['03-diligence-checklist.csv']).split('\r\n')[0]).toContain('Group,Item,Status');
    expect(readme(dental, new Date('2026-12-12T12:00:00'))).toContain('December 12, 2026');
  }, 30000);

  it('LOI .docx contains the disclaimer and the terms', async () => {
    const d = buildLoi(dental, { ...defaultLoiTerms('2026-12-12'), sellerName: 'Dr. Example', companyName: 'Example Smiles PC' });
    const blob = await loiDocx(d);
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    const xml = strFromU8(files['word/document.xml']);
    expect(xml).toContain('not legal');
    expect(xml).toContain('Example Smiles PC');
    expect(xml).toContain('$' + Math.round(dental.inputs.purchasePrice).toLocaleString('en-US'));
    expect(strFromU8(files['word/header1.xml'] ?? files[Object.keys(files).find((k) => k.startsWith('word/header'))!])).toContain('NOT LEGAL ADVICE');
  });
});
