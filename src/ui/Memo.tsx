import { useMemo, useState } from 'react';
import type { Flag } from '../model/flags';
import { DEFAULT_MC, simulate } from '../model/montecarlo';
import { SBA } from '../model/sba';
import type { ModelResult } from '../model/types';
import { basisLabel, basisValue, basisWeights, computeFinancials, finAnomalies } from '../model/qoe';
import { nwcSummary } from '../model/nwc';
import { irrText, mult, pct, usd } from './format';

function verdict(flags: Flag[]) {
  const high = flags.filter((f) => f.severity === 'high').length;
  const med = flags.filter((f) => f.severity === 'medium').length;
  if (high > 0) return { tone: 'bad', text: 'Re-price or pass at current terms', why: high + ' high-risk issue' + (high > 1 ? 's' : '') + ' flagged' };
  if (med > 0) return { tone: 'warn', text: 'Worth an LOI, with conditions', why: med + ' item' + (med > 1 ? 's' : '') + ' to resolve in diligence' };
  return { tone: 'good', text: 'Worth an LOI', why: 'No material issues flagged by the model' };
}

function questions(m: ModelResult, flags: Flag[]): string[] {
  const q: string[] = [];
  const ids = new Set(flags.filter((f) => f.severity !== 'pass').map((f) => f.id));
  q.push('Three years of business tax returns, P&Ls and bank statements so SDE (' + usd(m.sde) + ') can be tied to IRS transcripts.');
  if (ids.has('addbacks') || m.addbackTotal > 0) q.push('Support for each addback (' + m.inputs.addbacks.map((a) => a.label).slice(0, 3).join('; ') + ').');
  if (ids.has('concentration') || m.inputs.topCustomerPct > 0.1) q.push('Revenue by customer for 3 years, plus contract terms for the top 10 customers or payers.');
  if (ids.has('owner') || m.inputs.ownerDependence !== 'low') q.push("Which relationships, licenses and processes depend on the owner personally, and what's the transition plan?");
  if (m.inputs.seniorType === 'sba')
    q.push(
      m.su.sellerNote > 0
        ? 'Will the seller put ' + usd(m.su.sellerNote) + ' on full standby for the 7(a) term, and accept a consulting period of no more than 24 months?'
        : 'Will the seller accept leaving at closing, with a consulting period of no more than 24 months?',
    );
  q.push('Equipment age, capex history and deferred maintenance (model assumes ' + pct(m.inputs.capexPct, 1) + ' of revenue).');
  q.push('Lease terms, assignment rights and renewal options.');
  return q.slice(0, 6);
}

