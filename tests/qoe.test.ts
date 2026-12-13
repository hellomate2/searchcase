import { describe, expect, it } from 'vitest';
import {
  basisLabel,
  basisWeights,
  computeFinancials,
  decodeDeal,
  encodeDeal,
  EXAMPLE_PNL,
  exampleFinancials,
  finAnomalies,
  financialsPatch,
  guessCategory,
  parseAmount,
  parseDelimited,
  redFlags,
  runModel,
  sanitizeFinancials,
  SAMPLES,
  tableToFinancials,
  templateCsv,
  withProposals,
  type Financials,
} from '../src/model';

const simple = (): Financials =>
  tableToFinancials([
    ['Line item', 'FY2023', 'FY2024', 'FY2025', 'TTM'],
    ['Sales', 1000, 1100, 1200, 1250],
    ['COGS', 400, 440, 480, 500],
    ['Officer compensation', 100, 100, 100, 100],
    ['Rent', 60, 60, 60, 60],
    ['Other expenses', 140, 150, 160, 165],
    ['Depreciation', 20, 20, 20, 20],
    ['Net income', 280, 330, 380, 405],
  ]);

describe('parsing', () => {
  it('parses accounting number formats', () => {
    expect(parseAmount('$1,234')).toBe(1234);
    expect(parseAmount('(1,234.50)')).toBe(-1234.5);
    expect(parseAmount('-')).toBe(0);
    expect(parseAmount('1.2k')).toBe(1200);
    expect(parseAmount('2M')).toBe(2_000_000);
    expect(parseAmount('500-')).toBe(-500);
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('n/a')).toBeNull();
    expect(parseAmount(42)).toBe(42);
  });
  it('splits tab-pasted and quoted CSV text', () => {
    expect(parseDelimited('a\tb\n1\t"2"')).toEqual([['a', 'b'], ['1', '2']]);
    expect(parseDelimited('Line,FY1\n"Rent, office","1,000"')).toEqual([['Line', 'FY1'], ['Rent, office', '1,000']]);
  });
  it('maps labels to categories with smart defaults', () => {
    expect(guessCategory('Gross receipts')).toBe('revenue');
    expect(guessCategory('Cost of goods sold')).toBe('cogs');
    expect(guessCategory('Officer compensation')).toBe('owner_comp');
    expect(guessCategory("Owner's salary")).toBe('owner_comp');
    expect(guessCategory('Payroll taxes')).toBe('payroll');
    expect(guessCategory('Rent - building')).toBe('rent');
    expect(guessCategory('Interest expense')).toBe('interest');
    expect(guessCategory('Depreciation')).toBe('da');
    expect(guessCategory('PPP loan forgiveness')).toBe('other_income');
    expect(guessCategory('Total expenses')).toBe('ignore');
    expect(guessCategory('Gross profit')).toBe('ignore');
    expect(guessCategory('Advertising')).toBe('opex');
  });
  it('orders fiscal years, keeps TTM last and treats a revenue block as revenue', () => {
    const f = tableToFinancials([
      ['Item', 'TTM Jun-26', 'FY2025', 'FY2023', 'FY2024'],
      ['Service revenue', 4, 3, 1, 2],
      ['Maintenance agreements', 1, 1, 1, 1],
      ['Materials', 1, 1, 1, 1],
    ]);
    expect(f.periods.map((p) => p.label)).toEqual(['FY2023', 'FY2024', 'FY2025', 'TTM Jun-26']);
    expect(f.periods[3].kind).toBe('ttm');
    expect(f.lines[0].values).toEqual([1, 2, 3, 4]);
    expect(f.lines[1].category).toBe('revenue');
    expect(f.lines[2].category).toBe('cogs');
  });
  it('rejects tables without numbers', () => {
    expect(() => tableToFinancials([['a', 'b'], ['x', 'y']])).toThrow();
    expect(() => tableToFinancials([['only header']])).toThrow();
  });
  it('round-trips the CSV template', () => {
    const rows = parseDelimited(templateCsv());
    const f = tableToFinancials(rows);
    expect(f.periods).toHaveLength(4);
    expect(f.lines.length).toBeGreaterThan(8);
  });
});

