import { useMemo, useRef, useState } from 'react';
import { EmptyState, ErrorNote } from './states';
import {
  ADJ_CATEGORIES,
  EXAMPLE_PNL,
  FIN_CATEGORIES,
  TEMPLATE_ROWS,
  basisLabel,
  computeFinancials,
  exampleFinancials,
  finAnomalies,
  financialsPatch,
  parseDelimited,
  tableToFinancials,
  templateCsv,
  withProposals,
  type AdjCategory,
  type FinAdjustment,
  type FinBasis,
  type FinCategory,
  type Financials,
} from '../model/qoe';
import { blankNwc, exampleNwc, nwcOf, nwcSummary, type NwcRow, type NwcState } from '../model/nwc';
import { runModel } from '../model/model';
import type { DealInputs } from '../model/types';
import { NumberField, Segmented } from './fields';
import { pct, usd } from './format';

type SetInputs = (f: (p: DealInputs) => DealInputs) => void;

function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

type ExcelMod = typeof import('exceljs');
async function loadExcel(): Promise<ExcelMod> {
  const mod = (await import('exceljs')) as unknown as { default?: ExcelMod } & ExcelMod;
  return (mod.default ?? mod) as ExcelMod;
}

async function templateXlsx(): Promise<Blob> {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('P&L');
  ws.columns = [{ width: 36 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 16 }];
  for (const r of TEMPLATE_ROWS) ws.addRow(r);
  ws.getRow(1).font = { bold: true };
  for (let r = 2; r <= TEMPLATE_ROWS.length; r++) for (let c = 2; c <= 5; c++) ws.getCell(r, c).numFmt = '#,##0;(#,##0)';
  const help = wb.addWorksheet('How to fill');
  help.columns = [{ width: 110 }];
  [
    'SearchCase P&L template. Keep the first row as period labels: up to three fiscal years (e.g. FY2023) plus an optional TTM column (label it TTM or LTM).',
    'One row per line item, as it appears on the tax return or the seller\'s P&L. Add or delete rows freely; SearchCase maps each label to a standard category and you can change any mapping.',
    'Enter expenses as positive numbers (negatives and (parentheses) also work). Leave subtotal rows in or out: rows called Total, Gross profit, Net income or EBITDA are ignored by default.',
    'Upload this file on the Financials tab. Nothing leaves your browser.',
  ].forEach((t) => help.addRow([t]));
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

async function readXlsx(file: File): Promise<(string | number | null)[][]> {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.worksheets.find((w) => w.actualRowCount > 1) ?? wb.worksheets[0];
  if (!ws) throw new Error('The workbook has no sheets.');
  const rows: (string | number | null)[][] = [];
  ws.eachRow({ includeEmpty: false }, (row) => {
    const out: (string | number | null)[] = [];
    for (let c = 1; c <= Math.min(row.cellCount, 30); c++) {
      const v = row.getCell(c).value as unknown;
      let x: string | number | null = null;
      if (typeof v === 'number' || typeof v === 'string') x = v;
      else if (v instanceof Date) x = v.toISOString().slice(0, 10);
      else if (v && typeof v === 'object') {
        const o = v as { result?: unknown; richText?: { text: string }[]; text?: string };
        if (typeof o.result === 'number' || typeof o.result === 'string') x = o.result;
        else if (o.richText) x = o.richText.map((t) => t.text).join('');
        else if (typeof o.text === 'string') x = o.text;
      }
      out.push(x);
    }
    rows.push(out);
  });
  return rows;
}

/** Compact numeric cell editor for tables (commits on blur / Enter). */
function CellNum({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? Math.round(value).toLocaleString('en-US');
  const commit = () => {
    if (text === null) return;
    const n = Number(text.replace(/[$,\s]/g, '').replace(/^\((.*)\)$/, '-$1'));
    if (Number.isFinite(n)) onChange(n);
    setText(null);
  };
  return (
    <input
      className="cellnum"
      inputMode="decimal"
      aria-label={label}
      value={shown}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
      }}
    />
  );
}

