import { useMemo } from 'react';
import { buildChecklist } from '../model/checklist';
import { redFlags } from '../model/flags';
import { buildLoanPackage, defaultProfile, EXAMPLE_FIGURES, PLACEHOLDER_TAX_RATE, type GuarantorProfile } from '../model/loanPackage';
import { SBA } from '../model/sba';
import type { ModelResult } from '../model/types';
import { NumberField, TextField } from './fields';
import { mult, pct, usd } from './format';

const today = () => new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

/** One-click lender package: sources & uses, DSCR, global cash flow and the personal-guarantee summary, laid out to print to PDF. */
export function LoanPackageView({ m, profile, setProfile, onBack, say }: { m: ModelResult; profile: GuarantorProfile; setProfile: (p: GuarantorProfile) => void; onBack: () => void; say: (s: string) => void }) {
  const pkg = useMemo(() => buildLoanPackage(m, profile), [m, profile]);
  const flags = useMemo(() => redFlags(m).filter((f) => f.severity === 'high' || f.severity === 'medium'), [m]);
  const asks = useMemo(() => buildChecklist(m).filter((c) => c.lender), [m]);
  const set = <K extends keyof GuarantorProfile>(k: K) => (v: GuarantorProfile[K]) => setProfile({ ...profile, [k]: v, touched: true });
  const i = m.inputs;
  const sba = i.seniorType === 'sba';
  const g = pkg.gcf;
  const gu = pkg.guarantee;
  const tone = pkg.historicalPass === null ? 'warn' : pkg.historicalPass ? 'good' : 'bad';
  const globalOk = g.globalDscr !== null && g.globalDscr >= pkg.threshold;
  const signed = (n: number) => (n < 0 ? '(' + usd(-n) + ')' : usd(n));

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
        <aside className="card loi-form no-print" aria-label="Guarantor details">
          <h2>Guarantor details</h2>
          <p className="muted small">
            Business numbers come from the model. These personal figures are yours to enter: they stay in this browser and are never sent anywhere. Leave a field at zero and the package says it was not provided.
          </p>
          {profile.example ? (
            <p className="banner banner--example" role="note" data-testid="example-figures-note">
              <b>Example personal figures (invented).</b> They are loaded only to show how the page works. Clear them and type your own.
            </p>
          ) : (
            <button type="button" className="btn" onClick={() => setProfile({ ...EXAMPLE_FIGURES })}>
              Fill with example figures (invented)
            </button>
          )}
          <TextField label="Guarantor name" value={profile.name} onChange={(v) => setProfile({ ...profile, name: v, touched: true })} placeholder="Full legal name" />
          <NumberField label="Ownership of the borrower" kind="pct" value={profile.ownershipPct} min={0} max={1} onChange={set('ownershipPct')} hint="20% or more means an unlimited personal guaranty." />
          <NumberField label="Other household income (annual, pre-tax)" value={profile.otherIncome} onChange={set('otherIncome')} hint="Spouse wages, rent and so on. The operator salary comes from the model." />
          <NumberField label="Personal income tax rate" kind="pct" value={profile.taxRate} min={0} max={0.6} onChange={set('taxRate')} hint={'Starts at a ' + pct(PLACEHOLDER_TAX_RATE, 0) + ' placeholder. Use your own effective rate.'} />
          <NumberField label="Household living expenses (annual)" value={profile.livingExpenses} onChange={set('livingExpenses')} />
          <NumberField label="Personal debt payments (annual)" value={profile.personalDebtPayments} onChange={set('personalDebtPayments')} hint="Mortgage, auto, student loans, card minimums." />
          <NumberField label="Liquid assets (cash, brokerage)" value={profile.liquidAssets} onChange={set('liquidAssets')} />
          <NumberField label="Other assets (home equity, retirement, vehicles)" value={profile.otherAssets} onChange={set('otherAssets')} />
          <NumberField label="Personal liabilities (all debts)" value={profile.personalLiabilities} onChange={set('personalLiabilities')} />
          <button type="button" className="btn" onClick={() => setProfile({ ...profile, ...defaultProfile(), ownershipPct: profile.ownershipPct })}>
            Clear personal figures
          </button>
        </aside>

        <article className="memo loanpkg" aria-label="Lender package">
          <header className="memo__head">
            <div>
              {i.isExample && <div className="memo__stamp">Illustrative example · not a real listing</div>}
              {profile.example && <div className="memo__stamp" data-testid="example-figures-stamp">Example personal figures (invented)</div>}
              <div className="memo__kicker">{sba ? 'SBA 7(a) loan package' : 'Senior loan package'} · {today()}</div>
              <h1>{i.name || 'Untitled deal'}</h1>
              <div className="memo__meta">{[i.industry, i.location, profile.name ? 'Guarantor: ' + profile.name : ''].filter(Boolean).join(' · ')}</div>
            </div>
            <div className={'memo__verdict memo__verdict--' + tone}>
              <div className="memo__verdict-label">Lender's DSCR test ({mult(pkg.threshold)} minimum)</div>
              <div className="memo__verdict-text">{pkg.historicalPass === null ? 'No debt service' : pkg.historicalPass ? 'Passes at ' + mult(m.historicalDscr) : 'Fails at ' + mult(m.historicalDscr)}</div>
              <div className="memo__verdict-why">Historical earnings over year-1 debt service</div>
            </div>
          </header>

          <section className="memo__kpis" aria-label="Headline numbers">
            <div>
              <span>Senior loan</span>
              <b>{usd(m.su.seniorLoan)}</b>
              <em>{pct(m.seniorRate, 2)} · {sba ? '10-yr' : i.conventionalAmortYears + '-yr'} amortization</em>
            </div>
            <div>
              <span>Cash to close</span>
              <b>{usd(m.su.totalEquity)}</b>
              <em>{pct(m.su.totalEquity / (m.su.totalUses || 1), 0)} of project cost</em>
            </div>
            <div>
              <span>DSCR historical / yr 1</span>
              <b>
                {mult(m.historicalDscr)} / {mult(m.year1Dscr)}
              </b>
              <em>minimum {mult(pkg.threshold)}</em>
            </div>
            <div>
              <span>Global DSCR</span>
              <b>{mult(g.globalDscr)}</b>
              <em>{g.personalProvided ? (globalOk ? 'at or above ' + mult(pkg.threshold) : 'below ' + mult(pkg.threshold)) : 'operator salary only'}</em>
            </div>
            <div>
              <span>Debt service, yr 1</span>
              <b>{usd(g.businessDebtService)}</b>
              <em>senior loan plus any seller-note payments</em>
            </div>
          </section>

          <div className="memo__cols">
            <section>
              <h2>Sources &amp; uses</h2>
              <table className="mt">
                <caption className="sr-only">Sources and uses</caption>
                <tbody>
                  <tr>
                    <th colSpan={3} scope="colgroup" className="left">Uses</th>
                  </tr>
                  {m.su.uses
                    .filter((u) => Math.abs(u.amount) > 0.5)
                    .map((u) => (
                      <tr key={u.label}>
                        <td>{u.label}</td>
                        <td className="num">{signed(u.amount)}</td>
                        <td className="num muted">{pct(u.amount / (m.su.totalUses || 1), 0)}</td>
                      </tr>
                    ))}
                  <tr className="total">
                    <td>Total uses</td>
                    <td className="num">{usd(m.su.totalUses)}</td>
                    <td />
                  </tr>
                  <tr>
                    <th colSpan={3} scope="colgroup" className="left">Sources</th>
                  </tr>
                  {m.su.sources
                    .filter((s) => Math.abs(s.amount) > 0.5)
                    .map((s) => (
                      <tr key={s.label}>
                        <td>{s.label}</td>
                        <td className="num">{usd(s.amount)}</td>
                        <td className="num muted">{pct(s.amount / (m.su.totalSources || 1), 0)}</td>
                      </tr>
                    ))}
                  <tr className="total">
                    <td>Total sources</td>
                    <td className="num">{usd(m.su.totalSources)}</td>
                    <td />
                  </tr>
                </tbody>
              </table>
              {m.sba && (
                <p className="memo__small">
                  <b>Equity injection:</b> {usd(m.sba.cashInjection)} cash{m.sba.standbyCredit > 0 ? ' plus ' + usd(m.sba.standbyCredit) + ' of seller note on full standby' : ''} against a {usd(m.sba.requiredInjection)} minimum (10% of project cost):{' '}
                  <b>{m.sba.injectionOk ? 'meets the minimum' : 'falls short'}</b>. Upfront guaranty fee {usd(m.su.seniorFee)}
                  {i.financeGuarantyFee ? ' (financed into the loan)' : ''}.
                </p>
              )}
            </section>

            <section>
              <h2>Debt service coverage ({i.scenario === 'base' ? 'base case' : i.scenario === 'up' ? 'upside case' : 'downside case'})</h2>
              <table className="mt">
                <caption className="sr-only">Projected debt service coverage by year</caption>
                <thead>
                  <tr>
                    <th scope="col" />
                    {m.years.slice(0, 5).map((y) => (
                      <th key={y.year} scope="col" className="num">
                        Y{y.year}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>EBITDA</td>
                    {m.years.slice(0, 5).map((y) => (
                      <td key={y.year} className="num">
                        {usd(y.ebitda, { compact: true })}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td>Seller consulting</td>
                    {m.years.slice(0, 5).map((y) => (
                      <td key={y.year} className="num">
                        {y.consulting > 0 ? '(' + usd(y.consulting, { compact: true }) + ')' : '–'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td>Debt service</td>
                    {m.years.slice(0, 5).map((y) => (
                      <td key={y.year} className="num">
                        {usd(y.debtService, { compact: true })}
                      </td>
                    ))}
                  </tr>
                  <tr className="total">
                    <td>DSCR</td>
                    {m.years.slice(0, 5).map((y) => (
                      <td key={y.year} className="num">
                        {mult(y.dscr)}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
              <p className="memo__small">
                {sba ? 'SOP 50 10 8.1 App. 15 tests DSCR on the last fiscal year (or a two-year average), not on projections, so the headline test is the historical ' + mult(m.historicalDscr) + '. ' : ''}
                Historical adjusted EBITDA {usd(m.adjEbitda)}
                {i.financials ? ', built in the Financials workbench' : ''}; minimum projected DSCR {mult(m.minDscr)}
                {m.minDscrYear ? ' in year ' + m.minDscrYear : ''}.
              </p>
            </section>
          </div>

          <section>
            <h2>Global cash flow (year 1)</h2>
            <table className="mt">
              <caption className="sr-only">Global cash flow</caption>
              <tbody>
                <tr>
                  <td>Business: EBITDA less seller consulting less business income tax</td>
                  <td className="num">{signed(g.businessCash)}</td>
                </tr>
                <tr>
                  <td>Operator salary paid by the business (the guarantor's personal income)</td>
                  <td className="num">{usd(g.operatorSalary)}</td>
                </tr>
                <tr>
                  <td>Other household income</td>
                  <td className="num">{g.otherIncome > 0 ? usd(g.otherIncome) : 'not provided'}</td>
                </tr>
                <tr>
                  <td>Personal income tax at {pct(profile.taxRate, 0)}{profile.taxRate === PLACEHOLDER_TAX_RATE && !profile.touched ? ' (placeholder)' : ''}</td>
                  <td className="num">({usd(g.personalTax)})</td>
                </tr>
                <tr>
                  <td>Household living expenses</td>
                  <td className="num">{g.livingExpenses > 0 ? '(' + usd(g.livingExpenses) + ')' : 'not provided'}</td>
                </tr>
                <tr className="total">
                  <td>Global cash flow available for debt service</td>
                  <td className="num">{signed(g.globalCash)}</td>
                </tr>
                <tr>
                  <td>Business debt service</td>
                  <td className="num">{usd(g.businessDebtService)}</td>
                </tr>
                <tr>
                  <td>Personal debt payments</td>
                  <td className="num">{g.personalDebtPayments > 0 ? usd(g.personalDebtPayments) : 'not provided'}</td>
                </tr>
                <tr className="total">
                  <td>Global DSCR (cash flow ÷ total debt service)</td>
                  <td className="num">{mult(g.globalDscr)}</td>
                </tr>
              </tbody>
            </table>
            <p className="memo__small">
              This is SearchCase's simplified global cash flow. Banks use their own worksheet and add or exclude items differently. {g.personalProvided ? 'Personal figures were entered by the guarantor and are unverified.' : 'No personal figures were entered, so this shows the business plus the operator salary only and will look better than a full global analysis.'}
            </p>
          </section>

          {gu ? (
            <section>
              <h2>Personal guaranty summary</h2>
              <table className="mt">
                <caption className="sr-only">Personal guaranty summary</caption>
                <tbody>
                  <tr>
                    <td>Guarantor{profile.name ? '' : ' (name not entered)'}</td>
                    <td className="num">{profile.name || '–'}</td>
                  </tr>
                  <tr>
                    <td>Ownership of the borrower</td>
                    <td className="num">
                      {pct(gu.ownershipPct, 0)} · {gu.guarantyRequired ? 'unlimited personal guaranty required (20% or more)' : 'below the 20% threshold'}
                    </td>
                  </tr>
                  <tr>
                    <td>Loan covered by the guaranty (the full loan, not only the SBA-guaranteed share)</td>
                    <td className="num">{usd(gu.loanAmount)}</td>
                  </tr>
                  <tr>
                    <td>SBA-guaranteed portion of the loan (the lender's protection)</td>
                    <td className="num">{usd(gu.sbaGuaranteedPortion)}</td>
                  </tr>
                  <tr>
                    <td>Remaining balance after years 1 to 5</td>
                    <td className="num">{gu.exposureByYear.map((e) => usd(e.balance, { compact: true })).join(' · ')}</td>
                  </tr>
                  <tr>
                    <td>Cash to close from the buyer</td>
                    <td className="num">{usd(gu.cashToClose)}</td>
                  </tr>
                  <tr>
                    <td>Liquid assets left after closing</td>
                    <td className="num">
                      {gu.liquidAfterClose === null ? 'not provided' : signed(gu.liquidAfterClose)}
                      {gu.liquidityMonths !== null ? ' · ' + gu.liquidityMonths.toFixed(1) + ' months of household expenses and personal debt' : ''}
                    </td>
                  </tr>
                  <tr>
                    <td>Personal net worth (as entered)</td>
                    <td className="num">
                      {gu.netWorth === null ? 'not provided' : signed(gu.netWorth)}
                      {gu.netWorthToLoan !== null ? ' · ' + mult(gu.netWorthToLoan, 2) + ' of the loan' : ''}
                    </td>
                  </tr>
                </tbody>
              </table>
              <p className="memo__small">
                Every 20%+ owner signs an unlimited personal guaranty (SOP 50 10 8.1, Section A Ch. 5 §A.1; 13 CFR 120.160(a)). If the business cannot pay, the lender can pursue the guarantor's personal assets for the whole balance. Lenders typically require SBA Form 413 (personal financial statement) and Form 1919 from each guarantor; this page is a summary, not a substitute for them.
              </p>
            </section>
          ) : (
            <section>
              <h2>Personal guaranty</h2>
              <p className="memo__small">This deal uses a conventional senior loan. Terms, collateral and guaranties vary by lender and SearchCase does not model them; the SBA personal-guaranty summary appears for SBA 7(a) deals.</p>
            </section>
          )}

          <div className="memo__cols">
            <section>
              <h2>Open issues a lender will see</h2>
              {flags.length === 0 ? (
                <p className="memo__small">The model flags no high or medium-severity issues.</p>
              ) : (
                <ul className="memo__list">
                  {flags.slice(0, 6).map((f) => (
                    <li key={f.id + f.title}>
                      <b className={'sev sev--' + f.severity}>{f.severity === 'high' ? 'High' : 'Watch'}</b> {f.title}
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section>
              <h2>Documents the lender will ask for</h2>
              {asks.length === 0 ? (
                <p className="memo__small">No lender-specific items.</p>
              ) : (
                <ul className="memo__list">
                  {asks.slice(0, 8).map((c) => (
                    <li key={c.id}>☐ {c.text.length > 150 ? c.text.slice(0, 147) + '…' : c.text}</li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <footer className="memo__foot">
            Prepared with SearchCase. A screening summary, not a loan application, credit decision or lending, legal or tax advice. SBA terms follow SOP 50 10 8.1 (eff. Oct 1, 2026); minimum DSCR {SBA.minDscrInitialAcquisition.toFixed(2)}x.
            {i.isExample ? ' The business figures here are invented for illustration.' : ' Business figures are as entered by the user and unverified.'} Personal figures are typed in by the guarantor and unverified; none are assumed except the personal tax rate.
          </footer>
        </article>
      </div>
    </div>
  );
}