describe('computation', () => {
  it('computes gross margin, reported EBITDA (before D&A) and net income', () => {
    const c = computeFinancials(simple());
    expect(c[0].revenue).toBe(1000);
    expect(c[0].grossMargin).toBeCloseTo(0.6);
    expect(c[0].reportedEbitda).toBe(1000 - 400 - 100 - 60 - 140);
    expect(c[0].netIncome).toBe(300 - 20);
    expect(c[3].kind).toBe('ttm');
  });
  it('uses absolute values for expenses entered as negatives', () => {
    const f = tableToFinancials([
      ['Item', 'FY2025'],
      ['Revenue', 1000],
      ['Wages', -300],
    ]);
    expect(computeFinancials(f)[0].reportedEbitda).toBe(700);
  });
  it('weights: TTM, latest FY and 1/2/3 weighted average', () => {
    const f = simple();
    expect(basisWeights(f, 'ttm')).toEqual([0, 0, 0, 1]);
    expect(basisWeights(f, 'latest')).toEqual([0, 0, 1, 0]);
    const w = basisWeights(f, 'weighted');
    expect(w[0]).toBeCloseTo(1 / 6);
    expect(w[1]).toBeCloseTo(2 / 6);
    expect(w[2]).toBeCloseTo(3 / 6);
    expect(w[3]).toBe(0);
    expect(basisLabel(f, 'weighted')).toMatch(/Weighted/);
    // TTM requested but missing -> latest FY
    const noTtm = tableToFinancials([
      ['x', 'FY2024', 'FY2025'],
      ['Revenue', 1, 2],
    ]);
    expect(basisWeights(noTtm, 'ttm')).toEqual([0, 1]);
  });
});

describe('adjustments ledger', () => {
  it('proposes owner comp, related-party rent and one-time items, all as proposed', () => {
    const f = withProposals({ ...simple(), marketRent: 48 });
    const ids = f.adjustments.map((a) => a.id);
    expect(ids).toContain('auto-owner-comp');
    expect(ids).toContain('auto-related-rent');
    expect(f.adjustments.every((a) => a.status === 'proposed')).toBe(true);
    expect(f.adjustments.find((a) => a.id === 'auto-related-rent')!.values).toEqual([12, 12, 12, 12]);
  });
  it('keeps user decisions and user items when proposals are refreshed', () => {
    let f = withProposals({ ...simple(), marketRent: 48 });
    f = { ...f, adjustments: [...f.adjustments.map((a) => (a.id === 'auto-owner-comp' ? { ...a, status: 'accepted' as const } : a)), { id: 'u1', category: 'other', label: 'Mine', values: [1, 1, 1, 1], note: '', status: 'accepted', source: 'user' }] };
    const g = withProposals({ ...f, marketRent: 50 });
    expect(g.adjustments.find((a) => a.id === 'auto-owner-comp')!.status).toBe('accepted');
    expect(g.adjustments.find((a) => a.id === 'u1')).toBeTruthy();
    expect(g.adjustments.find((a) => a.id === 'auto-related-rent')!.values).toEqual([10, 10, 10, 10]);
  });
  it('detects a one-period expense spike', () => {
    const f = tableToFinancials([
      ['Item', 'FY2023', 'FY2024', 'FY2025'],
      ['Revenue', 1000, 1000, 1000],
      ['Repairs', 10, 10, 70],
    ]);
    const s = f.adjustments.find((a) => a.id.startsWith('auto-spike'));
    expect(s?.values).toEqual([0, 0, 60]);
  });
  it('only accepted adjustments count; patch uses the chosen basis', () => {
    const f = exampleFinancials();
    const ttm = financialsPatch(f, 'ttm');
    expect(ttm.revenue).toBe(3_250_000);
    expect(ttm.reportedEarnings).toBe(425_000);
    expect(ttm.addbacks.map((a) => a.amount)).toEqual([175_000, 12_000]);
    expect(ttm.operatorSalary).toBe(120_000);
    const latest = financialsPatch(f, 'latest');
    expect(latest.reportedEarnings).toBe(388_000);
    const wtd = financialsPatch(f, 'weighted');
    expect(wtd.reportedEarnings).toBe(Math.round((123_000 + 2 * 83_000 + 3 * 388_000) / 6));
    // legal settlement accepted: shows up in FY2024 only
    expect(wtd.addbacks.some((a) => /Legal/.test(a.label))).toBe(true);
  });
  it('pushing the patch changes the model the way the QoE says', () => {
    const f = exampleFinancials();
    const m = runModel({ ...SAMPLES[0].inputs, ...financialsPatch(f), addbackHaircut: 0, financials: f });
    expect(m.sde).toBe(425_000 + 175_000 + 12_000);
    expect(m.adjEbitda).toBe(612_000 - 120_000);
    expect(computeFinancials(f)[3].adjustedEbitda).toBe(m.adjEbitda);
  });
});