function TrendChart({ fin }: { fin: Financials }) {
  const calc = computeFinancials(fin);
  const W = 680;
  const H = 190;
  const pad = { l: 56, r: 56, t: 12, b: 34 };
  const max = Math.max(1, ...calc.map((c) => c.revenue));
  const n = calc.length;
  const bw = (W - pad.l - pad.r) / n;
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - Math.max(0, v) / max);
  const maxE = Math.max(1, ...calc.map((c) => Math.max(c.reportedEbitda, c.adjustedEarnings)));
  const ye = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - Math.max(0, v) / maxE);
  return (
    <svg className="trend" viewBox={'0 0 ' + W + ' ' + H} role="img" aria-label={'Revenue and earnings by period: ' + calc.map((c) => c.label + ' revenue ' + usd(c.revenue, { compact: true }) + ', reported EBITDA ' + usd(c.reportedEbitda, { compact: true })).join('; ')}>
      {[0, 0.5, 1].map((f) => (
        <g key={f}>
          <line x1={pad.l} x2={W - pad.r} y1={y(max * f)} y2={y(max * f)} stroke="var(--line)" />
          <text x={pad.l - 6} y={y(max * f) + 4} textAnchor="end" fontSize="11" fill="var(--muted)">
            {usd(max * f, { compact: true })}
          </text>
          <text x={W - pad.r + 6} y={ye(maxE * f) + 4} textAnchor="start" fontSize="11" fill="var(--brand)">
            {usd(maxE * f, { compact: true })}
          </text>
        </g>
      ))}
      {calc.map((c, k) => (
        <g key={k}>
          <rect x={pad.l + k * bw + bw * 0.2} width={bw * 0.6} y={y(c.revenue)} height={H - pad.b - y(c.revenue)} rx="4" fill={c.kind === 'ttm' ? 'var(--c-ebitda)' : 'var(--brand-line)'} />
          <text x={pad.l + k * bw + bw / 2} y={H - 14} textAnchor="middle" fontSize="12" fill="var(--ink-2)">
            {c.label}
          </text>
          <text x={pad.l + k * bw + bw / 2} y={H - 2} textAnchor="middle" fontSize="10.5" fill="var(--muted)">
            GM {pct(c.grossMargin, 0)} · EBITDA {pct(c.ebitdaMargin, 0)}
          </text>
        </g>
      ))}
      <polyline fill="none" stroke="var(--brand)" strokeWidth="2.5" points={calc.map((c, k) => pad.l + k * bw + bw / 2 + ',' + ye(c.reportedEbitda)).join(' ')} />
      <polyline fill="none" stroke="var(--c-line)" strokeWidth="2.5" strokeDasharray="5 4" points={calc.map((c, k) => pad.l + k * bw + bw / 2 + ',' + ye(c.adjustedEarnings)).join(' ')} />
      {calc.map((c, k) => (
        <circle key={k} cx={pad.l + k * bw + bw / 2} cy={ye(c.reportedEbitda)} r="3.5" fill="var(--brand)" />
      ))}
    </svg>
  );
}

const STATUS_OPTS: { value: FinAdjustment['status']; label: string }[] = [
  { value: 'proposed', label: 'Proposed' },
  { value: 'accepted', label: 'Accept' },
  { value: 'rejected', label: 'Reject' },
];

