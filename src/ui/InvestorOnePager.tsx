import { useMemo } from 'react';
import { BLANK, emptyThesis, investorRisks, structureText, THESIS_FIELDS, type OptimizerPick, type Thesis } from '../model/investorOnePager';
import { optimize } from '../model/optimizer';
import { encodeDeal } from '../model/share';
import type { ModelResult } from '../model/types';
import { irrText, mult, pct, usd } from './format';

const today = () => new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

/** "Deal summary for investors": one printable page from the current deal. The thesis is typed by the searcher; the rest is the model. */
export function InvestorOnePager({ m, thesis, setThesis, pick, setPick, onBack, onOptimizer, say }: {
  m: ModelResult;
  thesis: Thesis;
  setThesis: (t: Thesis) => void;
  pick: OptimizerPick | null;
  setPick: (p: OptimizerPick | null) => void;
  onBack: () => void;
  onOptimizer: () => void;
  say: (s: string) => void;
}) {
  const i = m.inputs;
  const code = useMemo(() => encodeDeal(i), [i]);
  const risks = useMemo(() => investorRisks(m), [m]);
  const livePick = pick && pick.code === code ? pick : null;
  const sf = i.mode === 'search_fund';
  const r = m.returns;
  const signed = (n: number) => (n < 0 ? '(' + usd(-n) + ')' : usd(n));
  const sba = i.seniorType === 'sba';
  const years = m.years.slice(0, 7);
  const current = { equityPct: i.equityPct, sellerNotePct: i.sellerNotePct, standbyYears: i.sellerNoteStandbyYears };
  const applied = livePick?.best && JSON.stringify(livePick.best.structure) === JSON.stringify(current);

  return (
    <div className="loi-wrap">
      <div className="memo-toolbar no-print">
        <button type="button" className="btn" onClick={onBack}>
          ← Back to model
        </button>
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => {
            say('In the print dialog, choose "Save as PDF".');
            window.print();
          }}
        >
          Save as PDF
        </button>
      </div>
      <div className="loi-layout">
        <aside className="card loi-form no-print" aria-label="Thesis">
          <h2>Your thesis</h2>
          <p className="muted small">These are your words, not the model's. Anything left blank prints as "{BLANK}" so nothing is claimed that you did not write. Saved in this browser only.</p>
          {THESIS_FIELDS.map((f) => (
            <label key={f.key} className="onep-field">
              <span>{f.label}</span>
              {f.long ? (
                <textarea rows={3} value={thesis[f.key]} placeholder={f.placeholder} onChange={(e) => setThesis({ ...thesis, [f.key]: e.target.value })} />
              ) : (
                <input type="text" value={thesis[f.key]} placeholder={f.placeholder} onChange={(e) => setThesis({ ...thesis, [f.key]: e.target.value })} />
              )}
            </label>
          ))}
          <button type="button" className="btn" onClick={() => setThesis(emptyThesis())}>
            Clear thesis
          </button>
          <h2 className="onep__h-gap">Optimizer's pick</h2>
          {livePick ? (
            <p className="muted small">Included: the optimizer ran on this deal as it stands. Change the deal and it drops off until you run it again.</p>
          ) : (
            <>
              <p className="muted small">Not included. The page shows the optimizer's pick only after it has been run on this deal.</p>
              {sba && (
                <div className="onep__btns">
                  <button type="button" className="btn" onClick={() => setPick({ code, objective: 'irr', best: optimize(i).best })}>
                    Run the optimizer and include its pick
                  </button>
                  <button type="button" className="link-btn" onClick={onOptimizer}>
                    Open the optimizer
                  </button>
                </div>
              )}
            </>
          )}
          {livePick && (
            <button type="button" className="link-btn" onClick={() => setPick(null)}>
              Leave it off the page
            </button>
          )}
        </aside>

        <article className="memo onep" aria-label="Deal summary for investors" data-testid="onepager">
          <header className="memo__head">
            <div>
              {i.isExample && <div className="memo__stamp">Illustrative example · invented business, not a real listing</div>}
              <div className="memo__kicker">Deal summary for investors · {today()}</div>
              <h1>{i.name || 'Untitled deal'}</h1>
              <div className="memo__meta">{[i.industry, i.location, thesis.preparedBy ? 'Prepared by ' + thesis.preparedBy : ''].filter(Boolean).join(' · ')}</div>
            </div>
            <div className={'memo__verdict memo__verdict--' + (risks[0]?.level === 'high' ? 'bad' : risks[0]?.level === 'watch' ? 'warn' : 'good')}>
              <div className="memo__verdict-label">{sf ? 'Investor returns (base case)' : 'Buyer returns (base case)'}</div>
              <div className="memo__verdict-text">
                {irrText(m.headlineIrr)} IRR · {mult(m.headlineMoic)}
              </div>
              <div className="memo__verdict-why">
                {r.exitYear}-year hold, exit at {mult(m.effExitMultiple, 1)} EBITDA
              </div>
            </div>
          </header>

          <section className="memo__kpis" aria-label="Headline numbers">
            <div>
              <span>Price</span>
              <b>{usd(i.purchasePrice)}</b>
              <em>{mult(m.priceToEbitda)} adj. EBITDA</em>
            </div>
            <div>
              <span>Adj. EBITDA</span>
              <b>{usd(m.adjEbitda)}</b>
              <em>revenue {usd(i.revenue, { compact: true })}</em>
            </div>
            <div>
              <span>Equity in</span>
              <b>{usd(m.su.totalEquity)}</b>
              <em>{pct(m.su.totalEquity / (m.su.totalUses || 1), 0)} of project cost</em>
            </div>
            <div>
              <span>DSCR hist. / min</span>
              <b>
                {mult(m.historicalDscr)} / {mult(m.minDscr)}
              </b>
              <em>lender needs 1.25x</em>
            </div>
            <div>
              <span>Exit equity</span>
              <b>{usd(r.equityValue, { compact: true })}</b>
              <em>year {r.exitYear}</em>
            </div>
          </section>

          <section className="onep__thesis" aria-label="Thesis">
            {THESIS_FIELDS.filter((f) => f.key !== 'preparedBy').map((f) => (
              <div key={f.key}>
                <h2 className="memo__h">{f.label}</h2>
                {thesis[f.key].trim() ? <p>{thesis[f.key]}</p> : <p className="onep__blank">{BLANK}</p>}
              </div>
            ))}
          </section>

          <div className="memo__cols">
            <section>
              <h2 className="memo__h">Sources &amp; uses</h2>
              <table className="mt">
                <caption className="sr-only">Sources and uses</caption>
                <tbody>
                  {m.su.sources
                    .filter((s) => Math.abs(s.amount) > 0.5)
                    .map((s) => (
                      <tr key={'s' + s.label}>
                        <td>{s.label}</td>
                        <td className="num">{signed(s.amount)}</td>
                        <td className="num muted">{pct(s.amount / (m.su.totalSources || 1), 0)}</td>
                      </tr>
                    ))}
                  <tr className="total">
                    <td>Total sources = uses</td>
                    <td className="num">{usd(m.su.totalSources)}</td>
                    <td />
                  </tr>
                  {m.su.uses
                    .filter((u) => Math.abs(u.amount) > 0.5)
                    .map((u) => (
                      <tr key={'u' + u.label} className="onep__use">
                        <td>{u.label}</td>
                        <td className="num">{signed(u.amount)}</td>
                        <td />
                      </tr>
                    ))}
                </tbody>
              </table>
              <h2 className="memo__h">Returns</h2>
              <table className="mt">
                <caption className="sr-only">Returns</caption>
                <tbody>
                  {sf ? (
                    <>
                      <tr>
                        <td>Investors</td>
                        <td className="num">
                          {irrText(r.investorIrr)} · {mult(r.investorMoic)}
                        </td>
                      </tr>
                      <tr>
                        <td>Searcher</td>
                        <td className="num">
                          {irrText(r.searcherIrr)} · {mult(r.searcherMoic)}
                        </td>
                      </tr>
                    </>
                  ) : (
                    <tr>
                      <td>Buyer IRR · MOIC</td>
                      <td className="num">
                        {irrText(m.headlineIrr)} · {mult(m.headlineMoic)}
                      </td>
                    </tr>
                  )}
                  <tr>
                    <td>Exit value (year {r.exitYear})</td>
                    <td className="num">{usd(r.enterpriseValue)}</td>
                  </tr>
                  <tr>
                    <td>Equity value at exit</td>
                    <td className="num">{usd(r.equityValue)}</td>
                  </tr>
                </tbody>
              </table>
            </section>
            <section>
              <h2 className="memo__h">Debt coverage (DSCR)</h2>
              <table className="mt onep__dscr">
                <caption className="sr-only">DSCR by year</caption>
                <thead>
                  <tr>
                    <th scope="col">Hist.</th>
                    {years.map((y) => (
                      <th key={y.year} scope="col">
                        Y{y.year}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="num">{mult(m.historicalDscr)}</td>
                    {years.map((y) => (
                      <td key={y.year} className="num">
                        {mult(y.dscr)}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
              <p className="memo__small">
                {sba ? 'SBA 7(a) ' : 'Senior '}loan {usd(m.su.seniorLoan)} at {pct(m.seniorRate, 2)}; seller note {usd(m.su.sellerNote)}
                {i.sellerNotePct > 0 ? (i.sellerNoteStandbyYears >= 10 ? ' on full standby' : i.sellerNoteStandbyYears > 0 ? ', ' + i.sellerNoteStandbyYears + '-year standby' : '') : ''}. DSCR = (EBITDA - seller consulting) / debt service.
              </p>
              <h2 className="memo__h">Key risks (from the model)</h2>
              <ul className="memo__list onep__risks">
                {risks.map((k) => (
                  <li key={k.id}>
                    <span className={'sev sev--' + (k.level === 'high' ? 'high' : k.level === 'watch' ? 'medium' : 'pass')}>{k.level === 'high' ? 'High' : k.level === 'watch' ? 'Watch' : 'OK'}</span> <b>{k.title}.</b> {k.detail}
                  </li>
                ))}
              </ul>
              {livePick && (
                <div data-testid="onep-pick">
                  <h2 className="memo__h">Optimizer's pick</h2>
                  {livePick.best ? (
                    <p className="memo__small">
                      {structureText(livePick.best)}: cash in {usd(livePick.best.cashIn)}, IRR {irrText(livePick.best.irr)}, lowest DSCR {mult(livePick.best.worstDscr)}, ranked by {livePick.objective === 'irr' ? 'buyer IRR' : 'least cash in'} among structures that pass every SBA constraint. {applied ? 'This is the structure shown on this page.' : 'Not applied: the page shows the deal as currently structured.'}
                    </p>
                  ) : (
                    <p className="memo__small">No structure on the optimizer's grid passes every SBA constraint at this price.</p>
                  )}
                </div>
              )}
            </section>
          </div>
          <footer className="memo__foot">
            Figures are model projections from the inputs shown, not a forecast or an offer of securities. The thesis is the searcher's own. Prepared with SearchCase.
          </footer>
        </article>
      </div>
    </div>
  );
}
