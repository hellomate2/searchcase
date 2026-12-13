import { useEffect, useMemo, useState } from 'react';
import { track } from '../analytics';
import { EmptyState } from './states';
import { bestIndex, compareDeals, METRICS, verdict, type CompareInput, type Fmt } from '../model/compare';
import { CASES } from '../model/cases';
import { SAMPLES } from '../model/samples';
import { decodeDeal } from '../model/share';
import { loadJSON, saveJSON, type SavedDeal } from '../model/storage';
import type { DealInputs } from '../model/types';
import { irrText, mult, pct, usd } from './format';
import { Term } from './learn';

const KEY = 'searchcase:compare';
/** The three case studies in their final form (after diligence or restructuring) plus the HVAC example. */
export const CASES_PLUS_HVAC = ['case:pest.listed', 'case:grill.qoe', 'case:collision.restructured', 'example:hvac'];
const MAX = 4;

function fmt(v: number | null, f: Fmt, none = '–') {
  if (v === null || !Number.isFinite(v)) return none;
  if (f === 'usd') return usd(v, { compact: true });
  if (f === 'pct') return pct(v, 0);
  if (f === 'pct1') return pct(v, 1);
  if (f === 'year') return 'Year ' + Math.round(v);
  if (f === 'mult') return mult(v);
  if (f === 'irr') return v <= -1 ? 'Total loss' : irrText(v);
  return String(Math.round(v));
}

type Option = { key: string; label: string; group: string; inputs: DealInputs };

/** Runs the full model and a 1,000-run simulation for each selected option (pure, so the component can memoize it cleanly). */
function rankSelected(sel: string[], options: Option[]) {
  const keys = sel.filter((k) => options.some((o) => o.key === k));
  if (keys.length < 2) return [];
  const input: CompareInput[] = keys.map((k) => {
    const o = options.find((x) => x.key === k)!;
    return { id: k, name: o.label, inputs: o.inputs };
  });
  return compareDeals(input, 1000);
}

function buildOptions(current: DealInputs, saved: SavedDeal[]): Option[] {
  const o: Option[] = [{ key: 'current', label: (current.name || 'Untitled deal') + ' (open now)', group: 'Current', inputs: current }];
  for (const d of saved) {
    const inputs = decodeDeal(d.code);
    if (inputs) o.push({ key: 'saved:' + d.id, label: d.name, group: 'Saved deals', inputs });
  }
  for (const c of CASES) for (const v of c.variants) o.push({ key: 'case:' + c.id + '.' + v.id, label: v.inputs.name, group: 'Case studies', inputs: v.inputs });
  for (const s of SAMPLES) o.push({ key: 'example:' + s.id, label: 'Example: ' + s.title, group: 'Illustrative examples', inputs: s.inputs });
  return o;
}