export function FinancialsView({ inputs, setInputs, say, onBack }: { inputs: DealInputs; setInputs: SetInputs; say: (s: string) => void; onBack: () => void }) {
  const fin = inputs.financials ?? null;
  const nwc = inputs.nwc ?? null;
  const fileRef = useRef<HTMLInputElement>(null);
  const [paste, setPaste] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<'qoe' | 'nwc'>('qoe');

  const setFin = (f: Financials | null, reprop = false) => setInputs((p) => ({ ...p, financials: f && reprop ? withProposals(f) : f }));
  const setNwc = (n: NwcState | null) => setInputs((p) => ({ ...p, nwc: n }));

  const load = (rows: (string | number | null)[][], from: string) => {
    try {
      const f = tableToFinancials(rows, fin);
      setFin(f);
      setErr(null);
      say('Loaded ' + f.lines.length + ' line items over ' + f.periods.length + ' periods from ' + from + '. Check the category mapping.');
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const onFile = async (file: File) => {
    try {
      if (/\.xlsx$/i.test(file.name)) load(await readXlsx(file), file.name);
      else load(parseDelimited(await file.text()), file.name);
    } catch (e) {
      setErr('Could not read ' + file.name + ': ' + (e as Error).message);
    }
  };

  const calc = useMemo(() => (fin ? computeFinancials(fin) : []), [fin]);
  const anomalies = useMemo(() => (fin ? finAnomalies(fin, calc) : []), [fin, calc]);
  const patch = useMemo(() => (fin ? financialsPatch(fin) : null), [fin]);
  const applied = !!patch && Math.abs(patch.reportedEarnings - inputs.reportedEarnings) <= 1 && Math.abs(patch.revenue - inputs.revenue) <= 1;

  const push = () => {
    if (!fin || !patch) return;
    setInputs((p) => ({ ...p, ...patch }));
    say('Model updated from the QoE (' + basisLabel(fin) + '): revenue ' + usd(patch.revenue) + ', reported EBITDA ' + usd(patch.reportedEarnings) + ', ' + patch.addbacks.length + ' add-backs.');
  };

  const updAdj = (id: string, f: (a: FinAdjustment) => FinAdjustment) => fin && setFin({ ...fin, adjustments: fin.adjustments.map((a) => (a.id === id ? f(a) : a)) });

  const nPer = fin?.periods.length ?? 0;
  const head = (
    <div className="page__head">
      <div>
        <h1>Financials &amp; quality of earnings</h1>
        <p className="muted">Upload the seller’s P&amp;L, map it, normalize it, and push a defensible EBITDA into the model. Then set the working-capital peg. Everything stays in this browser.</p>
      </div>
      <div className="page__actions">
        <button type="button" className="btn btn--light" onClick={onBack}>
          ← Model
        </button>
        <button type="button" className="btn btn--light" onClick={() => download(new Blob([templateCsv()], { type: 'text/csv' }), 'searchcase-pnl-template.csv')}>
          Template .csv
        </button>
        <button type="button" className="btn btn--light" onClick={async () => download(await templateXlsx(), 'searchcase-pnl-template.xlsx')}>
          Template .xlsx
        </button>
      </div>
    </div>
  );

  return (
    <div className="page page--fin">
      {head}
      <div className="subtabs" role="tablist" aria-label="Financials sections">
        <button type="button" role="tab" aria-selected={tab === 'qoe'} className={tab === 'qoe' ? 'is-on' : ''} onClick={() => setTab('qoe')}>
          P&amp;L &amp; QoE {fin ? <span className="nav-count">{fin.adjustments.filter((a) => a.status === 'accepted').length}</span> : null}
        </button>
        <button type="button" role="tab" aria-selected={tab === 'nwc'} className={tab === 'nwc' ? 'is-on' : ''} onClick={() => setTab('nwc')}>
          Working capital peg
        </button>
      </div>

      {tab === 'qoe' && (
        <>
          <section className="card" aria-labelledby="fin-import">
            <div className="card__head">
              <h3 id="fin-import">1. Import 3 years (+ TTM) of P&amp;L</h3>
              {fin && (
                <button type="button" className="link-btn" onClick={() => (setFin(null), say('P&L cleared.'))}>
                  Clear P&amp;L
                </button>
              )}
            </div>
            <div className="fin-import">
              <div className="fin-import__drop">
                <button type="button" className="btn btn--light" onClick={() => fileRef.current?.click()}>
                  Upload .csv or .xlsx
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,.tsv,.txt,.xlsx,text/csv"
                  hidden
                  aria-label="Upload P&L file"
                  data-testid="pnl-file"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void onFile(f);
                    e.target.value = '';
                  }}
                />
                <button type="button" className="btn btn--light" onClick={() => load(EXAMPLE_PNL, 'the example') }>
                  Load example P&amp;L
                </button>
                <button
                  type="button"
                  className="btn btn--light"
                  onClick={() => {
                    const ex = exampleFinancials();
                    setFin(ex);
                    say('Example HVAC P&L loaded with the documented adjustments accepted.');
                  }}
                >
                  Example with adjustments
                </button>
              </div>
              <label className="fin-paste">
                <span>…or paste from Excel / Google Sheets (first row = periods, first column = line items)</span>
                <textarea rows={3} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'Line item\tFY2023\tFY2024\tFY2025\tTTM\nRevenue\t2,610,000\t2,740,000\t3,080,000\t3,150,000'} />
              </label>
              <button type="button" className="btn btn--light" disabled={!paste.trim()} onClick={() => load(parseDelimited(paste), 'the pasted table')}>
                Import pasted table
              </button>
            </div>
            {err && (
              <ErrorNote>{err}</ErrorNote>
            )}
          </section>

          {!fin ? (
            <EmptyState big icon="table" title="No P&L yet">
              Download the template, fill in the seller’s last three fiscal years (and a trailing-twelve-month column if you have it), then upload it. Or load the example to see how it works.
            </EmptyState>
          ) : (
            <>
              <section className="card" aria-labelledby="fin-map">
                <div className="card__head">
                  <h3 id="fin-map">2. Map line items</h3>
                  <span className="muted small">Smart defaults from the labels; change any category. Expenses are taken as absolute values.</span>
                </div>
                <div className="scroll-x" tabIndex={0} role="region" aria-label="Line item mapping">
                  <table className="tbl tbl--fin">
                    <thead>
                      <tr>
                        <th scope="col">Line item</th>
                        <th scope="col">Category</th>
                        {fin.periods.map((p, k) => (
                          <th key={k} scope="col" className="num">
                            {p.label}
                            {p.kind === 'ttm' && <span className="tag">TTM</span>}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {fin.lines.map((l) => (
                        <tr key={l.id} className={l.category === 'ignore' ? 'is-ignored' : ''}>
                          <th scope="row">{l.label}</th>
                          <td>
                            <select
                              className="cellsel"
                              aria-label={'Category for ' + l.label}
                              value={l.category}
                              onChange={(e) => setFin({ ...fin, lines: fin.lines.map((x) => (x.id === l.id ? { ...x, category: e.target.value as FinCategory } : x)) }, true)}
                            >
                              {FIN_CATEGORIES.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          {l.values.map((v, p) => (
                            <td key={p} className="num">
                              {usd(v)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <div className="grids">
                <section className="card" aria-labelledby="fin-trend">
                  <div className="card__head">
                    <h3 id="fin-trend">3. Trends</h3>
                  </div>
                  <TrendChart fin={fin} />
                  <div className="legend legend--fin">
                    <span><i className="sw sw--bar" />Revenue (left axis)</span>
                    <span><i className="sw sw--line" />Reported EBITDA</span>
                    <span><i className="sw sw--dash" />Adjusted earnings / SDE (right axis)</span>
                  </div>
                  <div className="scroll-x" tabIndex={0} role="region" aria-label="Earnings by period">
                    <table className="tbl tbl--compact" data-testid="fin-summary">
                      <thead>
                        <tr>
                          <th scope="col" />
                          {calc.map((c, k) => (
                            <th key={k} scope="col" className="num">
                              {c.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <th scope="row">Revenue</th>
                          {calc.map((c, k) => (
                            <td key={k} className="num">{usd(c.revenue)}</td>
                          ))}
                        </tr>
                        <tr>
                          <th scope="row">Growth</th>
                          {calc.map((c, k) => (
                            <td key={k} className="num">{k > 0 && calc[k - 1].revenue > 0 && c.kind === 'fy' ? pct(c.revenue / calc[k - 1].revenue - 1) : '–'}</td>
                          ))}
                        </tr>
                        <tr>
                          <th scope="row">Gross margin</th>
                          {calc.map((c, k) => (
                            <td key={k} className="num">{pct(c.grossMargin)}</td>
                          ))}
                        </tr>
                        <tr>
                          <th scope="row">Reported EBITDA</th>
                          {calc.map((c, k) => (
                            <td key={k} className="num">{usd(c.reportedEbitda)}</td>
                          ))}
                        </tr>
                        <tr>
                          <th scope="row">EBITDA margin</th>
                          {calc.map((c, k) => (
                            <td key={k} className="num">{pct(c.ebitdaMargin)}</td>
                          ))}
                        </tr>
                        <tr>
                          <th scope="row">+ Accepted adjustments</th>
                          {calc.map((c, k) => (
                            <td key={k} className="num">{usd(c.acceptedAdj)}</td>
                          ))}
                        </tr>
                        <tr className="total">
                          <th scope="row">Adjusted earnings (SDE)</th>
                          {calc.map((c, k) => (
                            <td key={k} className="num">{usd(c.adjustedEarnings)}</td>
                          ))}
                        </tr>
                        <tr className="is-key">
                          <th scope="row">Adjusted EBITDA (after market GM pay)</th>
                          {calc.map((c, k) => (
                            <td key={k} className="num">{usd(c.adjustedEbitda)}</td>
                          ))}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="card" aria-labelledby="fin-anom">
                  <div className="card__head">
                    <h3 id="fin-anom">Anomalies</h3>
                    <span className="muted small">{anomalies.length ? anomalies.length + ' flagged' : 'None flagged'}</span>
                  </div>
                  {anomalies.length === 0 ? (
                    <p className="note">No margin swings, declines or late-year spikes on these numbers.</p>
                  ) : (
                    <ul className="flags" data-testid="fin-anomalies">
                      {anomalies.map((a) => (
                        <li key={a.id} className={'flag flag--' + a.level}>
                          <span className="flag__sev">{a.level}</span>
                          <div>
                            <div className="flag__title">{a.title}</div>
                            <p className="flag__detail">{a.detail}</p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>

              <section className="card" aria-labelledby="fin-ledger">
                <div className="card__head">
                  <h3 id="fin-ledger">4. Normalizing adjustments ledger</h3>
                  <button
                    type="button"
                    className="btn btn--light btn--sm"
                    onClick={() =>
                      setFin({
                        ...fin,
                        adjustments: [...fin.adjustments, { id: 'u-' + Date.now().toString(36), category: 'other', label: 'New adjustment', values: fin.periods.map(() => 0), note: '', status: 'accepted', source: 'user' }],
                      })
                    }
                  >
                    + Add adjustment
                  </button>
                </div>
                <div className="grid2 fin-market">
                  <NumberField
                    label="Market pay for a GM replacing the owner"
                    value={fin.marketOwnerComp}
                    min={0}
                    onChange={(v) => setFin({ ...fin, marketOwnerComp: v }, true)}
                    hint="Salary + payroll taxes + benefits. Becomes the model’s operator salary."
                  />
                  <NumberField label="Market rent for the premises (annual)" value={fin.marketRent} min={0} onChange={(v) => setFin({ ...fin, marketRent: v }, true)} hint="Set this to propose a related-party rent adjustment. 0 = skip." />
                </div>
                <div className="scroll-x" tabIndex={0} role="region" aria-label="Adjustment ledger">
                  <table className="tbl tbl--ledger" data-testid="ledger">
                    <thead>
                      <tr>
                        <th scope="col">Adjustment</th>
                        <th scope="col">Type</th>
                        {fin.periods.map((p, k) => (
                          <th key={k} scope="col" className="num">
                            {p.label}
                          </th>
                        ))}
                        <th scope="col">Decision</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fin.adjustments.length === 0 && (
                        <tr>
                          <td colSpan={3 + nPer} className="muted">
                            No adjustments proposed. Map an owner-compensation line or set market rent, or add one.
                          </td>
                        </tr>
                      )}
                      {fin.adjustments.map((a) => (
                        <tr key={a.id} className={'adj adj--' + a.status}>
                          <th scope="row">
                            {a.source === 'user' ? (
                              <input className="celltext" aria-label="Adjustment label" value={a.label} onChange={(e) => updAdj(a.id, (x) => ({ ...x, label: e.target.value.slice(0, 120) }))} />
                            ) : (
                              a.label
                            )}
                            {a.note && <div className="adj__note">{a.note}</div>}
                            {a.source === 'auto' && <span className="tag tag--auto">auto</span>}
                          </th>
                          <td>
                            <select className="cellsel" aria-label={'Type of ' + a.label} value={a.category} onChange={(e) => updAdj(a.id, (x) => ({ ...x, category: e.target.value as AdjCategory }))}>
                              {ADJ_CATEGORIES.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          {a.values.map((v, p) => (
                            <td key={p} className="num">
                              {a.source === 'user' ? (
                                <CellNum value={v} label={a.label + ' ' + fin.periods[p].label} onChange={(n) => updAdj(a.id, (x) => ({ ...x, values: x.values.map((y, q) => (q === p ? n : y)) }))} />
                              ) : (
                                usd(v)
                              )}
                            </td>
                          ))}
                          <td>
                            <div className="mini-seg" role="radiogroup" aria-label={'Decision for ' + a.label}>
                              {STATUS_OPTS.map((o) => (
                                <button key={o.value} type="button" role="radio" aria-checked={a.status === o.value} className={a.status === o.value ? 'is-on is-' + o.value : ''} onClick={() => updAdj(a.id, (x) => ({ ...x, status: o.value }))}>
                                  {o.label}
                                </button>
                              ))}
                              {a.source === 'user' && (
                                <button type="button" aria-label={'Delete ' + a.label} onClick={() => setFin({ ...fin, adjustments: fin.adjustments.filter((x) => x.id !== a.id) })}>
                                  ✕
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="card card--push" aria-labelledby="fin-push">
                <div className="card__head">
                  <h3 id="fin-push">5. Push into the model</h3>
                  {applied ? <span className="pill pill--good">In the model</span> : <span className="pill pill--warn">Not applied</span>}
                </div>
                <Segmented<FinBasis>
                  label="Earnings basis"
                  value={fin.basis}
                  options={[
                    { value: 'ttm', label: 'TTM' },
                    { value: 'latest', label: 'Latest FY' },
                    { value: 'weighted', label: 'Weighted 3-2-1' },
                  ]}
                  onChange={(b) => setFin({ ...fin, basis: b })}
                />
                {patch && (
                  <div className="push-grid">
                    <div className="kpi">
                      <span>Revenue</span>
                      <b>{usd(patch.revenue)}</b>
                      <em>model now {usd(inputs.revenue)}</em>
                    </div>
                    <div className="kpi">
                      <span>Reported EBITDA</span>
                      <b>{usd(patch.reportedEarnings)}</b>
                      <em>model now {usd(inputs.reportedEarnings)}</em>
                    </div>
                    <div className="kpi">
                      <span>Accepted add-backs</span>
                      <b>{usd(patch.addbacks.reduce((a, b) => a + b.amount, 0))}</b>
                      <em>{patch.addbacks.length} items</em>
                    </div>
                    <div className="kpi">
                      <span>Operator salary</span>
                      <b>{usd(patch.operatorSalary ?? inputs.operatorSalary)}</b>
                      <em>{patch.operatorSalary ? 'market GM pay' : 'unchanged'}</em>
                    </div>
                  </div>
                )}
                <p className="note">
                  Basis: <b>{basisLabel(fin)}</b>. The model’s SDE = reported EBITDA + add-backs (× the QoE haircut in the sidebar); adjusted EBITDA subtracts the operator salary. The ledger is included in the Excel export (QoE sheet) and the memo.
                </p>
                <div className="page__actions">
                  <button type="button" className="btn btn--primary" onClick={push} disabled={applied}>
                    {applied ? 'Model uses this basis' : 'Use in model'}
                  </button>
                </div>
              </section>
            </>
          )}
        </>
      )}

      {tab === 'nwc' && <NwcPanel inputs={inputs} nwc={nwc} setNwc={setNwc} setInputs={setInputs} say={say} />}
    </div>
  );
}

const NWC_COLS: { k: keyof Omit<NwcRow, 'label'>; label: string }[] = [
  { k: 'ar', label: 'Accounts receivable' },
  { k: 'inventory', label: 'Inventory' },
  { k: 'ap', label: 'Accounts payable' },
  { k: 'accrued', label: 'Accrued liabilities' },
];

function NwcPanel({ inputs, nwc, setNwc, setInputs, say }: { inputs: DealInputs; nwc: NwcState | null; setNwc: (n: NwcState | null) => void; setInputs: SetInputs; say: (s: string) => void }) {
  const sm = nwc ? nwcSummary(nwc, inputs.revenue) : null;
  const m = useMemo(() => runModel(inputs), [inputs]);
  const applied = !!sm && Math.abs(sm.trueUp - inputs.nwcTrueUp) <= 1;
  const setRow = (idx: number | 'closing', f: (r: NwcRow) => NwcRow) => {
    if (!nwc) return;
    if (idx === 'closing') setNwc({ ...nwc, closing: f(nwc.closing) });
    else setNwc({ ...nwc, periods: nwc.periods.map((r, k) => (k === idx ? f(r) : r)) });
  };
  const rowEl = (r: NwcRow, idx: number | 'closing') => (
    <tr key={idx} className={idx === 'closing' ? 'total' : ''}>
      <th scope="row">
        <input className="celltext" aria-label={'Period label ' + (idx === 'closing' ? 'closing' : idx + 1)} value={r.label} onChange={(e) => setRow(idx, (x) => ({ ...x, label: e.target.value.slice(0, 24) }))} />
      </th>
      {NWC_COLS.map((c) => (
        <td key={c.k} className="num">
          <CellNum value={r[c.k]} label={c.label + ' ' + r.label} onChange={(v) => setRow(idx, (x) => ({ ...x, [c.k]: v }))} />
        </td>
      ))}
      <td className="num">
        <b>{usd(nwcOf(r))}</b>
      </td>
      <td>
        {idx !== 'closing' && nwc && nwc.periods.length > 1 && (
          <button type="button" className="link-btn" aria-label={'Remove ' + r.label} onClick={() => setNwc({ ...nwc, periods: nwc.periods.filter((_, k) => k !== idx) })}>
            ✕
          </button>
        )}
      </td>
    </tr>
  );
  return (
    <>
      <section className="card" aria-labelledby="nwc-h">
        <div className="card__head">
          <h3 id="nwc-h">Net working capital peg</h3>
          <div className="page__actions">
            <button type="button" className="btn btn--light btn--sm" onClick={() => (setNwc(exampleNwc(inputs.revenue)), say('Example: 12 monthly balance sheets scaled to this deal’s revenue.'))}>
              Load 12-month example
            </button>
            <button type="button" className="btn btn--light btn--sm" onClick={() => setNwc(blankNwc())}>
              Blank (4 quarters)
            </button>
            {nwc && (
              <button type="button" className="link-btn" onClick={() => setNwc(null)}>
                Clear
              </button>
            )}
          </div>
        </div>
        <p className="note">
          Most LOIs promise the business is delivered with a “normal level” of working capital: the <b>peg</b>, usually the trailing-12-month average of AR + inventory − AP − accrued liabilities (cash-free, debt-free). At closing, the price is trued up dollar-for-dollar for the difference.
        </p>
        {!nwc ? (
          <EmptyState icon="table" title="No balances yet">Load the example or start a blank table to set the peg.</EmptyState>
        ) : (
          <div className="scroll-x" tabIndex={0} role="region" aria-label="Balance sheet periods">
            <table className="tbl tbl--nwc" data-testid="nwc-table">
              <thead>
                <tr>
                  <th scope="col">Period</th>
                  {NWC_COLS.map((c) => (
                    <th key={c.k} scope="col" className="num">
                      {c.label}
                    </th>
                  ))}
                  <th scope="col" className="num">
                    Operating NWC
                  </th>
                  <th scope="col">
                    <span className="sr-only">Remove</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {nwc.periods.map((r, k) => rowEl(r, k))}
                <tr>
                  <td colSpan={7}>
                    <button
                      type="button"
                      className="link-btn"
                      disabled={nwc.periods.length >= 24}
                      onClick={() => setNwc({ ...nwc, periods: [...nwc.periods, { ...nwc.periods[nwc.periods.length - 1], label: 'P' + (nwc.periods.length + 1) }] })}
                    >
                      + Add period
                    </button>
                  </td>
                </tr>
                {rowEl(nwc.closing, 'closing')}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {nwc && sm && (
        <div className="grids">
          <section className="card" aria-labelledby="nwc-sum">
            <div className="card__head">
              <h3 id="nwc-sum">Peg and closing true-up</h3>
              {applied ? <span className="pill pill--good">In sources &amp; uses</span> : <span className="pill pill--warn">Not applied</span>}
            </div>
            <div className="push-grid" data-testid="nwc-summary">
              <div className="kpi">
                <span>Peg (avg of {nwc.periods.length})</span>
                <b>{usd(sm.peg)}</b>
                <em>
                  range {usd(sm.min, { compact: true })} – {usd(sm.max, { compact: true })}
                </em>
              </div>
              <div className="kpi">
                <span>Est. closing NWC</span>
                <b>{usd(sm.closingNwc)}</b>
                <em>{nwc.closing.label}</em>
              </div>
              <div className={'kpi ' + (sm.trueUp > 0 ? 'kpi--warn' : 'kpi--good')}>
                <span>True-up at close</span>
                <b>{(sm.trueUp > 0 ? '+' : '') + usd(sm.trueUp)}</b>
                <em>{sm.trueUp > 0 ? 'buyer pays seller more' : 'price reduced at close'}</em>
              </div>
              <div className="kpi">
                <span>Peg / revenue</span>
                <b>{pct(sm.pctOfRevenue)}</b>
                <em>model NWC % {pct(inputs.nwcPct)}</em>
              </div>
            </div>
            <p className="note">
              Example: if the business closes with {usd(sm.closingNwc)} of working capital against a {usd(sm.peg)} peg, the buyer {sm.trueUp >= 0 ? 'pays the seller an extra ' + usd(sm.trueUp) : 'pays ' + usd(-sm.trueUp) + ' less'} at close. A final true-up typically follows 60–90 days later on actual balances.
            </p>
            <div className="page__actions">
              <button
                type="button"
                className="btn btn--primary"
                disabled={applied}
                onClick={() => {
                  setInputs((p) => ({ ...p, nwcTrueUp: Math.round(sm.trueUp) }));
                  say(sm.trueUp >= 0 ? 'NWC true-up of ' + usd(sm.trueUp) + ' added to sources & uses.' : 'NWC shortfall: ' + usd(-sm.trueUp) + ' credited against cash needed at close.');
                }}
              >
                {applied ? 'True-up in the model' : 'Apply true-up to sources & uses'}
              </button>
              {sm.pctOfRevenue !== null && Math.abs(sm.pctOfRevenue - inputs.nwcPct) > 0.0005 && (
                <button type="button" className="btn btn--light" onClick={() => (setInputs((p) => ({ ...p, nwcPct: Math.round((sm.pctOfRevenue ?? 0) * 1000) / 1000 })), say('Projection NWC set to ' + pct(sm.pctOfRevenue) + ' of revenue growth.'))}>
                  Use {pct(sm.pctOfRevenue)} for projected NWC
                </button>
              )}
            </div>
          </section>
          <section className="card" aria-labelledby="nwc-cash">
            <div className="card__head">
              <h3 id="nwc-cash">Cash needed at close</h3>
            </div>
            <table className="tbl tbl--compact" data-testid="nwc-uses">
              <tbody>
                {m.su.uses.map((u) => (
                  <tr key={u.label}>
                    <th scope="row">{u.label}</th>
                    <td className="num">{usd(u.amount)}</td>
                  </tr>
                ))}
                <tr className="total">
                  <th scope="row">Total uses</th>
                  <td className="num">{usd(m.su.totalUses)}</td>
                </tr>
                <tr className="is-key">
                  <th scope="row">Buyer cash equity at close</th>
                  <td className="num">{usd(m.su.totalEquity)}</td>
                </tr>
              </tbody>
            </table>
            <p className="note">The working-capital line is cash you put on the balance sheet; the true-up is paid to (or credited by) the seller. Both are funded by the same debt / equity mix.</p>
          </section>
        </div>
      )}
    </>
  );
}
