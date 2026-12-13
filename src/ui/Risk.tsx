import { useEffect, useRef, useState } from 'react';
import { Loading } from './states';
import { DEFAULT_MC, simulate, type McSettings, type McSummary } from '../model/montecarlo';
import type { DealInputs, ModelResult } from '../model/types';
import { niceMax, useWidth } from './charts';
import { NumberField } from './fields';
import { irrText, mult, pct, usd } from './format';

const SETTINGS_KEY = 'searchcase:mc';

function loadSettings(): McSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
    if (raw && typeof raw === 'object') return { ...DEFAULT_MC, ...raw };
  } catch {
    /* ignore */
  }
  return DEFAULT_MC;
}

type Status = { state: 'idle' | 'running' | 'done' | 'error'; done: number; total: number; ms?: number; message?: string };

/** Runs the simulation in a web worker so the page stays responsive; falls back to the main thread. */
export function useMonteCarlo(inputs: DealInputs, settings: McSettings, delay = 350) {
  const [summary, setSummary] = useState<McSummary | null>(null);
  const [status, setStatus] = useState<Status>({ state: 'idle', done: 0, total: 0 });
  const worker = useRef<Worker | null>(null);
  const reqId = useRef(0);

  useEffect(() => () => worker.current?.terminate(), []);

  useEffect(() => {
    const id = ++reqId.current;
    const t = window.setTimeout(() => {
      const t0 = performance.now();
      setStatus({ state: 'running', done: 0, total: settings.runs });
      const finish = (s: McSummary) => {
        if (id !== reqId.current) return;
        setSummary(s);
        setStatus({ state: 'done', done: s.runs, total: s.runs, ms: performance.now() - t0 });
      };
      const fallback = () => {
        try {
          finish(simulate(inputs, settings));
        } catch (e) {
          setStatus({ state: 'error', done: 0, total: 0, message: (e as Error).message });
        }
      };
      if (typeof Worker === 'undefined') return fallback();
      try {
        if (!worker.current) worker.current = new Worker(new URL('../model/mc.worker.ts', import.meta.url), { type: 'module' });
      } catch {
        return fallback();
      }
      const w = worker.current;
      w.onmessage = (e: MessageEvent<{ id: number; type: string; done?: number; total?: number; summary?: McSummary; message?: string }>) => {
        const d = e.data;
        if (d.id !== reqId.current) return;
        if (d.type === 'progress') setStatus({ state: 'running', done: d.done ?? 0, total: d.total ?? 0 });
        else if (d.type === 'done' && d.summary) finish(d.summary);
        else if (d.type === 'error') setStatus({ state: 'error', done: 0, total: 0, message: d.message });
      };
      w.onerror = () => {
        worker.current?.terminate();
        worker.current = null;
        fallback();
      };
      w.postMessage({ id, inputs, settings });
    }, delay);
    return () => window.clearTimeout(t);
  }, [inputs, settings, delay]);

  return { summary, status };
}

const oneIn = (p: number) => (p <= 0 ? 'In no runs' : p >= 0.995 ? 'Almost every run' : 'About 1 in ' + Math.max(1, Math.round(1 / p)) + ' runs');