export function Compare({ current, saved, onOpen, onBack }: { current: DealInputs; saved: SavedDeal[]; onOpen: (i: DealInputs) => void; onBack: () => void }) {
  const options = useMemo(() => buildOptions(current, saved), [current, saved]);
  const [sel, setSel] = useState<string[]>(() => {
    const raw = loadJSON<unknown>(KEY, null);
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string').slice(0, MAX) : [];
  });
  const valid = sel.filter((k) => options.some((o) => o.key === k));
  const update = (next: string[]) => {
    setSel(next);
    saveJSON(KEY, next);
  };
  const toggle = (k: string) => update(valid.includes(k) ? valid.filter((x) => x !== k) : valid.length >= MAX ? valid : [...valid, k]);

  const rows = useMemo(() => rankSelected(sel, buildOptions(current, saved)), [sel, current, saved]);
  const v = useMemo(() => verdict(rows), [rows]);
  const comparing = rows.length >= 2;
  useEffect(() => {
    if (comparing) track('compare-used');
  }, [comparing]);

  return (
    <div className="page">
      <div className="page__head">
        <div>
          <h1>Compare deals</h1>
          <p className="muted">
            Pick 2 to 4 deals. Each one runs the full model and a 1,000-run risk simulation, then they are ranked on a risk-adjusted score.
            <Term k="montecarlo" inline />
          </p>
        </div>
        <button type="button" className="btn btn--light" onClick={onBack}>
          ← Back to model
        </button>
      </div>

      <fieldset className="card cmp-pick">
        <legend>
          Deals to compare <span className="muted">({valid.length}/{MAX})</span>
        </legend>
        {['Current', 'Saved deals', 'Case studies', 'Illustrative examples'].map((g) => {
          const list = options.filter((o) => o.group === g);
          return (
            <div key={g} className="cmp-pick__group">
              <div className="cmp-pick__label">{g}</div>
              {list.length === 0 ? (
                <p className="muted small">No saved deals yet. Use "Save deal" on the model page to build a library.</p>
              ) : (
                list.map((o) => (
                  <label key={o.key} className={'chk' + (!valid.includes(o.key) && valid.length >= MAX ? ' is-disabled' : '')}>
                    <input type="checkbox" checked={valid.includes(o.key)} disabled={!valid.includes(o.key) && valid.length >= MAX} onChange={() => toggle(o.key)} />
                    {o.label}
                  </label>
                ))
              )}
            </div>
          );
        })}
        <div className="cmp-pick__quick">
          <button type="button" className="link-btn" onClick={() => update(SAMPLES.map((s) => 'example:' + s.id).slice(0, MAX))}>
            Compare the four examples
          </button>
          <button type="button" className="link-btn" onClick={() => update(CASES_PLUS_HVAC)}>
            Compare the three case studies with the HVAC example
          </button>
          {valid.length > 0 && (
            <button type="button" className="link-btn" onClick={() => update([])}>
              Clear
            </button>
          )}
        </div>
      </fieldset>

      {rows.length === 0 ? (
        <EmptyState icon="table" title="Choose at least two deals">
          Save a few deals from the model page, or start with the illustrative examples.
        </EmptyState>
      ) : (
        <>
          <section className="card cmp-verdict" aria-labelledby="cmp-verdict-h" data-testid="cmp-verdict">
            <h2 id="cmp-verdict-h">Verdict</h2>
            {v.lines.map((l) => (
              <p key={l}>{l}</p>
            ))}
            <p className="muted small">Built only from the numbers below: the highest risk-adjusted score among the deals that pass every SBA test. It is a screen, not advice.</p>
          </section>
          <div className="card cmp-table-wrap">
            <table className="tbl cmp-table">
              <caption className="sr-only">Deals ranked by risk-adjusted score</caption>
              <thead>
                <tr>
                  <th scope="col">Metric</th>
                  {rows.map((r) => (
                    <th key={r.id} scope="col" className="num">
                      <span className={'rank rank--' + r.rank}>#{r.rank}</span>
                      <span className="cmp-name">{r.name}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="strong">
                  <th scope="row">Risk-adjusted score (0–100)</th>
                  {rows.map((r) => (
                    <td key={r.id} className="num">
                      <span className="score">
                        <i style={{ width: r.score + '%' }} />
                        <b>{r.score}</b>
                      </span>
                    </td>
                  ))}
                </tr>
                {METRICS.map((mt) => {
                  const best = bestIndex(rows, mt);
                  return (
                    <tr key={mt.key}>
                      <th scope="row">
                        {mt.label}
                        {mt.scored && <span className="muted small"> · scored</span>}
                      </th>
                      {rows.map((r, k) => (
                        <td key={r.id} className={'num' + (k === best ? ' is-best' : '')}>
                          {fmt(mt.get(r), mt.fmt, mt.none)}
                          {k === best && <span className="sr-only"> (best)</span>}
                        </td>
                      ))}
                    </tr>
                  );
                })}
                <tr data-testid="cmp-sba">
                  <th scope="row">SBA constraints (injection, $5M cap, 1.25x DSCR every year, no earnout)</th>
                  {rows.map((r) => (
                    <td key={r.id} className="num">
                      {!r.sba.applicable ? (
                        <span className="muted">n/a (conventional)</span>
                      ) : r.sba.pass ? (
                        <span className="pill pill--good">Pass</span>
                      ) : (
                        <>
                          <span className="pill pill--bad">Fail</span>
                          <span className="cmp-why small">{r.sba.failures[0]}</span>
                        </>
                      )}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">Structure</th>
                  {rows.map((r) => (
                    <td key={r.id} className="num small">
                      {r.inputs.mode === 'search_fund' ? 'Search fund' : 'Self-funded'} · {r.inputs.seniorType === 'sba' ? 'SBA 7(a)' : 'Conventional'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row" />
                  {rows.map((r) => (
                    <td key={r.id} className="num">
                      <button type="button" className="btn btn--light btn--sm" onClick={() => onOpen(r.inputs)}>
                        Open model
                      </button>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          <p className="muted small">
            Score: for each scored metric (year-1 DSCR, base IRR, chance of loss, chance of a DSCR breach, high-risk flags), a deal earns 100 for best and 0 for worst, with ties shared. The
            score is the average. It ranks these deals against each other only. Green marks the best value in a row. Simulations use the same seed, so results are repeatable.
          </p>
          <div className="cmp-flags" style={{ gridTemplateColumns: 'repeat(' + rows.length + ', minmax(0, 1fr))' }}>
            {rows.map((r) => (
              <div key={r.id} className="card">
                <div className="card__head">
                  <h3>
                    #{r.rank} {r.name}
                  </h3>
                  <span className="muted small">
                    {r.high} high · {r.medium} watch
                  </span>
                </div>
                <ul className="mini-flags">
                  {r.flags
                    .filter((f) => f.severity === 'high' || f.severity === 'medium')
                    .slice(0, 5)
                    .map((f) => (
                      <li key={f.id + f.title}>
                        <span className={'sev sev--' + f.severity}>{f.severity === 'high' ? 'High' : 'Watch'}</span> {f.title}
                      </li>
                    ))}
                </ul>
                {r.high + r.medium === 0 && <p className="muted small">No high-risk or watch items.</p>}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