function QoeBlock({ m }: { m: ModelResult }) {
  const fin = m.inputs.financials!;
  const calc = computeFinancials(fin);
  const w = basisWeights(fin);
  const rep = basisValue(calc.map((c) => c.reportedEbitda), w);
  const acc = fin.adjustments.filter((a) => a.status === 'accepted').map((a) => ({ label: a.label, amt: basisValue(a.values, w) })).filter((a) => Math.abs(a.amt) >= 0.5);
  const rej = fin.adjustments.filter((a) => a.status !== 'accepted').length;
  const an = finAnomalies(fin, calc).filter((a) => a.level !== 'low');
  const shown = acc.slice(0, 4);
  const rest = acc.slice(4).reduce((s, a) => s + a.amt, 0);
  return (
    <section className="memo__qoe">
      <h2>Quality of earnings ({basisLabel(fin)})</h2>
      <table className="mt memo-qoe">
        <tbody>
          <tr>
            <td>Reported EBITDA</td>
            <td className="num">{usd(rep)}</td>
            <td className="muted">{calc.filter((c) => c.kind === 'fy').map((c) => c.label + ' ' + usd(c.reportedEbitda, { compact: true })).join(' · ')}</td>
          </tr>
          {shown.map((a) => (
            <tr key={a.label}>
              <td>+ {a.label}</td>
              <td className="num">{usd(a.amt)}</td>
              <td />
            </tr>
          ))}
          {acc.length > 4 && (
            <tr>
              <td>+ {acc.length - 4} other accepted adjustments</td>
              <td className="num">{usd(rest)}</td>
              <td />
            </tr>
          )}
          <tr className="total">
            <td>Adjusted earnings (SDE) · {rej} proposed item{rej === 1 ? '' : 's'} not accepted</td>
            <td className="num">{usd(rep + acc.reduce((s, a) => s + a.amt, 0))}</td>
            <td className="muted">{an.length ? an.slice(0, 2).map((a) => a.title).join('; ') : 'No margin or trend anomalies flagged'}</td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}

export function Memo({ m, flags, onBack, onLoi }: { m: ModelResult; flags: Flag[]; onBack?: () => void; onLoi?: () => void }) {
  const risk = useMemo(() => simulate(m.inputs, { ...DEFAULT_MC, runs: 1000 }), [m.inputs]);
  const i = m.inputs;
  const r = m.returns;
  const v = verdict(flags);
  const risks = flags.filter((f) => f.severity !== 'pass').slice(0, 4);
  const sf = i.mode === 'search_fund';
  const [today] = useState(() => new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }));
  return (
    <div className="memo-wrap">
      {onBack && (
      <div className="memo-toolbar no-print">
        <button type="button" className="btn" onClick={onBack}>
          ← Back to model
        </button>
        {onLoi && (
          <button type="button" className="btn" onClick={onLoi}>
            Draft LOI
          </button>
        )}
        <button type="button" className="btn btn--primary" onClick={() => window.print()}>
          Print / save as PDF
        </button>
      </div>
      )}
      <article className="memo" aria-label="Investment memo">
        <header className="memo__head">
          <div>
            {i.isExample && <div className="memo__stamp">Illustrative example · not a real listing</div>}
            <div className="memo__kicker">Investment memo · {today}</div>
            <h1>{i.name || 'Untitled deal'}</h1>
            <div className="memo__meta">
              {[i.industry, i.location, i.yearsInBusiness ? i.yearsInBusiness + ' years in business' : ''].filter(Boolean).join(' · ')}
            </div>
          </div>
          <div className={'memo__verdict memo__verdict--' + v.tone}>
            <div className="memo__verdict-label">Model screen</div>
            <div className="memo__verdict-text">{v.text}</div>
            <div className="memo__verdict-why">{v.why}</div>
          </div>
        </header>

        <section className="memo__kpis">
          <div>
            <span>Offer</span>
            <b>{usd(i.purchasePrice)}</b>
            <em>
              {mult(m.priceToSde)} SDE · {mult(m.priceToEbitda)} EBITDA
            </em>
          </div>
          <div>
            <span>Revenue / Adj. EBITDA</span>
            <b>
              {usd(i.revenue, { compact: true })} / {usd(m.adjEbitda, { compact: true })}
            </b>
            <em>{pct(m.baseMargin)} margin</em>
          </div>
          <div>
            <span>Cash to close</span>
            <b>{usd(m.su.totalEquity)}</b>
            <em>{pct(m.su.totalEquity / m.su.totalUses, 0)} of project cost</em>
          </div>
          <div>
            <span>DSCR historical / min</span>
            <b>
              {mult(m.historicalDscr)} / {mult(m.minDscr)}
            </b>
            <em>{i.seniorType === 'sba' ? 'SBA min ' + SBA.minDscrInitialAcquisition.toFixed(2) + 'x' : 'Lender min ~1.25x'}</em>
          </div>
          <div>
            <span>{sf ? 'Investor' : 'Buyer'} IRR / MOIC</span>
            <b>
              {irrText(m.headlineIrr)} / {mult(m.headlineMoic, 1)}
            </b>
            <em>
              {r.exitYear}-yr hold, {mult(m.effExitMultiple, 1)} exit
            </em>
          </div>
        </section>

        <div className="memo__cols">
          <section>
            <h2>Structure</h2>
            <table className="mt">
              <tbody>
                {m.su.sources
                  .filter((s) => s.amount > 0.5)
                  .map((s) => (
                    <tr key={s.label}>
                      <td>{s.label}</td>
                      <td className="num">{usd(s.amount)}</td>
                      <td className="num muted">{pct(s.amount / m.su.totalSources, 0)}</td>
                    </tr>
                  ))}
                <tr className="total">
                  <td>Total (incl. {usd(i.workingCapital + i.closingCosts + m.su.seniorFee + (i.nwcTrueUp || 0), { compact: true })} WC{i.nwcTrueUp ? ', NWC true-up' : ''}, costs &amp; fees)</td>
                  <td className="num">{usd(m.su.totalSources)}</td>
                  <td />
                </tr>
              </tbody>
            </table>
            <p className="memo__small">
              {i.seniorType === 'sba'
                ? 'SBA 7(a): ' + pct(m.seniorRate, 2) + ' (Prime + ' + pct(i.sbaSpread, 2) + '), 10-yr full amortization, ' + usd(m.su.seniorFee) + ' upfront guaranty fee. '
                : 'Senior loan: ' + pct(m.seniorRate, 2) + ', ' + i.conventionalAmortYears + '-yr amortization. '}
              Seller note {pct(i.sellerNoteRate, 1)}, {i.sellerNoteStandbyYears}-yr standby{m.sba?.sellerNoteFullStandby ? ' (full standby)' : ''}.
              {i.taxStructure === 'asset' ? ' Asset purchase: ' + usd(i.ppaEquipment, { compact: true }) + ' equipment (' + (i.equipDepMethod === 'bonus' ? '100% bonus' : '7-yr MACRS') + '), ' + usd(Math.max(0, i.purchasePrice - i.ppaInventory - i.ppaEquipment), { compact: true }) + ' §197 intangibles over 15 yrs.' : i.taxStructure === 'stock' ? ' Stock purchase (no basis step-up).' : ''}
              {i.consultingTotal > 0 ? ' Seller consulting ' + usd(i.consultingTotal, { compact: true }) + ' over ' + i.consultingMonths + ' months.' : ''}
              {i.nwc ? ' NWC peg ' + usd(nwcSummary(i.nwc, i.revenue).peg, { compact: true }) + ', est. true-up ' + usd(i.nwcTrueUp, { compact: true }) + '.' : ''}
              {sf ? ' Search fund: ' + mult(i.stepUp, 1) + ' step-up on ' + usd(i.searchCapital, { compact: true }) + ' search capital, ' + pct(i.prefRate, 0) + ' pref, searcher ' + pct(r.searcherPct, 1) + ' of common at exit.' : ''}
            </p>
          </section>
          <section>
            <h2>Projections ({i.scenario === 'base' ? 'base' : i.scenario === 'up' ? 'upside' : 'downside'})</h2>
            <table className="mt">
              <thead>
                <tr>
                  <th />
                  {m.years.slice(0, 6).map((y) => (
                    <th key={y.year} className="num">
                      Y{y.year}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Revenue</td>
                  {m.years.slice(0, 6).map((y) => (
                    <td key={y.year} className="num">
                      {usd(y.revenue, { compact: true })}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td>EBITDA</td>
                  {m.years.slice(0, 6).map((y) => (
                    <td key={y.year} className="num">
                      {usd(y.ebitda, { compact: true })}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td>Debt svc.</td>
                  {m.years.slice(0, 6).map((y) => (
                    <td key={y.year} className="num">
                      {usd(y.debtService, { compact: true })}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td>DSCR</td>
                  {m.years.slice(0, 6).map((y) => (
                    <td key={y.year} className="num">
                      {mult(y.dscr)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td>FCF to eq.</td>
                  {m.years.slice(0, 6).map((y) => (
                    <td key={y.year} className="num">
                      {usd(y.fcfe, { compact: true })}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
            <p className="memo__small">
              {pct(m.effGrowth, 1)} growth, {(m.effMarginChange * 100).toFixed(2)} pts/yr margin change, capex {pct(i.capexPct, 1)} of revenue, {pct(i.taxRate, 0)} tax. Exit EV{' '}
              {usd(r.enterpriseValue, { compact: true })} → equity {usd(r.equityValue, { compact: true })}.
            </p>
          </section>
        </div>

        {i.financials && <QoeBlock m={m} />}

        <div className="memo__cols">
          <section>
            <h2>Key risks</h2>
            {risks.length === 0 ? (
              <p className="memo__small">No material risks flagged by the model.</p>
            ) : (
              <ul className="memo__list">
                {risks.map((f) => (
                  <li key={f.id + f.title}>
                    <b className={'sev sev--' + f.severity}>{f.severity === 'high' ? 'High' : f.severity === 'medium' ? 'Watch' : 'Note'}</b> {f.title}
                  </li>
                ))}
              </ul>
            )}
            <p className="memo__small">
              <b>Simulation ({risk.runs.toLocaleString()} runs):</b> {pct(risk.pLoss, 0)} chance of losing money, {pct(risk.pBreach, 0)} chance DSCR falls below{' '}
              {risk.threshold.toFixed(2)}x in some year. {sf ? 'Investor' : 'Buyer'} IRR P10 to P90: {risk.irr.p10 <= -1 ? 'total loss' : pct(risk.irr.p10, 0)} to {pct(risk.irr.p90, 0)}.
              {risk.defaultRate > 0 ? ' Includes a default overlay from the industry\'s ' + pct(risk.defaultRate, 1) + ' historical SBA 7(a) charge-off rate' + (m.inputs.naicsCode ? ' (NAICS ' + m.inputs.naicsCode + ')' : '') + '.' : ''}
            </p>
          </section>
          <section>
            <h2>Diligence asks</h2>
            <ol className="memo__list">
              {questions(m, flags).map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ol>
          </section>
        </div>
        <footer className="memo__foot">
          Built with SearchCase. A screening model, not investment, legal or tax advice. SBA terms follow SOP 50 10 8.1 (eff. Oct 1, 2026) and FY2027 fee notice 5000-881797.
          {i.isExample ? ' All business figures in this memo are invented for illustration.' : ' Figures are as entered by the user and unverified.'}
        </footer>
      </article>
    </div>
  );
}
