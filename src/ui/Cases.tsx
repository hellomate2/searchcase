import { useState, type ReactNode } from 'react';
import { CASES, type CaseStudy, type CaseVariant } from '../model/cases';
import { redFlags } from '../model/flags';
import { runModel } from '../model/model';
import { maxPriceForDscr } from '../model/solver';
import { dscrThreshold } from '../model/montecarlo';
import type { DealInputs, ModelResult } from '../model/types';
import { irrText, mult, pct, usd } from './format';

/** One run per variant, plus the numbers the write-ups quote. Everything on this page is computed from the model, never typed in. */
function analyze(v: CaseVariant) {
  const m = runModel(v.inputs);
  const flags = redFlags(m);
  const down = runModel({ ...v.inputs, scenario: 'down' });
  const walk = maxPriceForDscr(v.inputs);
  return { v, m, flags, high: flags.filter((f) => f.severity === 'high'), down, walk, th: dscrThreshold(v.inputs) };
}
type A = ReturnType<typeof analyze>;

const KIND: Record<CaseStudy['kind'], { label: string; tone: string }> = {
  good: { label: 'A good deal', tone: 'good' },
  trap: { label: 'Looks good, fails', tone: 'bad' },
  rescue: { label: 'Saved by structure', tone: 'warn' },
};

function verdict(a: A): { text: string; tone: 'good' | 'warn' | 'bad' } {
  const h = a.m.historicalDscr;
  if (h !== null && h < a.th) return { text: 'Fails the lender’s ' + a.th.toFixed(2) + 'x test', tone: 'bad' };
  if (a.high.length) return { text: 'Passes DSCR, ' + a.high.length + ' high flag' + (a.high.length > 1 ? 's' : ''), tone: 'warn' };
  return { text: 'Bankable', tone: 'good' };
}

const NOTE = (m: ModelResult) => m.su.sellerNote;