export function Risk({ m }: { m: ModelResult }) {
  const [settings, setSettings] = useState<McSettings>(loadSettings);
  const { summary: s, status } = useMonteCarlo(m.inputs, settings);
  const set = <K extends keyof McSettings>(k: K) => (v: McSettings[K]) => {
    const next = { ...settings, [k]: v };
    setSettings(next);
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };
  const sf = m.inputs.mode === 'search_fund';
  const who = sf ? 'Investor' : 'Buyer';
  const running = status.state === 'running';
  return (
    <div className="stack">
      <p className="explain">
        A Monte Carlo simulation reruns the full model {settings.runs.toLocaleString()} times. Each run draws its own revenue growth, margin trend, exit multiple and interest
        rate around your assumptions{m.inputs.scenario !== 'base' ? ' (centered on the ' + m.inputs.scenario + 'side scenario)' : ''}. The question it answers is not "what is
        the IRR" but "how often does this deal break?"
      </p>
      <div className="mc-status" role="status" aria-live="polite">
        {running ? 'Simulating… ' + status.done.toLocaleString() + ' / ' + status.total.toLocaleString() : status.state === 'done' && s ? s.runs.toLocaleString() + ' runs · seed ' + s.seed + ' · ' + Math.round(status.ms ?? 0) + ' ms' : status.state === 'error' ? 'Simulation failed: ' + status.message : ''}
      </div>
      {!s ? (
        <Loading label="Running the first simulation…" />
      ) : (
        <div className={'stack' + (running ? ' is-stale' : '')}>
          <div className="mc-tiles">
            <Tile label={'DSCR below ' + s.threshold.toFixed(2) + 'x in any year'} p={s.pBreach} bad={0.2} warn={0.08} sub={oneIn(s.pBreach)} />
            <Tile label="Loses money (MOIC < 1.0x)" p={s.pLoss} bad={0.15} warn={0.05} sub={oneIn(s.pLoss)} />
            <Tile label="Equity wiped out" p={s.pWipeout} bad={0.1} warn={0.03} sub={oneIn(s.pWipeout)} />
            <Tile label="Needs a cash call" p={s.pCashShort} bad={0.2} warn={0.08} sub="Cumulative cash goes negative" />
            <Tile label={who + ' IRR of 25% or more'} p={s.pTarget} good sub="A common search fund target" />
          </div>
          {s.defaultRate > 0 ? (
            <p className="mc-overlay">
              <b>Industry default overlay on.</b> A {pct(s.defaultRate, 1)} historical SBA charge-off rate implies about a {pct(s.defaultProb, 1)} chance of default over the {s.holdYears}-year hold; {pct(s.pDefault, 1)} of
              runs defaulted and count as total losses. Change it in the Industry data tab.
            </p>
          ) : (
            <p className="mc-overlay mc-overlay--off">Industry default overlay off. Turn it on in the Industry data tab to add real SBA charge-off history to the downside.</p>
          )}
          <div className="two two--even">
            <div className="card">
              <div className="card__head">
                <h3>{who} IRR distribution</h3>
                <span className="muted small">Base case {irrText(s.baseIrr)}</span>
              </div>
              <Histogram s={s} />
            </div>
            <div className="card">
              <div className="card__head">
                <h3>Outcomes</h3>
              </div>
              <table className="tbl">
                <caption className="sr-only">P10, P50 and P90 outcomes across simulated runs</caption>
                <thead>
                  <tr>
                    <th scope="col">Metric</th>
                    <th scope="col" className="num">P10 (bad)</th>
                    <th scope="col" className="num">P50</th>
                    <th scope="col" className="num">P90 (good)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">{who} IRR</th>
                    <td className="num">{s.irr.p10 <= -1 ? 'Total loss' : pct(s.irr.p10)}</td>
                    <td className="num">{s.irr.p50 <= -1 ? 'Total loss' : pct(s.irr.p50)}</td>
                    <td className="num">{pct(s.irr.p90)}</td>
                  </tr>
                  <tr>
                    <th scope="row">{who} MOIC</th>
                    <td className="num">{mult(s.moic.p10, 1)}</td>
                    <td className="num">{mult(s.moic.p50, 1)}</td>
                    <td className="num">{mult(s.moic.p90, 1)}</td>
                  </tr>
                  <tr>
                    <th scope="row">Equity value at exit</th>
                    <td className="num">{usd(s.equityValue.p10, { compact: true })}</td>
                    <td className="num">{usd(s.equityValue.p50, { compact: true })}</td>
                    <td className="num">{usd(s.equityValue.p90, { compact: true })}</td>
                  </tr>
                  {s.minDscr && (
                    <tr>
                      <th scope="row">Lowest DSCR in hold</th>
                      <td className={'num' + (s.minDscr.p10 < s.threshold ? ' bad' : '')}>{mult(s.minDscr.p10)}</td>
                      <td className={'num' + (s.minDscr.p50 < s.threshold ? ' bad' : '')}>{mult(s.minDscr.p50)}</td>
                      <td className="num">{mult(s.minDscr.p90)}</td>
                    </tr>
                  )}
                </tbody>
              </table>
              <p className="muted small">
                P10 means 10% of runs did worse than this. "Total loss" means nothing came back to {sf ? 'investors' : 'you'}.
              </p>
            </div>
          </div>
          <div className="two two--even">
            <div className="card">
              <div className="card__head">
                <h3>DSCR range by year</h3>
              </div>
              <DscrFan s={s} />
            </div>
            <div className="card">
              <div className="card__head">
                <h3>What drives the outcome</h3>
              </div>
              <Drivers s={s} />
              <p className="muted small">Rank correlation of each input with IRR across runs. Longer bars matter more. Push hardest on these in diligence.</p>
            </div>
          </div>
        </div>
      )}
      <details className="card mc-settings">
        <summary>Simulation settings</summary>
        <div className="mc-grid">
          <NumberField label="Runs" kind="int" value={settings.runs} onChange={set('runs')} min={100} max={20000} hint="100 to 20,000. 2,000 is plenty for screening." />
          <NumberField label="Seed" kind="int" value={settings.seed} onChange={set('seed')} min={0} max={4294967295} hint="The same seed and inputs always give the same answer." />
          <NumberField label="Growth volatility (1 sd)" kind="pct" value={settings.growthSd} onChange={set('growthSd')} min={0} max={0.5} hint="Spread of annual revenue growth" />
          <NumberField label="Margin trend volatility (1 sd)" kind="pct" value={settings.marginSd} onChange={set('marginSd')} min={0} max={0.1} hint="Spread of margin change per year, in points" />
          <NumberField label="Exit multiple volatility (1 sd)" kind="mult" value={settings.exitSd} onChange={set('exitSd')} min={0} max={5} hint="Turns of EBITDA; floored at 1.0x" />
          <NumberField label="Rate shock (1 sd)" kind="pct" value={settings.rateSd} onChange={set('rateSd')} min={0} max={0.1} hint="Parallel shift in the senior rate for the whole hold" />
          <NumberField label="Growth–margin correlation" kind="num" value={settings.growthMarginCorr} onChange={set('growthMarginCorr')} min={-0.9} max={0.9} hint="Usually positive: slow years squeeze margins too" />
        </div>
        <button type="button" className="link-btn" onClick={() => { setSettings(DEFAULT_MC); try { localStorage.removeItem(SETTINGS_KEY); } catch { /* ignore */ } }}>
          Reset to defaults
        </button>
        <p className="muted small">
          Each run holds its draws constant across the hold period (a whole-path view of parameter risk, not year-by-year noise), so it shows how wrong your assumptions can be
          before the deal breaks. Normal distributions; growth floored at -50%, exit multiple truncated at ±3 sd.
        </p>
      </details>
    </div>
  );
}

