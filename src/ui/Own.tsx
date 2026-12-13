import { useMemo, useRef, useState, type ReactNode } from 'react';
import { EmptyState, ErrorNote } from './states';
import { ACTUALS_TEMPLATE, actualsCsv, boardPack, computeOwn, defaultOwn, exampleActuals, investorUpdate, monthKey, monthLabel, parseActualsText, parsePeriod, periodLabel, quarterOf, type ActualPeriod, type BoardMetric, type CovenantTest, type OwnResult, type OwnState } from '../model/own';
import type { DealInputs } from '../model/types';
import { BridgeChart, niceMax, useWidth } from './charts';
import { NumberField, Segmented, Toggle } from './fields';
import { mult, pct, usd } from './format';

type SetInputs = (f: (p: DealInputs) => DealInputs) => void;

function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const slug = (s: string) => (s || 'deal').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'deal';
const varPct = (a: number | null, b: number | null) => (a === null || b === null || b === 0 ? null : (a - b) / Math.abs(b));
const varText = (v: number | null) => (v === null ? '–' : (v >= 0 ? '+' : '') + (v * 100).toFixed(1) + '%');
const varClass = (v: number | null, goodUp = true) => (v === null || Math.abs(v) < 0.02 ? 'num' : (v > 0) === goodUp ? 'num pos' : 'num bad');
const runwayText = (m: number | null) => (m === null ? 'Not burning' : m <= 0 ? 'At minimum' : m > 36 ? '> 3 years' : m.toFixed(1) + ' months');

/** Plan LTM DSCR at month a (for the chart). */
function planLtm(r: OwnResult, a: number) {
  let e = 0;
  let c = 0;
  let ds = 0;
  for (let k = a - 11; k <= a; k++) {
    const p = r.plan.month(k);
    e += p.ebitda;
    c += p.consulting;
    ds += p.debtService;
  }
  return { ebitda: e, dscr: ds > 0 ? (e - c) / ds : null };
}

// ------------------------------------------------------------------ chart

type Series = { key: string; label: string; color: string; dashed?: boolean; points: { x: number; y: number | null }[] };

