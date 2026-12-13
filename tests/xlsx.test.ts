import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { buildWorkbook } from '../src/export/xlsx';
import { defaultAddOn } from '../src/model/addons';
import { SAMPLES, exampleFinancials, exampleNwc, financialsPatch, nwcSummary, type DealInputs } from '../src/model';

const fin = exampleFinancials();
const nwcEx = exampleNwc(3_500_000);

const soffice = ['/usr/bin/soffice', '/usr/bin/libreoffice', '/Applications/LibreOffice.app/Contents/MacOS/soffice'].find((p) => existsSync(p));

const base = SAMPLES[0].inputs;
const CASES: { name: string; inputs: DealInputs }[] = [
  ...SAMPLES.map((s) => ({ name: s.id, inputs: s.inputs })),
  ...SAMPLES.map((s) => ({ name: s.id + '-downside', inputs: { ...s.inputs, scenario: 'down' as const } })),
  { name: 'zero-growth', inputs: { ...base, revenueGrowth: 0, marginChange: 0 } },
  { name: 'negative-ebitda', inputs: { ...base, reportedEarnings: -250_000, addbacks: [] } },
  { name: 'no-seller-note', inputs: { ...base, sellerNotePct: 0 } },
  { name: 'fee-paid-in-cash', inputs: { ...base, financeGuarantyFee: false } },
  { name: 'over-sba-cap', inputs: { ...base, purchasePrice: 8_000_000, revenue: 12_000_000, reportedEarnings: 1_900_000 } },
  { name: 'seller-2yr-standby', inputs: { ...base, sellerNoteStandbyYears: 2, sellerNoteTermYears: 3, holdYears: 7 } },
  { name: 'small-loan-85pct', inputs: { ...SAMPLES[3].inputs, purchasePrice: 140_000, workingCapital: 0, closingCosts: 5_000 } },
  { name: 'fee-exempt', inputs: { ...SAMPLES[3].inputs, guarantyFeeExempt: true } },
  { name: 'hold-10', inputs: { ...SAMPLES[2].inputs, holdYears: 10 } },
  { name: 'self-funded-with-investors', inputs: { ...base, investorEquityPct: 0.6, prefRate: 0.08, searcherCommonPct: 0.5 } },
  { name: 'all-cash', inputs: { ...base, equityPct: 1, sellerNotePct: 0 } },
  { name: 'qoe-nwc-asset-bonus', inputs: { ...base, ...financialsPatch(fin), financials: fin, nwc: nwcEx, nwcTrueUp: nwcSummary(nwcEx).trueUp, taxStructure: 'asset', ppaInventory: 120_000, ppaEquipment: 350_000, ppaNonCompete: 50_000, equipDepMethod: 'bonus', consultingTotal: 90_000, consultingMonths: 18 } },
  { name: 'asset-macrs-weighted', inputs: { ...base, ...financialsPatch(fin, 'weighted'), financials: { ...fin, basis: 'weighted' }, taxStructure: 'asset', ppaInventory: 80_000, ppaEquipment: 400_000, equipDepMethod: 'macrs7', holdYears: 10 } },
  { name: 'stock-consulting-24', inputs: { ...SAMPLES[1].inputs, taxStructure: 'stock', consultingTotal: 150_000, consultingMonths: 24, nwcTrueUp: -40_000 } },
  { name: 'rollup-3-addons', inputs: { ...base, holdYears: 6, addOns: [{ ...defaultAddOn(0), year: 2 }, { ...defaultAddOn(1), year: 3, multiple: 4.5, debtPct: 0, synergies: 120_000, synergyYears: 3 }, { ...defaultAddOn(2), year: 5, ebitda: 400_000, revenue: 2_600_000, growth: -0.02, debtTermYears: 3, costsPct: 0.08 }] } },
  { name: 'rollup-searchfund-downside', inputs: { ...SAMPLES.find((s) => s.inputs.mode === 'search_fund')!.inputs, scenario: 'down' as const, addOns: [{ ...defaultAddOn(0), year: 1, debtPct: 0.8, debtRate: 0.11 }, { ...defaultAddOn(1), year: 4 }] } },
  { name: 'rollup-after-exit-and-negative', inputs: { ...base, holdYears: 3, addOns: [{ ...defaultAddOn(0), year: 5 }, { ...defaultAddOn(1), year: 2, ebitda: -100_000, synergies: -20_000 }] } },
  { name: 'rollup-self-funded-investors', inputs: { ...base, investorEquityPct: 0.5, prefRate: 0.08, searcherCommonPct: 0.6, holdYears: 7, addOns: [{ ...defaultAddOn(0), year: 3, debtPct: 0.4, debtTermYears: 10 }] } },
  { name: 'asset-ppa-exceeds-price', inputs: { ...SAMPLES[3].inputs, taxStructure: 'asset', ppaInventory: 900_000, ppaEquipment: 900_000, nwcTrueUp: -150_000 } },
];

function close(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= Math.max(0.01, 1e-7 * Math.abs(b));
  return a === b;
}

describe.skipIf(!soffice)('xlsx reconciles with the app (LibreOffice recalculation)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sc-xlsx-'));
  const out = join(dir, 'out');
  mkdirSync(out);
  const built: { name: string; checks: Awaited<ReturnType<typeof buildWorkbook>>['checks'] }[] = [];
  it('builds and recalculates every case', async () => {
    const files: string[] = [];
    for (const c of CASES) {
      const { wb, checks } = await buildWorkbook(ExcelJS, c.inputs, { cacheResults: false });
      const f = join(dir, c.name + '.xlsx');
      writeFileSync(f, Buffer.from(await wb.xlsx.writeBuffer()));
      files.push(f);
      built.push({ name: c.name, checks });
    }
    execFileSync(soffice!, ['--headless', '--calc', '--convert-to', 'xlsx', '--outdir', out, ...files], { stdio: 'ignore', timeout: 240_000 });
  }, 300_000);

  it('every formula cell matches the app model', async () => {
    let compared = 0;
    const mismatches: string[] = [];
    for (const b of built) {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.readFile(join(out, b.name + '.xlsx'));
      for (const ch of b.checks) {
        const v = wb.getWorksheet(ch.sheet)!.getCell(ch.addr).value as { result?: unknown } | number | string | null;
        // ExcelJS drops falsy cached results (0 and "") when reading, so a formula cell without a result is 0 or "".
        let got: unknown = v && typeof v === 'object' ? ('result' in v && v.result !== undefined ? v.result : ch.expected === '' ? '' : 0) : v;
        if (got && typeof got === 'object' && 'error' in (got as object)) got = 'ERR:' + (got as { error: string }).error;
        if (got === undefined || got === null) got = '';
        compared++;
        if (!close(got, ch.expected)) mismatches.push(b.name + ' ' + ch.sheet + '!' + ch.addr + (ch.name ? ' (' + ch.name + ')' : '') + ' xlsx=' + String(got) + ' app=' + String(ch.expected));
      }
    }
    console.log('xlsx reconciliation: ' + compared + ' formula cells compared, ' + mismatches.length + ' mismatches');
    if (mismatches.length) console.log(mismatches.slice(0, 40).join('\n'));
    expect(mismatches).toEqual([]);
    expect(compared).toBeGreaterThan(5000);
  });
});
