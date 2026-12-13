import { useEffect, useMemo, useState } from 'react';
import type { OptimizerPick } from '../model/investorOnePager';
import { encodeDeal } from '../model/share';
import { runModel } from '../model/model';
import { applyStructure, DEFAULT_SETTINGS, optimize, type Candidate, type OptimizerResult, type OptimizerSettings } from '../model/optimizer';
import { SBA } from '../model/sba';
import type { DealInputs } from '../model/types';
import { useWidth } from './charts';
import { NumberField, Segmented, Toggle } from './fields';
import { irrText, mult, pct, usd } from './format';

type SetInputs = (f: (p: DealInputs) => DealInputs) => void;

const label = (c: Candidate) =>
  pct(c.structure.equityPct, 0) + ' cash · ' + (c.structure.sellerNotePct > 0 ? pct(c.structure.sellerNotePct, 1) + ' seller note, ' + (c.structure.standbyYears >= SBA.changeOfOwnershipMaxAmortYears ? 'full standby' : c.structure.standbyYears === 0 ? 'no standby' : c.structure.standbyYears + '-yr standby') : 'no seller note');

/** Equity in (x) against IRR (y). Every feasible structure is a dot, the efficient frontier is the line, the best pick and the current deal are marked. */
export function FrontierChart({ r }: { r: OptimizerResult }) {
  const [ref, w] = useWidth(720);
  const H = 300;
  const pad = { l: 58, r: 18, t: 16, b: 44 };
  const pts = r.ranked.filter((c) => c.irr !== null);
  if (pts.length === 0) return null;
  const all = r.current && r.current.irr !== null ? [...pts, r.current] : pts;
  const xs = all.map((c) => c.cashIn);
  const ys = all.map((c) => c.irr as number);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const xr = x1 - x0 || 1;
  const yr = y1 - y0 || 0.01;
  const X = (v: number) => pad.l + ((v - x0) / xr) * (w - pad.l - pad.r);
  const Y = (v: number) => H - pad.b - ((v - y0) / yr) * (H - pad.t - pad.b);
  const xt = Array.from({ length: 5 }, (_, k) => x0 + (xr * k) / 4);
  const yt = Array.from({ length: 5 }, (_, k) => y0 + (yr * k) / 4);
  const fr = r.frontier.filter((c) => c.irr !== null);
  const desc = 'Equity in against IRR. ' + pts.length + ' structures pass every constraint. The frontier runs from ' + usd(fr[0].cashIn) + ' cash in at ' + irrText(fr[0].irr) + ' to ' + usd(fr[fr.length - 1].cashIn) + ' at ' + irrText(fr[fr.length - 1].irr) + '.';
  return (
    <figure className="chart" ref={ref} data-testid="frontier">
      <svg viewBox={'0 0 ' + w + ' ' + H} role="img" aria-label={desc}>
        {yt.map((v) => (
          <g key={'y' + v}>
            <line x1={pad.l} x2={w - pad.r} y1={Y(v)} y2={Y(v)} stroke="var(--c-grid)" />
            <text x={pad.l - 8} y={Y(v) + 4} textAnchor="end" fontSize="11" fill="var(--c-axis)">
              {(v * 100).toFixed(0) + '%'}
            </text>
          </g>
        ))}
        {xt.map((v) => (
          <text key={'x' + v} x={X(v)} y={H - pad.b + 18} textAnchor="middle" fontSize="11" fill="var(--c-axis)">
            {usd(v, { compact: true })}
          </text>
        ))}
        <text x={(pad.l + w - pad.r) / 2} y={H - 6} textAnchor="middle" fontSize="12" fill="var(--c-axis)">
          Cash in at closing
        </text>
        <text x={14} y={(pad.t + H - pad.b) / 2} textAnchor="middle" fontSize="12" fill="var(--c-axis)" transform={'rotate(-90 14 ' + (pad.t + H - pad.b) / 2 + ')'}>
          IRR
        </text>
        {pts.map((c, k) => (
          <circle key={k} cx={X(c.cashIn)} cy={Y(c.irr as number)} r="2.6" fill="var(--c-line)" opacity="0.22" />
        ))}
        <polyline fill="none" stroke="var(--c-ebitda)" strokeWidth="2.5" points={fr.map((c) => X(c.cashIn) + ',' + Y(c.irr as number)).join(' ')} />
        {fr.map((c, k) => (
          <circle key={'f' + k} cx={X(c.cashIn)} cy={Y(c.irr as number)} r="3.5" fill="var(--c-ebitda)">
            <title>{label(c) + ': ' + usd(c.cashIn) + ' in, IRR ' + irrText(c.irr)}</title>
          </circle>
        ))}
        {r.current && r.current.irr !== null && (
          <g>
            <rect x={X(r.current.cashIn) - 6} y={Y(r.current.irr) - 6} width="12" height="12" fill="var(--surface)" stroke={r.current.feasible ? 'var(--c-pos)' : 'var(--c-danger)'} strokeWidth="2.5" transform={'rotate(45 ' + X(r.current.cashIn) + ' ' + Y(r.current.irr) + ')'}>
              <title>{'Your current structure: ' + usd(r.current.cashIn) + ' in, IRR ' + irrText(r.current.irr) + (r.current.feasible ? '' : ' (fails a constraint)')}</title>
            </rect>
          </g>
        )}
        {r.best && r.best.irr !== null && <circle cx={X(r.best.cashIn)} cy={Y(r.best.irr)} r="7" fill="none" stroke="var(--c-seller)" strokeWidth="3" />}
      </svg>
      <figcaption className="legend">
        <span><i style={{ background: 'var(--c-line)', opacity: 0.4 }} /> Structure that passes every constraint</span>
        <span><i style={{ background: 'var(--c-ebitda)' }} /> Efficient frontier (best IRR at each level of cash)</span>
        <span><i style={{ background: 'var(--c-seller)' }} /> Top pick</span>
        <span><i style={{ background: 'var(--surface)', border: '2px solid var(--c-pos)' }} /> Your current structure</span>
      </figcaption>
    </figure>
  );
}