function LineChart({ series, label, fmt, threshold, marker, height = 220 }: { series: Series[]; label: string; fmt: (v: number) => string; threshold?: { y: number; label: string } | null; marker?: { x: number; label: string } | null; height?: number }) {
  const [ref, W] = useWidth();
  const pad = { l: 64, r: 16, t: 14, b: 28 };
  const xs = series.flatMap((s) => s.points.map((p) => p.x));
  const ys = series.flatMap((s) => s.points.map((p) => p.y)).filter((y): y is number => y !== null && Number.isFinite(y));
  if (threshold) ys.push(threshold.y);
  if (xs.length === 0 || ys.length === 0) return <EmptyState icon="chart" title="Not enough data to chart yet">Add a few periods of actuals.</EmptyState>;
  const x0 = Math.min(...xs);
  const x1 = Math.max(x0 + 1, ...xs);
  const lo = Math.min(0, ...ys);
  const hi = niceMax(Math.max(...ys) * 1.05);
  const iw = Math.max(40, W - pad.l - pad.r);
  const ih = height - pad.t - pad.b;
  const X = (v: number) => pad.l + ((v - x0) / (x1 - x0)) * iw;
  const Y = (v: number) => pad.t + ih - ((v - lo) / (hi - lo || 1)) * ih;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => lo + (hi - lo) * f);
  const step = Math.max(1, Math.ceil((x1 - x0) / Math.max(2, Math.floor(iw / 80))));
  const xt: number[] = [];
  for (let v = x0; v <= x1; v += step) xt.push(v);
  return (
    <figure className="chart" ref={ref}>
      <svg viewBox={'0 0 ' + W + ' ' + height} role="img" aria-label={label}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={Y(t)} y2={Y(t)} stroke="var(--line)" />
            <text x={pad.l - 6} y={Y(t) + 4} textAnchor="end" fontSize="11" fill="var(--muted)">
              {fmt(t)}
            </text>
          </g>
        ))}
        {xt.map((v) => (
          <text key={v} x={X(v)} y={height - 8} textAnchor="middle" fontSize="11" fill="var(--muted)">
            {monthLabel(v).replace(/^(\w{3})\w* (\d{2})(\d{2})$/, '$1 $3')}
          </text>
        ))}
        {threshold && (
          <g>
            <line x1={pad.l} x2={W - pad.r} y1={Y(threshold.y)} y2={Y(threshold.y)} stroke="var(--bad)" strokeDasharray="5 4" />
            <text x={W - pad.r} y={Y(threshold.y) - 5} textAnchor="end" fontSize="11" fill="var(--bad)">
              {threshold.label}
            </text>
          </g>
        )}
        {marker && (
          <g>
            <line x1={X(marker.x)} x2={X(marker.x)} y1={pad.t} y2={pad.t + ih} stroke="var(--bad)" />
            <text x={Math.min(X(marker.x) + 4, W - pad.r - 100)} y={pad.t + 10} fontSize="11" fill="var(--bad)" fontWeight="700">
              {marker.label}
            </text>
          </g>
        )}
        {series.map((s) => {
          const segs: string[] = [];
          let cur = '';
          for (const p of s.points) {
            if (p.y === null || !Number.isFinite(p.y)) {
              if (cur) segs.push(cur);
              cur = '';
              continue;
            }
            cur += (cur ? ' L' : 'M') + X(p.x).toFixed(1) + ' ' + Y(p.y).toFixed(1);
          }
          if (cur) segs.push(cur);
          return segs.map((d, k) => <path key={s.key + k} d={d} fill="none" stroke={s.color} strokeWidth="2" strokeDasharray={s.dashed ? '6 4' : undefined} />);
        })}
      </svg>
      <figcaption className="legend">
        {series.map((s) => (
          <span key={s.key}>
            <i style={{ background: s.color, opacity: s.dashed ? 0.6 : 1 }} /> {s.label}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

// ------------------------------------------------------------------ pieces

function Kpi({ label, value, sub, tone, testid }: { label: string; value: ReactNode; sub?: ReactNode; tone?: '' | 'good' | 'warn' | 'bad'; testid?: string }) {
  return (
    <div className={'kpi' + (tone ? ' kpi--' + tone : '')} data-testid={testid}>
      <span>{label}</span>
      <b>{value}</b>
      {sub && <em>{sub}</em>}
    </div>
  );
}

function CellInput({ value, label, onCommit, allowNull = false }: { value: number | null; label: string; onCommit: (v: number | null) => void; allowNull?: boolean }) {
  return (
    <input
      key={String(value)}
      className="cell-in"
      inputMode="decimal"
      aria-label={label}
      defaultValue={value === null ? '' : String(Math.round(value))}
      placeholder={allowNull ? '–' : '0'}
      onBlur={(e) => {
        const t = e.target.value.replace(/[$,\s]/g, '').replace(/^\((.*)\)$/, '-$1');
        if (t === '') return onCommit(allowNull ? null : 0);
        const n = Number(t);
        if (Number.isFinite(n)) onCommit(Math.max(-1e11, Math.min(1e11, n)));
        else e.target.value = value === null ? '' : String(Math.round(value));
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
      }}
    />
  );
}

function testTone(t: CovenantTest | null): '' | 'good' | 'warn' | 'bad' {
  if (!t) return '';
  if (!t.ok) return 'bad';
  return (t.dscrHeadroom !== null && t.dscrHeadroom < 0.15) || (t.levHeadroom !== null && t.levHeadroom < 0.1) ? 'warn' : 'good';
}

export function CovenantTable({ tests, leverageOn, testid = 'covenant-table' }: { tests: CovenantTest[]; leverageOn: boolean; testid?: string }) {
  return (
    <div className="scroll-x" tabIndex={0} role="region" aria-label="Covenant tests">
      <table className="tbl tbl--compact" data-testid={testid}>
        <thead>
          <tr>
            <th scope="col">Test date</th>
            <th scope="col" className="num">LTM DSCR</th>
            <th scope="col" className="num">Min</th>
            <th scope="col" className="num">Headroom</th>
            <th scope="col" className="num">EBITDA cushion</th>
            {leverageOn && (
              <>
                <th scope="col" className="num">Senior lev.</th>
                <th scope="col" className="num">Max</th>
                <th scope="col" className="num">Headroom</th>
              </>
            )}
            <th scope="col">Status</th>
          </tr>
        </thead>
        <tbody>
          {tests.map((t) => (
            <tr key={t.month}>
              <th scope="row">
                {t.label}
                {t.preClose > 0 && <span className="muted small"> · {t.preClose} mo pre-close</span>}
              </th>
              <td className={t.dscrOk ? 'num' : 'num bad'}>{mult(t.dscr)}</td>
              <td className="num">{mult(t.dscrMin)}</td>
              <td className={t.dscrHeadroom !== null && t.dscrHeadroom < 0 ? 'num bad' : 'num'}>{pct(t.dscrHeadroom)}</td>
              <td className="num">{usd(t.dscrCushion, { compact: true })}</td>
              {leverageOn && (
                <>
                  <td className={t.levOk ? 'num' : 'num bad'}>{mult(t.leverage)}</td>
                  <td className="num">{mult(t.leverageMax)}</td>
                  <td className={t.levHeadroom !== null && t.levHeadroom < 0 ? 'num bad' : 'num'}>{pct(t.levHeadroom)}</td>
                </>
              )}
              <td>
                <span className={'status status--' + (t.ok ? (testTone(t) === 'warn' ? 'warn' : 'good') : 'bad')}>{t.ok ? (testTone(t) === 'warn' ? 'Pass · tight' : 'Pass') : 'Breach'}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function warningText(r: OwnResult) {
  const w = r.warning;
  if (w.slope === null) return 'Enter at least 3 months of actuals to project the trend.';
  const trend = 'monthly EBITDA ' + (w.slope < 0 ? 'falling ' : 'rising ') + usd(Math.abs(w.slope), { compact: true }) + ' a month over the last ' + w.basis + ' months';
  if (w.inBreachNow) return 'A covenant is failing at the latest test. Talk to the lender before the compliance certificate is due. Trend: ' + trend + '.';
  if (w.breach) return 'At the current trend (' + trend + '), the ' + (w.breach.covenant === 'dscr' ? 'DSCR' : 'senior leverage') + ' covenant fails at the ' + w.breach.label + ' test, ' + w.breach.monthsAway + ' months after the last actuals, at ' + mult(w.breach.value) + ' vs. ' + (w.breach.covenant === 'dscr' ? mult(r.tests[0]?.dscrMin ?? null) + ' minimum' : mult(r.tests[0]?.leverageMax ?? null) + ' maximum') + '.';
  return 'No breach projected in the next ' + w.horizon + ' months at the current trend (' + trend + ').';
}

// ------------------------------------------------------------------ Own view

export function OwnView({ inputs, setInputs, say, onBack, onBoard }: { inputs: DealInputs; setInputs: SetInputs; say: (s: string) => void; onBack: () => void; onBoard: () => void }) {
  const o = inputs.own;
  const fileRef = useRef<HTMLInputElement>(null);
  const [paste, setPaste] = useState('');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [startMonth, setStartMonth] = useState(() => defaultOwn(inputs).closeMonth);
  const r = useMemo(() => (o ? computeOwn(inputs, o) : null), [inputs, o]);
  const setOwn = (f: (p: OwnState) => OwnState) => setInputs((p) => (p.own ? { ...p, own: f(p.own) } : p));

  const head = (
    <div className="page__head">
      <div>
        <h1>Own: actuals &amp; covenants</h1>
        <p className="muted">After close, track actuals against the plan, test the lender covenants, and see a breach coming before it lands. Everything stays in this browser.</p>
      </div>
      <div className="page__actions">
        <button type="button" className="btn btn--light" onClick={onBack}>
          ← Model
        </button>
        {o && (
          <button type="button" className="btn btn--primary" onClick={onBoard} data-testid="open-board">
            Board pack
          </button>
        )}
      </div>
    </div>
  );

  if (!o || !r) {
    return (
      <div className="page page--own">
        {head}
        <section className="card own-start" aria-labelledby="own-start">
          <h3 id="own-start">Closed on this deal?</h3>
          <p>Switch from underwriting to owning. Enter monthly or quarterly actuals (or import a CSV), and SearchCase compares them to the plan this model already has, rolls an LTM, and tests your SBA/lender DSCR and senior leverage covenants.</p>
          <label className="field">
            <span>First month owned</span>
            <input type="month" value={startMonth} onChange={(e) => setStartMonth(e.target.value)} data-testid="own-close" />
          </label>
          <div className="row-gap">
            <button
              type="button"
              className="btn btn--primary"
              data-testid="own-start"
              onClick={() => {
                if (!parsePeriod(startMonth)) return say('Pick the first month you owned the business.');
                setInputs((p) => ({ ...p, own: { ...defaultOwn(p), closeMonth: startMonth } }));
                say('Tracking started. Add your first month of actuals.');
              }}
            >
              Start tracking
            </button>
            <button
              type="button"
              className="btn btn--light"
              data-testid="own-example"
              onClick={() => {
                if (!parsePeriod(startMonth)) return say('Pick the first month you owned the business.');
                setInputs((p) => ({ ...p, own: exampleActuals(p, startMonth) }));
                say('Loaded 15 months of illustrative actuals.');
              }}
            >
              Try with illustrative actuals
            </button>
          </div>
        </section>
      </div>
    );
  }

  const cur = r.current;
  const lastP = r.last !== null ? r.ltm.find((p) => p.month === r.last) ?? null : null;
  const planNow = r.last !== null ? planLtm(r, r.last) : null;
  const ltmVar = lastP && planNow ? varPct(lastP.ebitda, planNow.ebitda) : null;
  const freqWord = o.frequency === 'monthly' ? 'month' : 'quarter';

  const nextPeriod = (): string => {
    const lastKey = o.periods.at(-1)?.period;
    const lastEnd = lastKey ? parsePeriod(lastKey)!.end : r.plan.c0 - 1;
    if (o.frequency === 'monthly') return monthKey(lastEnd + 1);
    const e = lastKey ? lastEnd + 3 : r.plan.c0 + (2 - (r.plan.c0 % 3));
    return Math.floor(e / 12) + '-Q' + quarterOf(e);
  };
  const addPeriod = () => {
    if (o.periods.length >= 120) return say('That is the 120-period limit.');
    const key = nextPeriod();
    const ms = parsePeriod(key)!;
    const months = o.frequency === 'monthly' ? [ms.end] : [ms.end - 2, ms.end - 1, ms.end];
    const plan = months.map((a) => r.plan.month(a));
    const p: ActualPeriod = { period: key, revenue: Math.round(plan.reduce((s, x) => s + x.revenue, 0)), ebitda: Math.round(plan.reduce((s, x) => s + x.ebitda, 0)), capex: Math.round(plan.reduce((s, x) => s + x.capex, 0)), cash: null, seniorDebt: null };
    setOwn((q) => ({ ...q, isExample: false, periods: [...q.periods, p] }));
    say('Added ' + periodLabel(key) + ', prefilled with plan. Overwrite with actuals.');
  };
  const updPeriod = (k: number, f: Partial<ActualPeriod>) => setOwn((q) => ({ ...q, isExample: false, periods: q.periods.map((p, j) => (j === k ? { ...p, ...f } : p)) }));
  const loadText = (text: string, from: string) => {
    try {
      const res = parseActualsText(text);
      setOwn((q) => ({ ...q, frequency: res.frequency, periods: res.periods, isExample: false }));
      setErr(null);
      say('Imported ' + res.periods.length + ' ' + (res.frequency === 'monthly' ? 'months' : 'quarters') + ' from ' + from + (res.skipped ? ' (' + res.skipped + ' blank rows skipped).' : '.'));
      return true;
    } catch (e) {
      setErr((e as Error).message);
      return false;
    }
  };

  const months: number[] = [];
  if (r.first !== null && r.last !== null) for (let a = Math.max(r.first, r.plan.c0); a <= r.last; a++) months.push(a);
  const dscrSeries: Series[] = [
    { key: 'act', label: 'LTM DSCR (actual)', color: 'var(--brand)', points: r.ltm.filter((p) => p.month >= r.plan.c0).map((p) => ({ x: p.month, y: p.dscr })) },
    { key: 'plan', label: 'Plan', color: 'var(--muted)', dashed: true, points: [...months, ...r.warning.path.map((p) => p.month)].map((a) => ({ x: a, y: planLtm(r, a).dscr })) },
    { key: 'proj', label: 'Trend projection', color: 'var(--bad)', dashed: true, points: (lastP ? [lastP, ...r.warning.path] : r.warning.path).map((p) => ({ x: p.month, y: p.dscr === null ? null : Math.max(0, p.dscr) })) },
  ];
  const ebitdaSeries: Series[] = [
    { key: 'act', label: 'LTM EBITDA (actual)', color: 'var(--c-ebitda)', points: r.ltm.filter((p) => p.month >= r.plan.c0).map((p) => ({ x: p.month, y: p.ebitda })) },
    { key: 'plan', label: 'LTM EBITDA (plan)', color: 'var(--muted)', dashed: true, points: months.map((a) => ({ x: a, y: planLtm(r, a).ebitda })) },
  ];
  const rw = r.runway;
  const cashSeries: Series[] = [
    { key: 'act', label: 'Cash (actual)', color: 'var(--brand)', points: rw.path.filter((p) => !p.projected).map((p) => ({ x: p.month, y: p.cash })) },
    { key: 'proj', label: 'At recent burn', color: 'var(--bad)', dashed: true, points: rw.path.filter((p, k, a) => p.projected || a[k + 1]?.projected === true).map((p) => ({ x: p.month, y: p.cash })) },
    { key: 'plan', label: 'Plan', color: 'var(--muted)', dashed: true, points: months.map((a) => ({ x: a, y: r.plan.cash(a) })) },
  ];

  return (
    <div className="page page--own">
      {head}
      {o.isExample && (
        <div className="banner" role="note">
          <b>Illustrative actuals.</b> Generated from this deal’s plan with a soft patch in the last six months so the early warning has something to show. Replace them with real numbers or import a CSV.
        </div>
      )}

      <div className="kpis" data-testid="own-kpis">
        <Kpi label="LTM adj. EBITDA" value={usd(lastP?.ebitda ?? null, { compact: true })} sub={ltmVar === null ? 'vs. plan –' : varText(ltmVar) + ' vs. plan'} tone={ltmVar === null ? '' : ltmVar < -0.1 ? 'bad' : ltmVar < -0.03 ? 'warn' : 'good'} />
        <Kpi label="LTM DSCR" value={mult(cur?.dscr ?? null)} sub={cur ? 'min ' + mult(o.dscrMin) + ' · ' + cur.label : 'no test date yet'} tone={testTone(cur)} testid="own-dscr" />
        <Kpi label="Headroom" value={pct(cur?.dscrHeadroom ?? null, 0)} sub={cur?.dscrCushion != null ? usd(cur.dscrCushion, { compact: true }) + ' EBITDA cushion' : ''} tone={testTone(cur)} />
        <Kpi label="Senior leverage" value={mult(lastP?.leverage ?? null)} sub={o.leverageOn ? 'max ' + mult(o.leverageMax) : 'covenant off'} tone={!o.leverageOn || !cur ? '' : cur.levOk ? 'good' : 'bad'} />
        <Kpi label="Early warning" value={r.warning.inBreachNow ? 'In breach' : r.warning.breach ? r.warning.breach.label : r.warning.slope === null ? '–' : 'None'} sub={r.warning.breach ? (r.warning.breach.covenant === 'dscr' ? 'DSCR' : 'leverage') + ' fails at trend' : r.warning.slope === null ? 'needs 3+ months' : '36-month horizon'} tone={r.warning.inBreachNow ? 'bad' : r.warning.breach ? 'warn' : r.warning.slope === null ? '' : 'good'} testid="own-warning" />
        <Kpi label="Cash runway" value={runwayText(rw.months)} sub={rw.cash === null ? 'enter cash balances' : usd(rw.cash, { compact: true }) + ' cash'} tone={rw.months === null ? '' : rw.months < 6 ? 'bad' : rw.months < 12 ? 'warn' : 'good'} testid="own-runway" />
      </div>

      <div className={'card own-alert own-alert--' + (r.warning.inBreachNow ? 'bad' : r.warning.breach ? 'warn' : 'good')} role="status" data-testid="own-warning-text">
        {warningText(r)}
      </div>

      <div className="two">
        <section className="card" aria-labelledby="own-setup">
          <div className="card__head">
            <h3 id="own-setup">Setup &amp; covenants</h3>
          </div>
          <div className="grid2">
            <label className="field">
              <span>First month owned</span>
              <input type="month" value={o.closeMonth} onChange={(e) => parsePeriod(e.target.value) && setOwn((q) => ({ ...q, closeMonth: e.target.value }))} />
            </label>
            {o.periods.length === 0 ? (
              <Segmented label="Actuals entered" value={o.frequency} options={[{ value: 'monthly', label: 'Monthly' }, { value: 'quarterly', label: 'Quarterly' }]} onChange={(v) => setOwn((q) => ({ ...q, frequency: v }))} />
            ) : (
              <div className="field">
                <span>Actuals entered</span>
                <p className="small muted">{o.frequency === 'monthly' ? 'Monthly' : 'Quarterly'} (clear actuals to switch)</p>
              </div>
            )}
            <NumberField label="Minimum DSCR" kind="mult" value={o.dscrMin} min={0.5} max={10} onChange={(v) => setOwn((q) => ({ ...q, dscrMin: v }))} hint="SBA lenders commonly test 1.15x–1.25x" />
            <Segmented label="Tested" value={o.testFrequency} options={[{ value: 'quarterly', label: 'Quarterly' }, { value: 'annual', label: 'Annually' }]} onChange={(v) => setOwn((q) => ({ ...q, testFrequency: v }))} />
            <Toggle label="Senior leverage covenant" checked={o.leverageOn} onChange={(v) => setOwn((q) => ({ ...q, leverageOn: v }))} hint="Senior + add-on term debt / LTM EBITDA" />
            {o.leverageOn && <NumberField label="Maximum senior leverage" kind="mult" value={o.leverageMax} min={0.1} max={20} onChange={(v) => setOwn((q) => ({ ...q, leverageMax: v }))} />}
            <NumberField label="Minimum cash" value={o.minCash} min={0} onChange={(v) => setOwn((q) => ({ ...q, minCash: v }))} hint="Runway is measured down to this" />
            <NumberField label="Mark multiple (EV / LTM EBITDA)" kind="mult" value={o.markMultiple ?? r.mark?.entryMultiple ?? 0} min={0} max={30} onChange={(v) => setOwn((q) => ({ ...q, markMultiple: v }))} hint={'Entry multiple ' + mult(r.mark?.entryMultiple ?? null, 1) + (o.markMultiple !== null ? ' · ' : '')} />
          </div>
          {o.markMultiple !== null && (
            <button type="button" className="link-btn small" onClick={() => setOwn((q) => ({ ...q, markMultiple: null }))}>
              Reset mark to the entry multiple
            </button>
          )}
        </section>

        <section className="card" aria-labelledby="own-import">
          <div className="card__head">
            <h3 id="own-import">Import actuals</h3>
          </div>
          <p className="small muted">CSV or tab-separated, one row per {freqWord}: Period, Revenue, EBITDA, and optionally Capex, Cash and Senior debt. Periods like 2027-01, Jan 2027 or Q1 2027. Importing replaces what is in the table.</p>
          <div className="row-gap">
            <button type="button" className="btn btn--light" onClick={() => fileRef.current?.click()}>
              Upload .csv
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.tsv,.txt,text/csv"
              hidden
              aria-label="Upload actuals CSV"
              data-testid="actuals-file"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                if (f.size > 2_000_000) return setErr('That file is over 2 MB. Export just the actuals.');
                loadText(await f.text(), f.name);
              }}
            />
            <button type="button" className="btn btn--light" onClick={() => setPasteOpen((v) => !v)} aria-expanded={pasteOpen}>
              Paste from a spreadsheet
            </button>
            <button type="button" className="btn btn--light" onClick={() => download(new Blob([ACTUALS_TEMPLATE], { type: 'text/csv' }), 'searchcase-actuals-template.csv')}>
              Template .csv
            </button>
            {o.periods.length > 0 && (
              <button type="button" className="btn btn--light" onClick={() => download(new Blob([actualsCsv(o)], { type: 'text/csv' }), slug(inputs.name) + '-actuals.csv')}>
                Export .csv
              </button>
            )}
          </div>
          {pasteOpen && (
            <div className="own-paste">
              <textarea aria-label="Paste actuals" rows={6} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'Period\tRevenue\tEBITDA\nJan 2027\t310000\t52000'} data-testid="actuals-paste" />
              <button type="button" className="btn btn--primary" onClick={() => loadText(paste, 'the paste') && (setPaste(''), setPasteOpen(false))}>
                Import
              </button>
            </div>
          )}
          {err && (
            <ErrorNote testid="actuals-error">{err}</ErrorNote>
          )}
          <div className="row-gap own-import__more">
            <button type="button" className="link-btn small" onClick={() => (setOwn((q) => exampleActuals(inputs, q.closeMonth)), setErr(null), say('Loaded illustrative actuals.'))}>
              Load illustrative actuals
            </button>
            {o.periods.length > 0 && (
              <button type="button" className="link-btn small" onClick={() => window.confirm('Clear all actuals for this deal?') && (setOwn((q) => ({ ...q, periods: [], isExample: false })), say('Actuals cleared.'))}>
                Clear actuals
              </button>
            )}
            <button type="button" className="link-btn small" onClick={() => window.confirm('Stop tracking and delete the actuals for this deal?') && (setInputs((p) => ({ ...p, own: null })), say('Stopped tracking.'))}>
              Stop tracking
            </button>
          </div>
        </section>
      </div>

      <section className="card" aria-labelledby="own-actuals">
        <div className="card__head">
          <h3 id="own-actuals">Actuals vs. plan</h3>
          <button type="button" className="btn btn--light" onClick={addPeriod} data-testid="add-period">
            + Add {freqWord}
          </button>
        </div>
        {o.periods.length === 0 ? (
          <p className="muted">No actuals yet. Add the first {freqWord}, upload a CSV, or load the illustrative set.</p>
        ) : (
          <div className="scroll-x" tabIndex={0} role="region" aria-label="Actuals versus plan">
            <table className="tbl tbl--compact own-table" data-testid="variance-table">
              <thead>
                <tr>
                  <th scope="col">Period</th>
                  <th scope="col" className="num">Revenue</th>
                  <th scope="col" className="num">Plan</th>
                  <th scope="col" className="num">Var.</th>
                  <th scope="col" className="num">EBITDA</th>
                  <th scope="col" className="num">Plan</th>
                  <th scope="col" className="num">Var.</th>
                  <th scope="col" className="num">Capex</th>
                  <th scope="col" className="num">Cash</th>
                  <th scope="col" className="num">Plan cash</th>
                  <th scope="col" className="num">Senior debt</th>
                  <th scope="col">
                    <span className="sr-only">Remove</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {o.periods.map((p, k) => {
                  const row = r.rows.find((x) => x.period === p.period);
                  const rv = row ? varPct(row.revenue, row.planRevenue) : null;
                  const ev = row ? varPct(row.ebitda, row.planEbitda) : null;
                  const lab = periodLabel(p.period);
                  return (
                    <tr key={p.period}>
                      <th scope="row">{lab}</th>
                      <td className="num"><CellInput value={p.revenue} label={lab + ' revenue'} onCommit={(v) => updPeriod(k, { revenue: v ?? 0 })} /></td>
                      <td className="num muted">{usd(row?.planRevenue ?? null, { compact: true })}</td>
                      <td className={varClass(rv)}>{varText(rv)}</td>
                      <td className="num"><CellInput value={p.ebitda} label={lab + ' EBITDA'} onCommit={(v) => updPeriod(k, { ebitda: v ?? 0 })} /></td>
                      <td className="num muted">{usd(row?.planEbitda ?? null, { compact: true })}</td>
                      <td className={varClass(ev)}>{varText(ev)}</td>
                      <td className="num"><CellInput value={p.capex} label={lab + ' capex'} onCommit={(v) => updPeriod(k, { capex: v ?? 0 })} /></td>
                      <td className="num"><CellInput value={p.cash} allowNull label={lab + ' cash'} onCommit={(v) => updPeriod(k, { cash: v })} /></td>
                      <td className="num muted">{usd(row?.planCash ?? null, { compact: true })}</td>
                      <td className="num"><CellInput value={p.seniorDebt} allowNull label={lab + ' senior debt'} onCommit={(v) => updPeriod(k, { seniorDebt: v })} /></td>
                      <td>
                        <button type="button" className="link-btn small" aria-label={'Remove ' + lab} onClick={() => setOwn((q) => ({ ...q, periods: q.periods.filter((_, j) => j !== k) }))}>
                          ✕
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="small muted">Blank senior debt uses the loan schedule. Plan cash = working capital at close plus the model’s retained free cash flow.</p>
          </div>
        )}
      </section>

      <div className="two">
        <section className="card" aria-labelledby="own-dscr-chart">
          <div className="card__head">
            <h3 id="own-dscr-chart">Covenant DSCR: actual, plan and trend</h3>
          </div>
          <LineChart series={dscrSeries} label="LTM debt service coverage, actual versus plan, with the trend projection" fmt={(v) => v.toFixed(2) + 'x'} threshold={{ y: o.dscrMin, label: 'Covenant ' + o.dscrMin.toFixed(2) + 'x' }} marker={r.warning.breach ? { x: r.warning.breach.month, label: 'Projected breach ' + r.warning.breach.label } : null} />
        </section>
        <section className="card" aria-labelledby="own-ltm-chart">
          <div className="card__head">
            <h3 id="own-ltm-chart">Rolling LTM EBITDA</h3>
          </div>
          <LineChart series={ebitdaSeries} label="Rolling last-twelve-months EBITDA, actual versus plan" fmt={(v) => usd(v, { compact: true })} />
          {lastP && lastP.preClose > 0 && <p className="small muted">The latest LTM includes {lastP.preClose} pre-close months at the seller’s historical run rate (how lenders usually test the first year).</p>}
        </section>
      </div>

      <section className="card" aria-labelledby="own-tests">
        <div className="card__head">
          <h3 id="own-tests">Covenant compliance ({o.testFrequency === 'quarterly' ? 'quarterly' : 'annual'} tests)</h3>
        </div>
        {r.tests.length === 0 ? <p className="muted">The first test date needs actuals through a {o.testFrequency === 'quarterly' ? 'calendar quarter end' : 'December'}.</p> : <CovenantTable tests={r.tests} leverageOn={o.leverageOn} />}
        <p className="small muted">DSCR = LTM adj. EBITDA less seller consulting / LTM scheduled debt service (senior, seller note and add-on loans). Headroom = DSCR / minimum − 1. EBITDA cushion = how much LTM EBITDA could fall before the test fails. Check your loan agreement: definitions vary (taxes, distributions, capex).</p>
      </section>

      <section className="card" aria-labelledby="own-runway">
        <div className="card__head">
          <h3 id="own-runway">Cash runway</h3>
        </div>
        {rw.cash === null ? (
          <p className="muted">Enter period-end cash balances to see the runway.</p>
        ) : (
          <>
            <p data-testid="runway-text">
              Cash is {usd(rw.cash)}{rw.monthlyChange !== null && <> and has moved {rw.monthlyChange >= 0 ? '+' : '−'}{usd(Math.abs(rw.monthlyChange))}/month over the last {rw.basisMonths} months</>}.{' '}
              {rw.months === null ? 'At that pace cash is not falling.' : rw.months <= 0 ? 'Cash is at or below your ' + usd(rw.minCash) + ' minimum.' : 'At that pace it reaches your ' + usd(rw.minCash) + ' minimum in ' + runwayText(rw.months) + '.'}
            </p>
            <LineChart series={cashSeries} label="Cash balance, actual and at the recent burn rate" fmt={(v) => usd(v, { compact: true })} threshold={rw.minCash > 0 ? { y: rw.minCash, label: 'Minimum ' + usd(rw.minCash, { compact: true }) } : null} height={180} />
          </>
        )}
      </section>
    </div>
  );
}

// ------------------------------------------------------------------ Board pack

function fmtMetric(v: number | null, kind: BoardMetric['kind']) {
  return kind === 'usd' ? usd(v) : kind === 'pct' ? pct(v) : mult(v);
}

function MetricTable({ rows, title, testid }: { rows: BoardMetric[]; title: string; testid: string }) {
  return (
    <table className="tbl tbl--compact" data-testid={testid}>
      <thead>
        <tr>
          <th scope="col">{title}</th>
          <th scope="col" className="num">Actual</th>
          <th scope="col" className="num">Plan</th>
          <th scope="col" className="num">Variance</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((m) => {
          const v = m.kind === 'pct' ? (m.actual !== null && m.plan !== null ? m.actual - m.plan : null) : varPct(m.actual, m.plan);
          const good = m.label !== 'Capex';
          return (
            <tr key={m.label}>
              <th scope="row">{m.label}</th>
              <td className="num">{fmtMetric(m.actual, m.kind)}</td>
              <td className="num">{fmtMetric(m.plan, m.kind)}</td>
              <td className={varClass(v, good)}>{m.kind === 'pct' ? (v === null ? '–' : (v >= 0 ? '+' : '') + (v * 10000).toFixed(0) + ' bps') : varText(v)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function BoardView({ inputs, say, onBack }: { inputs: DealInputs; say: (s: string) => void; onBack: () => void }) {
  const o = inputs.own;
  const r = useMemo(() => (o ? computeOwn(inputs, o) : null), [inputs, o]);
  const [q, setQ] = useState<number | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const quarter = r && r.quarters.length ? (q !== null && r.quarters.includes(q) ? q : r.quarters.at(-1)!) : null;
  const bp = useMemo(() => (o && r && quarter !== null ? boardPack(o, r, quarter) : null), [o, r, quarter]);
  const email = useMemo(() => (bp ? investorUpdate(inputs, bp) : null), [inputs, bp]);
  const name = (inputs.name || 'Company').replace(/^Example: /, '');

  const head = (
    <div className="page__head no-print">
      <div>
        <h1>Quarterly board pack</h1>
        <p className="muted">KPIs vs. plan, covenant compliance, the cap table and a value-creation bridge to the current mark. Print it or save as PDF. The investor update below is text for you to copy. SearchCase never sends anything.</p>
      </div>
      <div className="page__actions">
        <button type="button" className="btn btn--light" onClick={onBack}>
          ← Actuals
        </button>
        {bp && (
          <button type="button" className="btn btn--primary" onClick={() => window.print()} data-testid="print-board">
            Print / save PDF
          </button>
        )}
      </div>
    </div>
  );
  if (!o || !r || !bp || quarter === null) {
    return (
      <div className="page page--board">
        {head}
        <EmptyState big icon="table" title="No full quarter yet">A board pack needs at least one full calendar quarter of actuals after close. Add actuals on the Own page first.</EmptyState>
      </div>
    );
  }
  const t = bp.test;
  const mk = bp.mark;
  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      say(what + ' copied. Paste it into your email client.');
    } catch {
      say('Copy failed. Select the text and copy it by hand.');
    }
  };
  return (
    <div className="page page--board">
      {head}
      <div className="board-controls no-print">
        <label className="field field--inline">
          <span>Quarter</span>
          <select value={quarter} onChange={(e) => setQ(Number(e.target.value))} data-testid="board-quarter">
            {r.quarters.map((a) => (
              <option key={a} value={a}>
                {periodLabel(Math.floor(a / 12) + '-Q' + quarterOf(a))}
              </option>
            ))}
          </select>
        </label>
        {o.isExample && <span className="muted small">Illustrative actuals</span>}
      </div>

      <article className="bpack" data-testid="board-pack" aria-label={'Board pack ' + bp.label}>
        <header className="bpack__cover">
          <div>
            <p className="bpack__kicker">Board of directors · {bp.label}</p>
            <h2>{name}</h2>
          </div>
          <p className="muted small">Prepared with SearchCase · {o.isExample ? 'illustrative actuals · ' : ''}internal estimates, not an appraisal</p>
        </header>

        <div className="kpis bpack__kpis">
          <Kpi label={'Revenue ' + bp.label} value={usd(bp.quarterRows[0].actual, { compact: true })} sub={varText(varPct(bp.quarterRows[0].actual, bp.quarterRows[0].plan)) + ' vs. plan'} />
          <Kpi label="Adj. EBITDA" value={usd(bp.quarterRows[1].actual, { compact: true })} sub={varText(varPct(bp.quarterRows[1].actual, bp.quarterRows[1].plan)) + ' vs. plan'} />
          <Kpi label="LTM adj. EBITDA" value={usd(bp.ltm?.ebitda ?? null, { compact: true })} />
          <Kpi label="LTM DSCR" value={mult(t?.dscr ?? null)} sub={t ? 'min ' + mult(t.dscrMin) : ''} tone={testTone(t)} />
          <Kpi label="Cash" value={usd(bp.cash, { compact: true })} />
          <Kpi label="Equity mark" value={usd(mk?.equity ?? null, { compact: true })} sub={mk?.moic != null ? mult(mk.moic) + ' invested' : ''} />
        </div>

        <div className="two bpack__two">
          <section>
            <h3>Quarter vs. plan</h3>
            <MetricTable rows={bp.quarterRows} title={bp.label} testid="board-quarter-table" />
          </section>
          <section>
            <h3>Year to date vs. plan</h3>
            <MetricTable rows={bp.ytdRows} title={'YTD ' + Math.floor(quarter / 12)} testid="board-ytd-table" />
          </section>
        </div>

        <section className="bpack__section">
          <h3>Covenant compliance</h3>
          {t ? <CovenantTable tests={[t]} leverageOn={o.leverageOn} testid="board-covenants" /> : <p className="muted">No test this quarter.</p>}
          <p className="small">{warningText(r)}</p>
        </section>

        <section className="bpack__section bpack__flow">
          <h3>Management commentary</h3>
          <ol className="bpack__prompts" data-testid="board-prompts">
            {bp.prompts.map((p) => (
              <li key={p}>
                <p>{p}</p>
                <textarea aria-label={'Answer: ' + p} rows={2} value={notes[bp.label + p] ?? ''} placeholder="Your answer (printed with the pack)" onChange={(e) => setNotes((n) => ({ ...n, [bp.label + p]: e.target.value }))} />
                {notes[bp.label + p] ? <p className="print-only bpack__answer">{notes[bp.label + p]}</p> : null}
              </li>
            ))}
          </ol>
        </section>

        {mk && (
          <section className="bpack__section bpack__break">
            <h3>Value creation: entry to current mark</h3>
            <p className="small muted">
              Mark = {mult(mk.multiple, 1)} × LTM EBITDA {usd(mk.ltmEbitda, { compact: true })} − net debt {usd(mk.netDebt, { compact: true })} = {usd(mk.equity, { compact: true })} equity, after {mk.yearsHeld.toFixed(1)} years.
            </p>
            <BridgeChart items={mk.bridge} label="Equity value bridge from entry to current mark" highlight={['multiple']} />
          </section>
        )}

        {bp.cap.length > 0 && (
          <section className="bpack__section">
            <h3>Cap table at the current mark</h3>
            <table className="tbl tbl--compact" data-testid="board-cap">
              <thead>
                <tr>
                  <th scope="col">Holder</th>
                  <th scope="col">Instrument</th>
                  <th scope="col" className="num">Invested</th>
                  <th scope="col" className="num">Ownership</th>
                  <th scope="col" className="num">Value at mark / balance</th>
                </tr>
              </thead>
              <tbody>
                {bp.cap.map((c) => (
                  <tr key={c.holder + c.instrument}>
                    <th scope="row">{c.holder}</th>
                    <td>
                      {c.instrument}
                      {c.note && <span className="muted small"> · {c.note}</span>}
                    </td>
                    <td className="num">{usd(c.invested)}</td>
                    <td className="num">{pct(c.ownership)}</td>
                    <td className="num">{usd(c.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </article>

      {email && (
        <section className="card no-print" aria-labelledby="inv-update">
          <div className="card__head">
            <h3 id="inv-update">Investor update (copy, not sent)</h3>
            <button type="button" className="btn btn--light" onClick={() => copy('Subject: ' + email.subject + '\n\n' + email.body, 'Investor update')} data-testid="copy-update">
              Copy email
            </button>
          </div>
          <label className="field">
            <span>Subject</span>
            <input readOnly value={email.subject} data-testid="update-subject" onFocus={(e) => e.target.select()} />
          </label>
          <label className="field">
            <span>Body</span>
            <textarea readOnly rows={18} value={email.body} data-testid="update-body" className="mono" />
          </label>
          <p className="small muted">Fill in the [add] lines before you send it from your own email. SearchCase has no email access.</p>
        </section>
      )}
    </div>
  );
}