function Table({ rows }: { rows: A[] }) {
  const line = (label: string, f: (a: A) => ReactNode, bold = false) => (
    <tr>
      <th scope="row">{label}</th>
      {rows.map((a) => (
        <td key={a.v.id} className={'num' + (bold ? ' strong' : '')}>
          {f(a)}
        </td>
      ))}
    </tr>
  );
  return (
    <div className="scroll-x" tabIndex={0} role="region" aria-label="Case numbers side by side">
      <table className="tbl tbl--grid" data-testid="case-table">
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">Measure</span>
            </th>
            {rows.map((a) => (
              <th key={a.v.id} scope="col" className="num">
                {a.v.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {line('Purchase price', (a) => usd(a.m.inputs.purchasePrice))}
          {line('Seller-adjusted earnings (SDE)', (a) => usd(a.m.sde))}
          {line('Adjusted EBITDA (after a manager’s pay)', (a) => usd(a.m.adjEbitda))}
          {line('Price ÷ SDE', (a) => mult(a.m.priceToSde))}
          {line('Price ÷ adjusted EBITDA', (a) => mult(a.m.priceToEbitda))}
          {line('SBA 7(a) loan', (a) => usd(a.m.su.seniorLoan))}
          {line('Seller note (on standby)', (a) => (NOTE(a.m) > 0 ? usd(NOTE(a.m)) : 'None'))}
          {line('Cash to close', (a) => usd(a.m.su.totalEquity))}
          {line('Year-1 DSCR on historical earnings', (a) => mult(a.m.historicalDscr), true)}
          {line('Lowest projected DSCR', (a) => mult(a.m.minDscr))}
          {line('Lowest DSCR in the downside case', (a) => mult(a.down.minDscr))}
          {line('Buyer IRR (5-year hold)', (a) => irrText(a.m.headlineIrr))}
          {line('Red flags (high / total)', (a) => a.high.length + ' / ' + a.flags.filter((f) => f.severity !== 'pass').length)}
          <tr>
            <th scope="row">Verdict</th>
            {rows.map((a) => {
              const v = verdict(a);
              return (
                <td key={a.v.id} className="num">
                  <span className={'pill pill--' + v.tone}>{v.text}</span>
                </td>
              );
            })}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function Real({ c }: { c: CaseStudy }) {
  const s = c.stats;
  return (
    <aside className="card case__real" aria-label="Real SBA data for this industry">
      <h3>The real data behind it</h3>
      <p className="muted">
        SBA 7(a) loan records for NAICS {s.naics} ({s.name}), from SBA’s public FOIA files as of Sep 30, 2026. The business above is invented; these numbers are not.
      </p>
      <dl className="case__stats">
        <div>
          <dt>Charge-off rate</dt>
          <dd>{pct(s.chargeOffRate, 1)}</dd>
          <dd className="muted">of {s.resolved.toLocaleString('en-US')} resolved loans approved FY2010–16. All 7(a) loans: {pct(s.allLoansRate, 1)}.</dd>
        </div>
        <div>
          <dt>Median acquisition loan</dt>
          <dd>{usd(s.acqMedianLoan)}</dd>
          <dd className="muted">
            of {s.acqLoans.toLocaleString('en-US')} change-of-ownership loans since FY2018. The 75th percentile is {usd(s.acqP75Loan)}.
          </dd>
        </div>
      </dl>
    </aside>
  );
}

function Story({ c, a }: { c: CaseStudy; a: A[] }) {
  if (c.id === 'pest') {
    const [x] = a;
    const m = x.m;
    return (
      <>
        <h3>The pitch</h3>
        <p>
          Cedar Valley Pest Control is 17 years old, serves homes and small commercial accounts, and has {pct(m.inputs.recurringRevenuePct, 0)} of its revenue on recurring service plans. No customer is more than {pct(m.inputs.topCustomerPct, 0)} of sales and the owner is not
          the technician. The seller asks {usd(m.inputs.askingPrice)}; we model an offer of {usd(m.inputs.purchasePrice)}.
        </p>
        <h3>What the model finds</h3>
        <ul>
          <li>
            <b>Earnings.</b> Reported earnings of {usd(m.inputs.reportedEarnings)} plus {usd(m.addbackTotal)} of owner addbacks gives SDE of {usd(m.sde)}. Paying a manager {usd(m.inputs.operatorSalary)} leaves adjusted EBITDA of {usd(m.adjEbitda)}. The offer is {mult(m.priceToSde)} SDE and{' '}
            {mult(m.priceToEbitda)} EBITDA.
          </li>
          <li>
            <b>Financing.</b> An SBA loan of {usd(m.su.seniorLoan)} (including the financed guaranty fee), a {usd(m.su.sellerNote)} seller note on full standby, and {usd(m.su.totalEquity)} of your cash.
          </li>
          <li>
            <b>Coverage.</b> Historical DSCR is {mult(m.historicalDscr)} against the lender’s {x.th.toFixed(2)}x minimum, and even the downside case never falls below {mult(x.down.minDscr)}. The loan could be sized for a price up to {usd(x.walk.price)} before coverage became the limit.
          </li>
          <li>
            <b>Scale check.</b> A {usd(m.su.seniorLoan)} loan is above the 75th percentile ({usd(c.stats.acqP75Loan)}) of pest-control acquisition loans in SBA’s data, so expect the lender to ask for a thorough package.
          </li>
        </ul>
        <h3>What to take away</h3>
        <ul>
          <li>
            Coverage this wide comes from <b>recurring revenue and low concentration</b>, not from a cheap price. That is what lenders pay for.
          </li>
          <li>
            Even a good deal carries diligence work: addbacks are still {pct(m.addbackTotal / m.sde, 0)} of SDE, so ask for the general ledger and tax returns. The model’s “returns assume multiple expansion” flag appears because the {mult(m.inputs.exitMultiple, 1)} exit is above the entry multiple.
          </li>
          <li>
            The {irrText(m.headlineIrr)} IRR is mostly leverage: you put in about {pct(m.su.totalEquity / m.su.totalUses, 0)} of the total cost. Judge the deal on coverage and downside first, and on IRR last.
          </li>
          <li>The charge-off rate here ({pct(c.stats.chargeOffRate, 1)}) rests on {c.stats.resolved} resolved loans, which is a small sample. Treat it as “low”, not as a precise 3.1%.</li>
        </ul>
      </>
    );
  }
  if (c.id === 'grill') {
    const [l, q] = a;
    const wm = runModel({ ...q.v.inputs, purchasePrice: q.walk.price ?? 0 });
    return (
      <>
        <h3>The pitch</h3>
        <p>
          Harborside Grill is a waterfront restaurant. The seller asks {usd(l.m.inputs.askingPrice)}, and the listing shows {usd(l.m.inputs.reportedEarnings)} of reported earnings plus {usd(l.m.addbackTotal)} of addbacks. That is {usd(l.m.sde)} of SDE, so the {usd(l.m.inputs.purchasePrice)} offer
          is a friendly <b>{mult(l.m.priceToSde)}</b>. On the seller’s numbers the loan clears the bank’s test with {mult(l.m.historicalDscr)} and the buyer IRR is {irrText(l.m.headlineIrr)}.
        </p>
        <h3>Where it breaks</h3>
        <ul>
          <li>
            <b>The addbacks are {pct(l.m.addbackTotal / l.m.sde, 0)} of SDE.</b> The model raises a high red flag the moment it sees that. Half of what you are buying is the seller’s adjustments.
          </li>
          <li>
            <b>A quality-of-earnings review</b> typically finds that the family members on payroll actually work, so replacing them is a real cost and not an addback, and that only part of the personal spending is documented. Addbacks fall from {usd(l.m.addbackTotal)} to {usd(q.m.addbackTotal)}.
          </li>
          <li>
            <b>The same price is now a different deal.</b> SDE is {usd(q.m.sde)} and adjusted EBITDA {usd(q.m.adjEbitda)}, so the {usd(q.m.inputs.purchasePrice)} price is {mult(q.m.priceToSde)} SDE and {mult(q.m.priceToEbitda)} EBITDA. Historical DSCR drops to{' '}
            <b>{mult(q.m.historicalDscr)}</b>, below the lender’s {q.th.toFixed(2)}x minimum, and the model shows the equity {q.m.returns.equityValue <= 0 ? 'worth nothing at exit' : 'earning only ' + irrText(q.m.headlineIrr)}.
          </li>
          <li>
            Only a price of about {usd(q.walk.price)} would restore {q.th.toFixed(2)}x coverage. Even there, the downside case has DSCR at {mult(wm.minDscr)} and the IRR is {irrText(wm.headlineIrr)}: coverage is necessary, not sufficient.
          </li>
        </ul>
        <h3>What to take away</h3>
        <ul>
          <li>A low multiple of <i>seller-adjusted</i> earnings proves nothing. Re-run the deal on earnings you can verify before you fall for the multiple.</li>
          <li>
            Restaurants are the cautionary industry in SBA data: {pct(c.stats.chargeOffRate, 1)} of resolved loans were charged off, against {pct(c.stats.allLoansRate, 1)} for all 7(a) loans. SearchCase feeds that rate into the red flags and the Monte Carlo default overlay.
          </li>
          <li>The decision is to walk away, or to re-price on the QoE numbers. Do not close on the listing’s version.</li>
        </ul>
      </>
    );
  }
  const [b, r] = a;
  return (
    <>
      <h3>The pitch</h3>
      <p>
        Metro Auto Collision is a 21-year-old body shop asking {usd(b.m.inputs.askingPrice)}. The offer is {usd(b.m.inputs.purchasePrice)}: {mult(b.m.priceToSde)} SDE and {mult(b.m.priceToEbitda)} EBITDA. With 10% down and the rest on an SBA loan, the lender runs coverage on historical earnings and gets{' '}
        <b>{mult(b.m.historicalDscr)}</b> against its {b.th.toFixed(2)}x minimum. The bank says no.
      </p>
      <h3>The fix: a seller note on full standby</h3>
      <ul>
        <li>
          <b>What changes.</b> The seller carries {usd(r.m.su.sellerNote)} (20% of the price) in a note with no payments for the full 10-year term of the loan. The SBA loan falls from {usd(b.m.su.seniorLoan)} to {usd(r.m.su.seniorLoan)}, and yearly debt service falls from {usd(b.m.years[0].debtService)} to{' '}
          {usd(r.m.years[0].debtService)}.
        </li>
        <li>
          <b>The result.</b> Historical DSCR rises from {mult(b.m.historicalDscr)} to <b>{mult(r.m.historicalDscr)}</b>. Price, earnings and the seller’s total proceeds are unchanged. Your cash to close stays at {usd(r.m.su.totalEquity)}.
        </li>
        <li>
          <b>Why standby matters.</b> SBA only lets a seller note count toward the buyer’s equity when it is on full standby, and the lender then treats it as outside the coverage test. Interest still accrues at {pct(r.m.inputs.sellerNoteRate, 0)}, so the note grows to {usd(r.m.years[4].sellerBalance)} by year 5 and is repaid at exit or later.
        </li>
        <li>
          <b>The alternative is a lower price.</b> To pass without a seller note the price would have to fall to about {usd(b.walk.price)}, a cut of {pct(1 - (b.walk.price ?? 0) / b.m.inputs.purchasePrice, 0)}. With the note, the model supports a price up to about {usd(r.walk.price)}.
        </li>
      </ul>
      <h3>What to take away</h3>
      <ul>
        <li>The seller gets the same price but waits for {usd(r.m.su.sellerNote)} of it, and the note ranks behind the bank. That is the real negotiation: ask what the seller gets in return (the full price, a shorter transition, a higher rate).</li>
        <li>
          The structure fixes <b>coverage</b>, not <b>leverage</b>: total debt at closing is still {mult((r.m.su.seniorLoan + r.m.su.sellerNote) / r.m.adjEbitda, 1)} adjusted EBITDA{r.high.length ? ' and the model still shows ' + r.high.length + ' high red flag' + (r.high.length > 1 ? 's' : '') : ''}. It makes the deal bankable, not safe.
        </li>
        <li>
          Structure does not verify earnings. Addbacks are still {pct(r.m.addbackTotal / r.m.sde, 0)} of SDE and the largest account, an insurer’s referral program, is {pct(r.m.inputs.topCustomerPct, 0)} of revenue, so a quality-of-earnings review and a call with that insurer come before closing.
        </li>
      </ul>
    </>
  );
}

export function Cases({ onBack, onOpen }: { onBack: () => void; onOpen: (inputs: DealInputs, label: string) => void }) {
  const [sel, setSel] = useState(0);
  const [data] = useState(() => CASES.map((c) => c.variants.map(analyze)));
  const c = CASES[sel];
  const a = data[sel];
  return (
    <div className="page cases" data-testid="cases">
      <div className="page__head">
        <div>
          <h1>Case studies</h1>
          <p className="muted">
            Three worked teardowns: a deal that works, a deal that only looks like it works, and a deal fixed by its structure. The businesses are invented. The industry statistics are real SBA 7(a) data. Every number below is computed by the model, and each case opens in the full model.
          </p>
        </div>
        <button type="button" className="btn btn--light" onClick={onBack}>
          ← Model
        </button>
      </div>
      <div className="case__picker" role="tablist" aria-label="Case studies">
        {CASES.map((x, k) => (
          <button key={x.id} type="button" role="tab" id={'case-tab-' + x.id} aria-selected={k === sel} aria-controls="case-panel" tabIndex={k === sel ? 0 : -1} className={'case__tab' + (k === sel ? ' is-on' : '')} onClick={() => setSel(k)} data-testid={'case-tab-' + x.id}>
            <span className={'pill pill--' + KIND[x.kind].tone}>{KIND[x.kind].label}</span>
            <b>{x.business}</b>
            <span className="muted">{x.tagline}</span>
          </button>
        ))}
      </div>
      <section id="case-panel" role="tabpanel" aria-labelledby={'case-tab-' + c.id} className="case card" data-testid={'case-' + c.id}>
        <div className="case__head">
          <div>
            <p className="eyebrow">Case {sel + 1} · invented business</p>
            <h2>{c.title}: {c.business}</h2>
          </div>
          <div className="case__open" role="group" aria-label="Open this case in the model">
            {c.variants.map((v, k) => (
              <button key={v.id} type="button" className={'btn ' + (k === 0 ? 'btn--primary' : '')} onClick={() => onOpen(v.inputs, c.business + ' (' + v.label.toLowerCase() + ')')} data-testid={'open-' + c.id + '-' + v.id}>
                Open: {v.label}
              </button>
            ))}
          </div>
        </div>
        <Table rows={a} />
        <div className="case__body">
          <div className="case__story">
            <Story c={c} a={a} />
          </div>
          <Real c={c} />
        </div>
        <p className="fine">Illustrative only. The business, owner and every deal number are invented for teaching. Not financial, legal or tax advice.</p>
      </section>
    </div>
  );
}