describe('anomalies', () => {
  it('flags margin spikes, hockey-stick growth and heavy adjustments in the example', () => {
    const ids = finAnomalies(exampleFinancials()).map((a) => a.id);
    expect(ids).toContain('em-swing-2');
    expect(ids).toContain('rev-hockey');
    expect(ids).toContain('adj-heavy');
  });
  it('flags declining revenue (high when two years running) and TTM divergence', () => {
    const f = tableToFinancials([
      ['Item', 'FY2023', 'FY2024', 'FY2025', 'TTM'],
      ['Revenue', 1000, 900, 800, 650],
      ['Wages', 500, 450, 400, 330],
      ['Officer salary', 100, 100, 100, 100],
    ]);
    const a = finAnomalies(f);
    expect(a.find((x) => x.id === 'rev-decline')?.level).toBe('high');
    expect(a.find((x) => x.id === 'ttm-diverge')).toBeTruthy();
  });
  it('flags a missing owner compensation line and no revenue mapping', () => {
    const f = tableToFinancials([
      ['Item', 'FY2025'],
      ['Widgets', 100],
    ]);
    const ids = finAnomalies({ ...f, lines: f.lines.map((l) => ({ ...l, category: 'opex' as const })) }).map((a) => a.id);
    expect(ids).toContain('no-owner-comp');
    expect(ids).toContain('no-revenue');
  });
  it('red flags surface QoE anomalies and a QoE basis not pushed into the model', () => {
    const f = exampleFinancials();
    const flags = redFlags(runModel({ ...SAMPLES[0].inputs, financials: f }));
    expect(flags.find((x) => x.id === 'qoe-anomalies')).toBeTruthy();
    expect(flags.find((x) => x.id === 'qoe-not-applied')).toBeTruthy();
    const pushed = redFlags(runModel({ ...SAMPLES[0].inputs, ...financialsPatch(f), financials: f }));
    expect(pushed.find((x) => x.id === 'qoe-not-applied')).toBeFalsy();
  });
});

describe('Excel export', () => {
  it('adds QoE and NWC sheets with the adjustment ledger and statuses', async () => {
    const ExcelJS = (await import('exceljs')).default;
    const { buildWorkbook } = await import('../src/export/xlsx');
    const f = exampleFinancials();
    const { wb, checks } = await buildWorkbook(ExcelJS, { ...SAMPLES[0].inputs, ...financialsPatch(f), financials: f, nwc: (await import('../src/model')).exampleNwc(3e6) }, { cacheResults: true });
    const q = wb.getWorksheet('QoE')!;
    const vals: string[] = [];
    q.eachRow((r) => r.eachCell((c) => typeof c.value === 'string' && vals.push(c.value)));
    for (const a of f.adjustments) expect(vals).toContain(a.label);
    expect(vals.filter((v) => v === 'Accepted')).toHaveLength(3);
    expect(vals.filter((v) => v === 'Proposed')).toHaveLength(2);
    expect(wb.getWorksheet('NWC')).toBeTruthy();
    expect(checks.some((c) => c.sheet === 'QoE' && c.name === 'QoEAdjEBITDA')).toBe(true);
    expect(checks.find((c) => c.name === 'QoEReported')?.expected).toBe(425_000);
    expect(checks.some((c) => c.sheet === 'NWC' && c.name === 'NwcPeg')).toBe(true);
    // no financials -> no extra sheets
    const plain = await buildWorkbook(ExcelJS, SAMPLES[0].inputs, { cacheResults: true });
    expect(plain.wb.getWorksheet('QoE')).toBeUndefined();
    expect(plain.wb.getWorksheet('NWC')).toBeUndefined();
  });
});

describe('sharing', () => {
  it('financials survive a share link and junk is sanitized', () => {
    const f = exampleFinancials();
    const d = decodeDeal(encodeDeal({ ...SAMPLES[0].inputs, financials: f }));
    expect(d?.financials?.lines.length).toBe(f.lines.length);
    expect(d?.financials?.adjustments.filter((a) => a.status === 'accepted').length).toBe(3);
    expect(sanitizeFinancials({ periods: 'x' })).toBeNull();
    const s = sanitizeFinancials({ periods: [{ label: 'FY', kind: 'zzz' }], lines: [{ label: 7, category: 'hack', values: ['1', 2, Infinity] }], adjustments: [{ status: 'weird', values: [5] }], basis: 'nope' });
    expect(s?.periods[0].kind).toBe('fy');
    expect(s?.lines[0]).toMatchObject({ label: '', category: 'opex', values: [0] });
    expect(s?.adjustments[0]).toMatchObject({ status: 'proposed', source: 'user', category: 'other' });
    expect(s?.basis).toBe('latest');
    expect(EXAMPLE_PNL[0]).toHaveLength(5);
  });
});