function Tile({ label, p, bad, warn, good, sub }: { label: string; p: number; bad?: number; warn?: number; good?: boolean; sub: string }) {
  const tone = good ? (p >= 0.5 ? 'good' : p >= 0.25 ? '' : 'warn') : bad !== undefined && p >= bad ? 'bad' : warn !== undefined && p >= warn ? 'warn' : 'good';
  return (
    <div className={'kpi' + (tone ? ' kpi--' + tone : '')}>
      <span>{label}</span>
      <b>{(p * 100).toFixed(p > 0 && p < 0.01 ? 1 : 0)}%</b>
      <em>{sub}</em>
    </div>
  );
}

function Histogram({ s }: { s: McSummary }) {
  const [ref, W] = useWidth();
  const H = 230;
  const pad = { l: 40, r: 10, t: 14, b: 40 };
  const bins = s.histogram;
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const maxC = niceMax(Math.max(1, ...bins.map((b) => b.count)) / s.runs) * s.runs;
  const bw = iw / bins.length;
  const y = (c: number) => pad.t + ih - (c / maxC) * ih;
  const xOf = (irr: number) => {
    if (irr <= -1) return pad.l + bw / 2;
    if (irr >= 1) return pad.l + bw * (bins.length - 0.5);
    return pad.l + bw * (1 + (irr + 1) * 10);
  };
  const desc = 'Histogram of simulated IRR. ' + bins.filter((b) => b.count).map((b) => b.label + ': ' + ((b.count / s.runs) * 100).toFixed(1) + '%').join('; ');
  return (
    <figure className="chart" ref={ref}>
      <svg viewBox={'0 0 ' + W + ' ' + H} role="img" aria-label={desc}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={pad.l} x2={W - pad.r} y1={y(f * maxC)} y2={y(f * maxC)} stroke="var(--c-grid)" />
            <text x={pad.l - 6} y={y(f * maxC) + 4} textAnchor="end" fontSize="11" fill="var(--c-axis)">
              {Math.round((f * maxC * 100) / s.runs)}%
            </text>
          </g>
        ))}
        {bins.map((b, k) => (
          <rect key={b.label} x={pad.l + bw * k + 1} y={y(b.count)} width={Math.max(1, bw - 2)} height={Math.max(0, y(0) - y(b.count))} rx="2" fill={k === 0 || b.to <= 0 ? 'var(--c-neg)' : b.from >= 0.25 ? 'var(--c-pos)' : 'var(--c-ebitda)'} opacity={k === 0 ? 1 : 0.85} />
        ))}
        {bins.map((b, k) =>
          k === 0 || k === bins.length - 1 || k === 6 || k === 11 || k === 16 ? (
            <text key={'l' + k} x={pad.l + bw * k + bw / 2} y={H - 22} textAnchor="middle" fontSize="10.5" fill="var(--c-axis)">
              {k === 0 ? 'Loss' : b.label}
            </text>
          ) : null,
        )}
        {s.baseIrr !== null && (
          <g>
            <line x1={xOf(s.baseIrr)} x2={xOf(s.baseIrr)} y1={pad.t} y2={pad.t + ih} stroke="var(--ink)" strokeDasharray="4 3" />
            <text x={xOf(s.baseIrr) + 4} y={pad.t + 10} fontSize="11" fontWeight="600" fill="var(--ink)" stroke="var(--surface)" strokeWidth="4" paintOrder="stroke">
              Base case
            </text>
          </g>
        )}
        <text x={pad.l + iw / 2} y={H - 4} textAnchor="middle" fontSize="11" fill="var(--c-axis)">
          IRR (share of runs)
        </text>
      </svg>
    </figure>
  );
}

