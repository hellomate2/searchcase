import { Risk } from './Risk';
import { ValueCreation } from './ValueCreation';
import { prefetchIndustry } from './prefetch';
import { startTransition, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { redFlags, type Flag } from '../model/flags';
import { SBA } from '../model/sba';
import { growthVsMargin, priceVsRate, purchaseVsExit, type Grid } from '../model/sensitivity';
import { runModel } from '../model/model';
import { SCENARIOS } from '../model/scenarios';
import { maxPriceForDscr, maxPriceForIrr } from '../model/solver';
import type { Scenario } from '../model/types';
import type { ModelResult } from '../model/types';
import { CapStack, CoverageChart, DebtChart, ExitBridge } from './charts';
import { irrText, mult, pct, usd } from './format';

const TABS = ['Overview', 'Projections', 'Debt', 'Returns', 'Value creation', 'Sensitivity', 'Risk', 'Industry data', 'Red flags', 'Diligence'] as const;
type Tab = (typeof TABS)[number];

/** Five top-level groups; groups with more than one view show a second row of sub-tabs. */
export const TAB_GROUPS: { id: string; label: string; tabs: { tab: Tab; label: string }[] }[] = [
  { id: 'overview', label: 'Overview', tabs: [{ tab: 'Overview', label: 'Overview' }] },
  { id: 'cash', label: 'Cash flow', tabs: [{ tab: 'Projections', label: 'Projections' }, { tab: 'Debt', label: 'Debt' }] },
  { id: 'returns', label: 'Returns', tabs: [{ tab: 'Returns', label: 'Returns' }, { tab: 'Value creation', label: 'Value creation' }, { tab: 'Sensitivity', label: 'Sensitivity' }] },
  { id: 'risk', label: 'Risk', tabs: [{ tab: 'Red flags', label: 'Red flags' }, { tab: 'Risk', label: 'Simulation' }, { tab: 'Industry data', label: 'Industry data' }] },
  { id: 'diligence', label: 'Diligence', tabs: [{ tab: 'Diligence', label: 'Checklist' }] },
];
const groupOf = (t: Tab) => TAB_GROUPS.find((g) => g.tabs.some((x) => x.tab === t))!;

export function Results({ m, flags, diligence, industry }: { m: ModelResult; flags: Flag[]; diligence?: ReactNode; industry?: ReactNode }) {
  const [tab, setTab] = useState<Tab>('Overview');
  const [lastInGroup, setLastInGroup] = useState<Record<string, Tab>>({});
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const subRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const nIssues = flags.filter((f) => f.severity === 'high' || f.severity === 'medium').length;
  const group = groupOf(tab);
  const gi = TAB_GROUPS.indexOf(group);
  const go = (t: Tab) => {
    setLastInGroup((p) => ({ ...p, [groupOf(t).id]: t }));
    startTransition(() => setTab(t));
  };
  const goGroup = (k: number) => {
    const g = TAB_GROUPS[k];
    go(lastInGroup[g.id] ?? g.tabs[0].tab);
  };
  const keyNav = (e: KeyboardEvent, k: number, n: number, act: (j: number) => void, rs: (HTMLButtonElement | null)[]) => {
    let j = k;
    if (e.key === 'ArrowRight') j = (k + 1) % n;
    else if (e.key === 'ArrowLeft') j = (k - 1 + n) % n;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = n - 1;
    else return;
    e.preventDefault();
    act(j);
    rs[j]?.focus();
  };
  const ti = TABS.indexOf(tab);
  return (
    <section className="results" aria-label="Model results">
      <div className="tabs" role="tablist" aria-label="Result views">
        {TAB_GROUPS.map((g, k) => {
          const on = g === group;
          const single = g.tabs.length === 1;
          const isRisk = g.id === 'risk';
          return (
            <button
              key={g.id}
              ref={(el) => {
                refs.current[k] = el;
              }}
              role="tab"
              id={'tab-g-' + g.id}
              aria-selected={on}
              aria-controls={single ? 'panel-' + ti : 'subtabs-' + g.id}
              tabIndex={on ? 0 : -1}
              className={on ? 'is-on' : ''}
              onClick={() => goGroup(k)}
              onKeyDown={(e) => keyNav(e, k, TAB_GROUPS.length, goGroup, refs.current)}
              onPointerEnter={isRisk ? prefetchIndustry : undefined}
            >
              {g.label}
              {isRisk && nIssues > 0 && <span className="badge" aria-label={nIssues + ' red flags'}>{nIssues}</span>}
            </button>
          );
        })}
      </div>
      {group.tabs.length > 1 && (
        <div className="subtabs-row" role="tablist" aria-label={group.label + ' views'} id={'subtabs-' + group.id}>
          {group.tabs.map((x, k) => (
            <button
              key={x.tab}
              ref={(el) => {
                subRefs.current[k] = el;
              }}
              role="tab"
              id={'tab-' + TABS.indexOf(x.tab)}
              aria-selected={tab === x.tab}
              aria-controls={'panel-' + TABS.indexOf(x.tab)}
              tabIndex={tab === x.tab ? 0 : -1}
              className={tab === x.tab ? 'is-on' : ''}
              onClick={() => go(x.tab)}
              onKeyDown={(e) => keyNav(e, k, group.tabs.length, (j) => go(group.tabs[j].tab), subRefs.current)}
              onPointerEnter={x.tab === 'Industry data' ? prefetchIndustry : undefined}
              onFocus={x.tab === 'Industry data' ? prefetchIndustry : undefined}
            >
              {x.label}
              {x.tab === 'Red flags' && nIssues > 0 && <span className="badge">{nIssues}</span>}
            </button>
          ))}
        </div>
      )}
      <div role="tabpanel" id={'panel-' + ti} aria-labelledby={group.tabs.length > 1 ? 'tab-' + ti : 'tab-g-' + group.id} className="panel" tabIndex={0} data-group={TAB_GROUPS[gi].id}>
        {tab === 'Overview' && <Overview m={m} flags={flags} onFlags={() => go('Red flags')} />}
        {tab === 'Projections' && <Projections m={m} />}
        {tab === 'Debt' && <Debt m={m} />}
        {tab === 'Returns' && <ReturnsView m={m} />}
        {tab === 'Value creation' && <ValueCreation m={m} />}
        {tab === 'Sensitivity' && <Sensitivity m={m} />}
        {tab === 'Risk' && <Risk m={m} />}
        {tab === 'Industry data' && industry}
        {tab === 'Red flags' && <FlagsView flags={flags} />}
        {tab === 'Diligence' && diligence}
      </div>
    </section>
  );
}

function Card({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="card">
      <div className="card__head">
        <h2 className="card__title">{title}</h2>
        {aside}
      </div>
      {children}
    </div>
  );
}

export function threshold(m: ModelResult) {
  return m.inputs.seniorType === 'sba' ? SBA.minDscrInitialAcquisition : 1.25;
}

function Overview({ m, flags, onFlags }: { m: ModelResult; flags: Flag[]; onFlags: () => void }) {
  const top = flags.filter((f) => f.severity !== 'pass').slice(0, 4);
  const y1 = m.years[0];
  const cushion = y1 && y1.debtService > 0 && m.adjEbitda > 0 ? 1 - y1.debtService / m.adjEbitda : null;
  return (
    <div className="stack">
      <div className="two">
        <Card title="Sources & uses">
          <table className="tbl tbl--su">
            <thead>
              <tr>
                <th scope="col">Uses</th>
                <th scope="col" className="num">$</th>
              </tr>
            </thead>
            <tbody>
              {m.su.uses.filter((u) => u.amount > 0.5).map((u) => (
                <tr key={u.label}>
                  <td>{u.label}</td>
                  <td className="num">{usd(u.amount)}</td>
                </tr>
              ))}
              <tr className="total">
                <td>Total uses</td>
                <td className="num">{usd(m.su.totalUses)}</td>
              </tr>
            </tbody>
            <thead>
              <tr>
                <th scope="col">Sources</th>
                <th scope="col" className="num">% of total</th>
              </tr>
            </thead>
            <tbody>
              {m.su.sources.filter((u) => u.amount > 0.5).map((u) => (
                <tr key={u.label}>
                  <td>{u.label}</td>
                  <td className="num">
                    {usd(u.amount)} <span className="muted">{pct(u.amount / m.su.totalSources, 0)}</span>
                  </td>
                </tr>
              ))}
              <tr className="total">
                <td>Total sources</td>
                <td className="num">{usd(m.su.totalSources)}</td>
              </tr>
            </tbody>
          </table>
          <CapStack m={m} />
        </Card>
        <Card title="Can the business carry the debt?">
          <CoverageChart m={m} threshold={threshold(m)} />
          <p className="explain">
            {cushion !== null ? (
              <>
                Year-1 debt service is <b>{usd(y1.debtService)}</b>. EBITDA could fall <b>{pct(Math.max(0, cushion), 0)}</b> from today's level before the business stops covering its loan payments.
              </>
            ) : m.adjEbitda <= 0 ? (
              <>Adjusted EBITDA is negative, so there is nothing to cover debt service with.</>
            ) : (
              <>No debt service in year 1.</>
            )}
          </p>
        </Card>
      </div>
      <div className="walkaway">
        <PriceCheck m={m} />
      </div>
      <Card
        title="What to worry about"
        aside={
          <button type="button" className="link-btn" onClick={onFlags}>
            See all {flags.length} checks →
          </button>
        }
      >
        {top.length === 0 ? <p className="explain">No issues flagged. Still verify the numbers in diligence.</p> : <FlagList flags={top} />}
      </Card>
    </div>
  );
}

function PriceCheck({ m }: { m: ModelResult }) {
  const i = m.inputs;
  const th = threshold(m);
  const irrTarget = i.mode === 'search_fund' ? 0.25 : 0.3;
  const { dscr, irrP } = useMemo(() => ({ dscr: maxPriceForDscr(i, th), irrP: maxPriceForIrr(i, irrTarget) }), [i, th, irrTarget]);
  const cell = (label: string, s: typeof dscr, note: string) => (
    <div>
      <span>{label}</span>
      <b className={s.price === null ? 'over' : s.price < i.purchasePrice ? 'over' : 'under'}>{s.price === null ? 'None' : (s.atCeiling ? '≥ ' : '') + usd(s.price)}</b>
      <em>
        {s.price === null
          ? 'No price works on these terms'
          : s.atCeiling && i.seniorType === 'sba'
            ? 'No real ceiling: once the 7(a) hits its $5M cap, extra price is paid with equity, so DSCR stops falling'
            : mult(s.multiple) + ' adj. EBITDA · ' + note}
      </em>
    </div>
  );
  return (
    <Card title="Walk-away price">
      <div className="pricecheck">
        <div>
          <span>Your offer</span>
          <b>{usd(i.purchasePrice)}</b>
          <em>
            {mult(m.priceToEbitda)} adj. EBITDA{i.askingPrice > 0 ? ' · ask ' + usd(i.askingPrice, { compact: true }) : ''}
          </em>
        </div>
        {cell('Max price at ' + th.toFixed(2) + 'x DSCR', dscr, 'what a lender will support')}
        {cell('Max price for a ' + pct(irrTarget, 0) + ' ' + (i.mode === 'search_fund' ? 'investor' : 'buyer') + ' IRR', irrP, 'same structure & exit')}
      </div>
      <p className="explain">Each figure re-solves the whole model (loan size, SBA fee, taxes and waterfall) while holding your financing percentages fixed. Red means your offer is above that price.</p>
    </Card>
  );
}

function ScenarioCompare({ m }: { m: ModelResult }) {
  const rows = useMemo(
    () => (Object.keys(SCENARIOS) as Scenario[]).map((k) => ({ k, r: runModel({ ...m.inputs, scenario: k }) })),
    [m.inputs],
  );
  return (
    <Card title="Scenarios side by side">
      <div className="scroll-x" tabIndex={0} role="region" aria-label="Scenario comparison">
        <table className="tbl">
          <thead>
            <tr>
              <th scope="col">Scenario</th>
              <th scope="col" className="num">Growth</th>
              <th scope="col" className="num">Exit mult.</th>
              <th scope="col" className="num">Min DSCR</th>
              <th scope="col" className="num">Equity at exit</th>
              <th scope="col" className="num">{m.inputs.mode === 'search_fund' ? 'Investor' : 'Buyer'} IRR</th>
              <th scope="col" className="num">MOIC</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ k, r }) => (
              <tr key={k} className={k === m.inputs.scenario ? 'strong' : ''}>
                <th scope="row">{SCENARIOS[k].label}</th>
                <td className="num">{pct(r.effGrowth)}</td>
                <td className="num">{mult(r.effExitMultiple, 1)}</td>
                <td className={'num' + (r.minDscr !== null && r.minDscr < threshold(r) ? ' bad' : '')}>{mult(r.minDscr)}</td>
                <td className="num">{usd(r.returns.equityValue)}</td>
                <td className="num">{irrText(r.headlineIrr)}</td>
                <td className="num">{mult(r.headlineMoic, 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="explain">
        Upside adds {pct(SCENARIOS.up.growth, 0)} growth, +{(SCENARIOS.up.margin * 100).toFixed(1)} pts margin per year and +{SCENARIOS.up.exit.toFixed(1)}x on exit. Downside takes{' '}
        {pct(-SCENARIOS.down.growth, 0)} off growth, {(-SCENARIOS.down.margin * 100).toFixed(1)} pts of margin per year and {(-SCENARIOS.down.exit).toFixed(1)}x off the exit multiple.
      </p>
    </Card>
  );
}

function Projections({ m }: { m: ModelResult }) {
  const rows: { label: string; get: (k: number) => number | null; fmt?: 'usd' | 'pct' | 'mult' | 'lev'; strong?: boolean; sub?: boolean }[] = [
    { label: 'Revenue', get: (k) => m.years[k].revenue, strong: true },
    { label: 'Growth', get: (k) => (k === 0 ? m.years[0].revenue / m.inputs.revenue - 1 : m.years[k].revenue / m.years[k - 1].revenue - 1), fmt: 'pct', sub: true },
    { label: 'Adj. EBITDA', get: (k) => m.years[k].ebitda, strong: true },
    ...(m.addOns.length
      ? [
          { label: '  of which add-ons', get: (k: number) => m.years[k].addOnEbitda, sub: true },
          { label: '  of which synergies', get: (k: number) => m.years[k].synergies, sub: true },
        ]
      : []),
    { label: 'Margin', get: (k) => m.years[k].margin, fmt: 'pct', sub: true },
    { label: 'Capex', get: (k) => -m.years[k].capex },
    { label: 'Increase in NWC', get: (k) => -m.years[k].nwcChange },
    { label: 'Cash taxes', get: (k) => -m.years[k].taxes },
    { label: 'Senior interest', get: (k) => -m.years[k].seniorInterest },
    { label: 'Senior principal', get: (k) => -m.years[k].seniorPrincipal },
    { label: 'Seller note payments', get: (k) => -m.years[k].sellerPayment },
    ...(m.addOns.length ? [{ label: 'Add-on debt service', get: (k: number) => -(m.years[k].addOnInterest + m.years[k].addOnPrincipal) }] : []),
    { label: 'Earnout', get: (k) => -m.years[k].earnout },
    { label: 'Free cash flow to equity', get: (k) => m.years[k].fcfe, strong: true },
    { label: 'Cumulative cash', get: (k) => m.years[k].cumulativeCash },
    { label: 'DSCR', get: (k) => m.years[k].dscr, fmt: 'mult', strong: true },
    { label: 'Cash DSCR (after capex & tax)', get: (k) => m.years[k].cashDscr, fmt: 'mult' },
    { label: 'Senior leverage (x EBITDA)', get: (k) => m.years[k].seniorLeverage, fmt: 'lev' },
  ];
  const f = (v: number | null, fmt?: string) => (fmt === 'pct' ? pct(v) : fmt === 'mult' || fmt === 'lev' ? mult(v, fmt === 'lev' ? 1 : 2) : usd(v));
  return (
    <div className="stack">
      <Card title={'Projections (' + (m.inputs.scenario === 'base' ? 'base case' : m.inputs.scenario === 'up' ? 'upside' : 'downside') + ')'}>
        <div className="scroll-x" tabIndex={0} role="region" aria-label="Projection table, scrolls horizontally">
          <table className="tbl tbl--grid">
            <thead>
              <tr>
                <th scope="col">Year</th>
                <th scope="col" className="num">LTM</th>
                {m.years.map((y) => (
                  <th scope="col" key={y.year} className="num">
                    {y.year}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label} className={(r.strong ? 'strong ' : '') + (r.sub ? 'sub' : '')}>
                  <th scope="row">{r.label}</th>
                  <td className="num">{r.label === 'Revenue' ? usd(m.inputs.revenue) : r.label === 'Adj. EBITDA' ? usd(m.adjEbitda) : r.label === 'Margin' ? pct(m.baseMargin) : ''}</td>
                  {m.years.map((y, k) => {
                    const v = r.get(k);
                    const low = r.fmt === 'mult' && v !== null && v < threshold(m);
                    return (
                      <td key={y.year} className={'num' + (low ? ' bad' : '') + (v !== null && v < 0 && r.fmt !== 'mult' ? ' negv' : '')}>
                        {f(v, r.fmt)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="explain">
          Growth {pct(m.effGrowth)} / yr and margin {m.effMarginChange >= 0 ? '+' : ''}
          {(m.effMarginChange * 100).toFixed(2)} pts / yr{m.inputs.scenario !== 'base' ? ' (scenario overlay applied)' : ''}. Taxes are {pct(m.inputs.taxRate, 0)} of
          EBITDA minus depreciation, §197 amortization of {usd(m.years[0]?.amort197)} / yr, and interest, with losses carried forward. Cash is retained in the
          business and counted at exit.
        </p>
      </Card>
    </div>
  );
}

function Debt({ m }: { m: ModelResult }) {
  const s = m.sba;
  return (
    <div className="stack">
      <div className="two">
        <Card title={m.inputs.seniorType === 'sba' ? 'SBA 7(a) loan' : 'Senior term loan'}>
          <dl className="kv">
            <dt>Loan amount</dt>
            <dd>{usd(m.su.seniorLoan)}</dd>
            <dt>Interest rate</dt>
            <dd>
              {pct(m.seniorRate, 2)}
              {s ? ' (Prime ' + pct(m.inputs.primeRate, 2) + ' + ' + pct(m.inputs.sbaSpread, 2) + ')' : ''}
            </dd>
            <dt>Term</dt>
            <dd>{m.inputs.seniorType === 'sba' ? '10 years, fully amortizing' : m.inputs.conventionalAmortYears + '-year amortization'}</dd>
            <dt>Annual payment</dt>
            <dd>{usd(m.seniorAnnualDebtService)}</dd>
            {s && (
              <>
                <dt>SBA rate cap</dt>
                <dd className={m.inputs.sbaSpread > s.maxSpread + 1e-9 ? 'bad' : ''}>Prime + {pct(s.maxSpread, 1)}</dd>
                <dt>SBA guaranty</dt>
                <dd>
                  {pct(s.guarantyPct, 0)} = {usd(s.guaranteedPortion)}
                </dd>
                <dt>Upfront guaranty fee</dt>
                <dd>
                  {usd(m.su.seniorFee)} {m.inputs.financeGuarantyFee ? '(financed)' : '(paid in cash)'}
                </dd>
                <dt>Equity injection</dt>
                <dd className={s.injectionOk ? 'good' : 'bad'}>
                  {usd(s.cashInjection)} cash{s.standbyCredit > 0 ? ' + ' + usd(s.standbyCredit) + ' standby note' : ''} vs. {usd(s.requiredInjection)} required {s.injectionOk ? '✓' : '✗'}
                </dd>
              </>
            )}
            {!s && (
              <>
                <dt>Origination fee</dt>
                <dd>{usd(m.su.seniorFee)}</dd>
              </>
            )}
          </dl>
        </Card>
        <Card title="Seller note">
          <dl className="kv">
            <dt>Amount</dt>
            <dd>{usd(m.su.sellerNote)}</dd>
            <dt>Rate</dt>
            <dd>{pct(m.inputs.sellerNoteRate, 2)}</dd>
            <dt>Standby</dt>
            <dd>
              {m.inputs.sellerNoteStandbyYears} yrs{s?.sellerNoteFullStandby ? ' (full standby; counts as equity)' : ''}
              {m.inputs.sellerNoteAccrues ? ', interest accrues' : ', no interest during standby'}
            </dd>
            <dt>Then amortizes</dt>
            <dd>{m.inputs.sellerNoteTermYears} yrs</dd>
            <dt>Balance at exit</dt>
            <dd>{usd(m.returns.sellerPayoff)}</dd>
          </dl>
        </Card>
      </div>
      <Card title="Debt paydown">
        <DebtChart m={m} />
      </Card>
      <Card title="Annual debt schedule">
        <div className="scroll-x" tabIndex={0} role="region" aria-label="Debt schedule, scrolls horizontally">
          <table className="tbl tbl--grid">
            <thead>
              <tr>
                <th scope="col">Year</th>
                {m.years.map((y) => (
                  <th scope="col" key={y.year} className="num">
                    {y.year}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ['Senior interest', (k: number) => m.years[k].seniorInterest],
                  ['Senior principal', (k: number) => m.years[k].seniorPrincipal],
                  ['Senior balance', (k: number) => m.years[k].seniorBalance],
                  ['Seller interest', (k: number) => m.years[k].sellerInterest],
                  ['Seller payment', (k: number) => m.years[k].sellerPayment],
                  ['Seller balance', (k: number) => m.years[k].sellerBalance],
                  ['Total debt service', (k: number) => m.years[k].debtService],
                ] as const
              ).map(([label, g]) => (
                <tr key={label} className={label.includes('Total') ? 'strong' : ''}>
                  <th scope="row">{label}</th>
                  {m.years.map((y, k) => (
                    <td key={y.year} className="num">
                      {usd(g(k))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function ReturnsView({ m }: { m: ModelResult }) {
  const r = m.returns;
  const sf = m.inputs.mode === 'search_fund';
  return (
    <div className="stack">
      <div className="two">
        <Card title={'Exit in year ' + r.exitYear + ' at ' + mult(m.effExitMultiple) + ' EBITDA'}>
          <ExitBridge m={m} />
        </Card>
        <Card title="Who gets what">
          <table className="tbl">
            <thead>
              <tr>
                <th scope="col"></th>
                <th scope="col" className="num">Invested</th>
                <th scope="col" className="num">Proceeds</th>
                <th scope="col" className="num">MOIC</th>
                <th scope="col" className="num">IRR</th>
              </tr>
            </thead>
            <tbody>
              {(r.investorInvested > 0 || sf) && (
                <tr>
                  <th scope="row">{sf ? 'Investors' : 'Outside investors'}</th>
                  <td className="num">{usd(r.investorInvested)}</td>
                  <td className="num">{usd(r.investorProceeds)}</td>
                  <td className="num">{mult(r.investorMoic)}</td>
                  <td className="num">{irrText(r.investorIrr, r.investorInvested > 0)}</td>
                </tr>
              )}
              <tr>
                <th scope="row">{sf ? 'Searcher' : 'You (buyer)'}</th>
                <td className="num">{usd(r.searcherInvested)}</td>
                <td className="num">{usd(r.searcherProceeds)}</td>
                <td className="num">{r.searcherInvested > 0 ? mult(r.searcherMoic) : 'n/a'}</td>
                <td className="num">{irrText(r.searcherIrr, r.searcherInvested > 0)}</td>
              </tr>
              <tr className="total">
                <th scope="row">All deal equity{sf ? ' (excl. search capital)' : ''}</th>
                <td className="num">{usd(m.su.totalEquity)}</td>
                <td className="num">{usd(r.equityValue)}</td>
                <td className="num">{mult(r.totalEquityMoic)}</td>
                <td className="num">{irrText(r.totalEquityIrr, m.su.totalEquity > 0)}</td>
              </tr>
            </tbody>
          </table>
          {sf ? (
            <div className="explain">
              <p>
                Investors put in {usd(m.inputs.searchCapital)} of search capital {m.inputs.searchYears} years before close; it converts at a {mult(m.inputs.stepUp, 1)} step-up, so
                they're credited {usd(m.inputs.searchCapital * m.inputs.stepUp)} in the deal. Investor capital earns a {pct(m.inputs.prefRate, 0)} compounding preference.
              </p>
              <p>
                Searcher common equity: <b>{pct(r.searcherPct, 1)}</b> of the upside after the preference, out of a {pct(m.inputs.searcherMaxPct, 0)} max. That's 1/3 vested at close, 1/3 time-vested over {m.inputs.vestYears} years
                ({pct(Math.min(r.exitYear / Math.max(1, m.inputs.vestYears), 1), 0)} vested by exit), and 1/3 performance-vested between {pct(m.inputs.irrHurdleLow, 0)} and {pct(m.inputs.irrHurdleHigh, 0)} investor IRR
                ({pct(r.performanceVest, 0)} vested at {irrText(r.investorIrrPrePerformance)} pre-dilution IRR).
              </p>
            </div>
          ) : (
            <p className="explain">
              {r.investorInvested > 0
                ? 'Investors get their capital back plus a ' + pct(m.inputs.prefRate, 0) + ' compounding preference first. After that you take ' + pct(m.inputs.searcherCommonPct, 0) + ' of the upside, and the rest is split pro rata with the capital each side put in.'
                : 'You own 100%. Cash flow is retained in the business, and all equity value goes to you at exit.'}{' '}
              Your salary of {usd(m.inputs.operatorSalary)} / yr is already in EBITDA and is not part of these returns.
            </p>
          )}
        </Card>
      </div>
      <ScenarioCompare m={m} />
    </div>
  );
}

function heat(v: number | null, metric: 'irr' | 'dscr', th: number) {
  if (v === null) return 'h-none';
  if (metric === 'dscr') return v < 1 ? 'h-bad' : v < th ? 'h-warn' : v < 1.5 ? 'h-ok' : 'h-good';
  return v < 0.1 ? 'h-bad' : v < 0.2 ? 'h-warn' : v < 0.3 ? 'h-ok' : 'h-good';
}

function GridTable({ g, th }: { g: Grid; th: number }) {
  const colFmt = (v: number) => (g.colLabel.includes('multiple') ? mult(v, 1) : g.colLabel.includes('pts') ? (v >= 0 ? '+' : '') + (v * 100).toFixed(2) : pct(v, 2));
  const rowFmt = (v: number) => (g.rowLabel.includes('Purchase') ? mult(v, 2) : pct(v, 0));
  return (
    <Card title={g.title}>
      <div className="scroll-x" tabIndex={0} role="region" aria-label={g.title}>
        <table className="tbl heat">
          <caption className="sr-only">
            {g.title}. Rows: {g.rowLabel}. Columns: {g.colLabel}.
          </caption>
          <thead>
            <tr>
              <th scope="col" className="corner">
                <span>{g.rowLabel} ↓</span>
                <span>{g.colLabel} →</span>
              </th>
              {g.cols.map((c) => (
                <th key={c} scope="col" className="num">
                  {colFmt(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {g.rows.map((rv, ri) => (
              <tr key={rv}>
                <th scope="row" className="num">
                  {rowFmt(rv)}
                </th>
                {g.values[ri].map((v, ci) => (
                  <td key={ci} className={'num ' + heat(v, g.metric, th) + (ri === g.baseRow && ci === g.baseCol ? ' is-base' : '')}>
                    {g.metric === 'irr' ? (v === null ? 'loss' : pct(v, 0)) : v === null ? '–' : mult(v)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function Sensitivity({ m }: { m: ModelResult }) {
  const grids = useMemo(() => [purchaseVsExit(m.inputs, m), growthVsMargin(m.inputs), priceVsRate(m.inputs, m)].filter(Boolean) as Grid[], [m]);
  return (
    <div className="stack">
      <p className="explain">
        {m.inputs.mode === 'search_fund' ? 'Investor IRR' : 'Buyer IRR'} across assumptions. The outlined cell is your current case. Each cell reruns the full model (financing, taxes and
        waterfall included).
      </p>
      {grids.length < 3 && <p className="note note--warn">Purchase-multiple tables need positive adjusted EBITDA.</p>}
      <div className="grids">
        {grids.map((g) => (
          <GridTable key={g.title} g={g} th={threshold(m)} />
        ))}
      </div>
    </div>
  );
}

const SEV_LABEL: Record<string, string> = { high: 'High risk', medium: 'Watch', low: 'Note', pass: 'Looks OK' };

export function FlagList({ flags }: { flags: Flag[] }) {
  return (
    <ul className="flags">
      {flags.map((f) => (
        <li key={f.id + f.title} className={'flag flag--' + f.severity}>
          <span className="flag__sev">{SEV_LABEL[f.severity]}</span>
          <div>
            <div className="flag__title">{f.title}</div>
            <p className="flag__detail">{f.detail}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function FlagsView({ flags }: { flags: Flag[] }) {
  return (
    <div className="stack">
      <p className="explain">Plain-English checks a lender or investor will run. Rules marked SBA come from SOP 50 10 8.1. The other thresholds are common rules of thumb, not law.</p>
      <FlagList flags={flags} />
    </div>
  );
}

export { redFlags };