const STANDBY = [
  { years: 0, label: 'No standby (payments start at once)' },
  { years: 2, label: '2-year standby' },
  { years: 10, label: 'Full standby for the 10-year loan term' },
];

export function OptimizerView({ inputs, setInputs, say, onBack, onResult }: { inputs: DealInputs; setInputs: SetInputs; say: (s: string) => void; onBack: () => void; onResult?: (p: OptimizerPick) => void }) {
  const [settings, setSettings] = useState<OptimizerSettings>(DEFAULT_SETTINGS);
  const r = useMemo(() => optimize(inputs, settings), [inputs, settings]);
  // Hand the pick to the investor one-pager, tagged with the deal it was computed for.
  useEffect(() => {
    if (r.applicable) onResult?.({ code: encodeDeal(inputs), objective: settings.objective, best: r.best });
  }, [r, inputs, settings.objective, onResult]);
  const [all, setAll] = useState(false);
  const toggleStandby = (years: number, on: boolean) => {
    const set = new Set(settings.allowedStandbyYears);
    if (on) set.add(years);
    else set.delete(years);
    setSettings({ ...settings, allowedStandbyYears: [...set].sort((a, b) => a - b) });
  };
  const apply = (c: Candidate) => {
    setInputs((p) => applyStructure(p, c.structure));
    say('Applied: ' + label(c) + '. Cash in ' + usd(c.cashIn) + ', IRR ' + irrText(c.irr) + ', lowest DSCR ' + mult(c.worstDscr) + '.');
  };
  const { best: bestPick, current: currentPick } = r;
  const downside = useMemo(() => {
    const dn = (c: Candidate | null) => (c ? runModel(applyStructure({ ...inputs, scenario: 'down' }, c.structure)).minDscr : null);
    return { best: dn(bestPick), cur: dn(currentPick) };
  }, [inputs, bestPick, currentPick]);
  const rows = all ? r.ranked.slice(0, 60) : r.ranked.slice(0, 8);
  const cur = r.current;
  const sameAsCurrent = (c: Candidate) =>
    cur !== null && Math.abs(c.structure.equityPct - cur.structure.equityPct) < 1e-9 && Math.abs(c.structure.sellerNotePct - cur.structure.sellerNotePct) < 1e-9 && (c.structure.sellerNotePct === 0 || c.structure.standbyYears === cur.structure.standbyYears);

  return (
    <div className="page page--structure page--optimizer">
      <div className="page__head">
        <div>
          <h1>Structure optimizer</h1>
          <p className="muted">Searches the financing mix (cash in, seller note size and standby) for structures a lender can approve, ranks them, and applies one with a click. The price, earnings and terms stay as you set them.</p>
        </div>
        <div className="page__actions">
          <button type="button" className="btn btn--light" onClick={onBack}>
            ← Model
          </button>
        </div>
      </div>

      {!r.applicable ? (
        <div className="card state" role="note" data-testid="opt-na">
          <p>{r.notApplicable}</p>
          <button type="button" className="btn btn--primary" onClick={() => setInputs((p) => ({ ...p, seniorType: 'sba' }))}>
            Use an SBA 7(a) loan
          </button>
        </div>
      ) : (
        <>
          <section className="card" aria-labelledby="opt-rules">
            <h2 id="opt-rules" className="card__title">
              Hard constraints
            </h2>
            <ul className="opt-rules">
              <li>
                <b>Equity injection.</b> At least 10% of total project cost, and it cannot be waived (SOP 50 10 8.1, Appendix 15). A seller note counts toward it only on <b>full standby</b>, meaning no payments for the whole 10-year loan term, and standby seller debt can supply at most <b>half</b> of the required injection, so at least half must be your own cash.
              </li>
              <li>
                <b>Loan cap.</b> The 7(a) loan cannot exceed {usd(SBA.maxLoan)} (SOP 50 10 8.1, Standard 7(a)).
              </li>
              <li>
                <b>DSCR.</b> At least {SBA.minDscrInitialAcquisition.toFixed(2)}x on the lender's basis, (EBITDA - seller consulting) / debt service, on the historical test and in every projected year (Appendix 15). A seller note that is not on full standby adds its payments to debt service.
              </li>
              <li>
                <b>No earnout.</b> SBA 7(a) does not allow seller earnouts (Appendix 15, A.8), so every structure is tested without one.
                {r.earnoutRemoved > 0 ? ' This deal has a ' + usd(r.earnoutRemoved) + ' earnout; applying a structure removes it.' : ''}
              </li>
              <li>
                <b>Your seller-note limits</b>, below.
              </li>
            </ul>
          </section>

          <section className="card opt-settings" aria-labelledby="opt-settings">
            <h2 id="opt-settings" className="card__title">
              What you want
            </h2>
            <div className="opt-settings__grid">
              <Segmented<'irr' | 'cash'>
                label="Rank by"
                value={settings.objective}
                onChange={(v) => setSettings({ ...settings, objective: v })}
                options={[
                  { value: 'irr', label: 'Highest ' + (inputs.mode === 'search_fund' ? 'investor' : 'buyer') + ' IRR' },
                  { value: 'cash', label: 'Least cash in' },
                ]}
              />
              <NumberField label="Largest seller note you will accept (% of price)" kind="pct" value={settings.maxSellerNotePct} min={0} max={0.5} onChange={(v) => setSettings({ ...settings, maxSellerNotePct: Math.max(0, Math.min(0.5, v)) })} />
              <fieldset className="opt-standby">
                <legend>Standby terms the seller will accept</legend>
                {STANDBY.map((s) => (
                  <Toggle key={s.years} label={s.label} checked={settings.allowedStandbyYears.includes(s.years)} onChange={(on) => toggleStandby(s.years, on)} />
                ))}
              </fieldset>
            </div>
            <p className="muted small">
              The note rate ({pct(inputs.sellerNoteRate, 1)}) and term ({inputs.sellerNoteTermYears} years) come from the model. {r.candidates.length.toLocaleString('en-US')} structures tested: cash from 5% to 40% of project cost, seller note from 0 up to your limit.
            </p>
          </section>

          {r.best ? (
            <section className="card opt-best" aria-labelledby="opt-best" data-testid="opt-best">
              <div className="card__head">
                <h2 id="opt-best" className="card__title">
                  Top pick: {label(r.best)}
                </h2>
                <button type="button" className="btn btn--primary" data-testid="opt-apply-best" onClick={() => apply(r.best!)}>
                  Apply to model
                </button>
              </div>
              <div className="opt-compare">
                <div className="scroll-x">
                <table className="tbl">
                  <caption className="sr-only">Top pick compared with the current structure</caption>
                  <thead>
                    <tr>
                      <th scope="col" />
                      <th scope="col" className="num">Top pick</th>
                      <th scope="col" className="num">Your current structure</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(
                      [
                        ['Cash in at closing', usd(r.best.cashIn), cur ? usd(cur.cashIn) : ''],
                        ['SBA 7(a) loan', usd(r.best.loan), cur ? usd(cur.loan) : ''],
                        ['Seller note', usd(r.best.sellerNote), cur ? usd(cur.sellerNote) : ''],
                        ['Equity injection (cash + standby credit vs. required)', usd(r.best.injectionCash) + ' + ' + usd(r.best.injectionCredit) + ' vs. ' + usd(r.best.injectionRequired), cur ? usd(cur.injectionCash) + ' + ' + usd(cur.injectionCredit) + ' vs. ' + usd(cur.injectionRequired) : ''],
                        ['Lowest DSCR (historical and every year)', mult(r.best.worstDscr), cur ? mult(cur.worstDscr) : ''],
                        ['Lowest projected DSCR in the downside scenario', mult(downside.best), mult(downside.cur)],
                        [inputs.mode === 'search_fund' ? 'Investor IRR' : 'Buyer IRR', irrText(r.best.irr), cur ? irrText(cur.irr) : ''],
                        ['Meets every constraint', 'Yes', cur ? (cur.feasible ? 'Yes' : 'No') : ''],
                      ] as const
                    ).map(([k, a, b]) => (
                      <tr key={k}>
                        <th scope="row" className="left">{k}</th>
                        <td className="num">{a}</td>
                        <td className="num">{b}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
                {cur && !cur.feasible && (
                  <div className="opt-why" data-testid="opt-current-fails">
                    <b>Why your current structure fails:</b>
                    <ul>
                      {cur.failures.map((f) => (
                        <li key={f.code}>{f.message}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
              {r.ranked.length > 1 && r.ranked[0].cashIn === r.frontier[0]?.cashIn && settings.objective === 'irr' && (
                <p className="muted small">With these rules the highest-IRR structure is also close to the least cash in, because using less of your own money raises IRR. A high IRR from thin equity also means a thin cushion: compare the downside-scenario DSCR above, and the ranking below shows the trade-offs.</p>
              )}
            </section>
          ) : (
            <section className="card opt-infeasible" role="alert" aria-labelledby="opt-inf" data-testid="opt-infeasible">
              <h2 id="opt-inf" className="card__title">
                No structure passes every constraint
              </h2>
              <ul>
                {r.infeasible?.lines.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
              {r.infeasible?.priceThatPasses != null && r.infeasible.priceStructure && (
                <button type="button" className="btn" onClick={() => setInputs((p) => ({ ...applyStructure(p, r.infeasible!.priceStructure!), purchasePrice: r.infeasible!.priceThatPasses as number }))}>
                  Set the price to {usd(r.infeasible.priceThatPasses)} and apply the best structure at it
                </button>
              )}
              {r.infeasible?.nearest && (
                <p className="muted small">
                  Closest structure: {label(r.infeasible.nearest)}. {r.infeasible.nearest.failures.map((f) => f.message).join(' ')}
                </p>
              )}
            </section>
          )}

          {r.ranked.length > 0 && (
            <section className="card" aria-labelledby="opt-frontier">
              <h2 id="opt-frontier" className="card__title">
                Cash in against IRR
              </h2>
              <p className="muted small">Each dot is a structure that passes every constraint. The line is the best IRR available at each level of cash in; every extra dollar of your own money lowers the return, in exchange for more DSCR cushion.</p>
              <FrontierChart r={r} />
            </section>
          )}

          {r.ranked.length > 0 && (
            <section className="card" aria-labelledby="opt-ranked">
              <h2 id="opt-ranked" className="card__title">
                {r.ranked.length.toLocaleString('en-US')} structures pass; best {all ? 60 : 8} by {settings.objective === 'irr' ? 'IRR' : 'least cash in'}
              </h2>
              <div className="scroll-x">
                <table className="tbl" data-testid="opt-table">
                  <caption className="sr-only">Structures that pass every constraint, best first</caption>
                  <thead>
                    <tr>
                      <th scope="col">Structure</th>
                      <th scope="col" className="num">Cash in</th>
                      <th scope="col" className="num">7(a) loan</th>
                      <th scope="col" className="num">Seller note</th>
                      <th scope="col" className="num">Lowest DSCR</th>
                      <th scope="col" className="num">IRR</th>
                      <th scope="col"><span className="sr-only">Apply</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((c, k) => (
                      <tr key={k}>
                        <td>{label(c)}</td>
                        <td className="num">{usd(c.cashIn)}</td>
                        <td className="num">{usd(c.loan)}</td>
                        <td className="num">{usd(c.sellerNote)}</td>
                        <td className="num">{mult(c.worstDscr)}</td>
                        <td className="num">{irrText(c.irr)}</td>
                        <td>
                          {sameAsCurrent(c) ? (
                            <span className="pill">Current</span>
                          ) : (
                            <button type="button" className="btn btn--sm" onClick={() => apply(c)} aria-label={'Apply ' + label(c)}>
                              Apply
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {r.ranked.length > 8 && (
                <button type="button" className="btn btn--sm" onClick={() => setAll(!all)}>
                  {all ? 'Show fewer' : 'Show more'}
                </button>
              )}
            </section>
          )}

          <section className="card" aria-labelledby="opt-fail">
            <h2 id="opt-fail" className="card__title">
              Why structures fail
            </h2>
            {r.failureCounts.length === 0 ? (
              <p className="muted">Every structure tested passes.</p>
            ) : (
              <table className="tbl" data-testid="opt-fail-table">
                <caption className="sr-only">How many tested structures fail each constraint, with an example</caption>
                <thead>
                  <tr>
                    <th scope="col">Constraint</th>
                    <th scope="col" className="num">Structures failing</th>
                    <th scope="col">Example</th>
                  </tr>
                </thead>
                <tbody>
                  {r.failureCounts.map((f) => (
                    <tr key={f.code}>
                      <th scope="row" className="left">
                        {{ injection: 'Equity injection', 'cash-share': 'Half of the injection in cash', cap: 'Loan cap', dscr: 'DSCR 1.25x', 'note-size': 'Seller-note size', standby: 'Standby length' }[f.code]}
                      </th>
                      <td className="num">{f.count.toLocaleString('en-US')} of {r.candidates.length.toLocaleString('en-US')}</td>
                      <td>{f.example}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
          <p className="muted small">A screening tool: it tests the SOP rules as the model implements them and is not lending advice. Your lender may require more.</p>
        </>
      )}
    </div>
  );
}