function DscrFan({ s }: { s: McSummary }) {
  const [ref, W] = useWidth();
  const rows = s.byYear.filter((r) => r.dscr);
  if (!rows.length) return <p className="muted">No debt, so there is no coverage to test.</p>;
  const H = 230;
  const pad = { l: 44, r: 14, t: 14, b: 30 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const lo = Math.min(0, ...rows.map((r) => r.dscr!.p10));
  const hi = niceMax(Math.max(s.threshold * 1.5, ...rows.map((r) => r.dscr!.p90)));
  const y = (v: number) => pad.t + ih - ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * ih;
  const x = (k: number) => pad.l + (rows.length === 1 ? iw / 2 : (iw * k) / (rows.length - 1));
  const band = rows.map((r, k) => x(k) + ',' + y(r.dscr!.p90)).join(' ') + ' ' + rows.slice().reverse().map((r, k) => x(rows.length - 1 - k) + ',' + y(r.dscr!.p10)).join(' ');
  const desc = 'DSCR by year across runs. ' + rows.map((r) => 'Year ' + r.year + ': P10 ' + mult(r.dscr!.p10) + ', median ' + mult(r.dscr!.p50) + ', P90 ' + mult(r.dscr!.p90)).join('; ');
  const ticks = [lo, (lo + hi) / 2, hi].map((v) => Math.round(v * 10) / 10);
  return (
    <figure className="chart" ref={ref}>
      <svg viewBox={'0 0 ' + W + ' ' + H} role="img" aria-label={desc}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="var(--c-grid)" />
            <text x={pad.l - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--c-axis)">
              {v.toFixed(1)}x
            </text>
          </g>
        ))}
        <polygon points={band} fill="var(--c-line)" opacity="0.16" />
        <polyline points={rows.map((r, k) => x(k) + ',' + y(r.dscr!.p50)).join(' ')} fill="none" stroke="var(--c-line)" strokeWidth="2.5" />
        <polyline points={rows.map((r, k) => x(k) + ',' + y(r.dscr!.p10)).join(' ')} fill="none" stroke="var(--c-line)" strokeWidth="1" strokeDasharray="3 3" />
        <line x1={pad.l} x2={W - pad.r} y1={y(s.threshold)} y2={y(s.threshold)} stroke="var(--c-danger)" strokeDasharray="5 4" />
        <text x={W - pad.r - 4} y={y(s.threshold) - 6} textAnchor="end" fontSize="11" fontWeight="600" fill="var(--c-danger)" stroke="var(--surface)" strokeWidth="4" paintOrder="stroke">
          {s.threshold.toFixed(2)}x minimum
        </text>
        {rows.map((r, k) => (
          <text key={r.year} x={x(k)} y={H - 10} textAnchor="middle" fontSize="11" fill="var(--c-axis)">
            Y{r.year}
          </text>
        ))}
      </svg>
      <figcaption className="legend">
        <span><i className="line" style={{ background: 'var(--c-line)' }} /> Median</span>
        <span><i style={{ background: 'var(--c-line)', opacity: 0.3 }} /> P10–P90 range</span>
      </figcaption>
    </figure>
  );
}

function Drivers({ s }: { s: McSummary }) {
  return (
    <ul className="drivers">
      {s.drivers.map((d) => (
        <li key={d.key}>
          <span className="drivers__label">{d.label}</span>
          <span className="drivers__bar" aria-hidden="true">
            <i style={{ width: Math.abs(d.corr) * 100 + '%', background: d.corr >= 0 ? 'var(--c-pos)' : 'var(--c-neg)' }} />
          </span>
          <span className="drivers__val">{(d.corr >= 0 ? '+' : '') + d.corr.toFixed(2)}</span>
        </li>
      ))}
    </ul>
  );
}
