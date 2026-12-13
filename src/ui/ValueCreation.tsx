import type { ModelResult } from '../model/types';
import { EmptyState } from './states';
import { BridgeChart } from './charts';
import { irrText, mult, pct, usd } from './format';

/** Value-creation bridge (equity in -> equity out) and the buy-and-build (add-on) view. */
export function ValueCreation({ m }: { m: ModelResult }) {
  const r = m.returns;
  const b = r.bridge;
  const invested = m.su.totalEquity + r.addOnEquityInvested;
  const gain = r.equityValue - invested;
  const share = (key: string) => {
    const it = b.find((x) => x.key === key);
    return it && gain !== 0 ? it.amount : 0;
  };
  const ops = share('organic') + share('aoGrowth');
  const multiple = share('multiple') + share('arbitrage');
  const debt = share('paydown') + share('aoPaydown') + share('cash');
  const held = m.addOns.filter((a) => a.inHold);
  const s = m.standalone;
  return (
    <div className="stack">
      <div className="card">
        <div className="card__head">
          <h3>Value-creation bridge</h3>
          <span className="muted small">
            {usd(invested)} invested → {usd(r.equityValue)} at exit ({mult(r.totalEquityMoic, 1)})
          </span>
        </div>
        <BridgeChart items={b} label="Value-creation bridge" highlight={['arbitrage']} />
        <div className="kpis kpis--mini" data-testid="vc-split">
          <div className="kpi">
            <span>EBITDA growth</span>
            <b>{usd(ops, { compact: true })}</b>
          </div>
          <div className="kpi">
            <span>Multiple (incl. arbitrage)</span>
            <b>{usd(multiple, { compact: true })}</b>
          </div>
          <div className="kpi">
            <span>Debt paydown & cash</span>
            <b>{usd(debt, { compact: true })}</b>
          </div>
        </div>
        <p className="explain small">
          Platform EBITDA growth is valued at the entry multiple ({mult(m.priceToEbitda, 1)}); the change to the exit multiple ({mult(m.effExitMultiple, 1)}) is shown separately. Add-on
          multiple arbitrage is (exit multiple − purchase multiple) × the EBITDA bought. The steps add up exactly to exit equity; the Excel export has the same bridge as live formulas.
        </p>
      </div>

      {m.addOns.length === 0 ? (
        <EmptyState icon="chart" title="No add-on acquisitions yet">
          Open “Add-on acquisitions” in the inputs (Pro mode) to add up to three tuck-ins with their own multiple, debt and synergies, and see pro forma DSCR, leverage and returns.
        </EmptyState>
      ) : (
        <>
          <div className="card">
            <div className="card__head">
              <h3>Add-ons</h3>
            </div>
            <div className="scroll-x" tabIndex={0} role="region" aria-label="Add-on table">
              <table className="tbl" data-testid="addon-table">
                <thead>
                  <tr>
                    <th scope="col">Add-on</th>
                    <th scope="col" className="num">Year</th>
                    <th scope="col" className="num">Multiple</th>
                    <th scope="col" className="num">Price</th>
                    <th scope="col" className="num">Term debt</th>
                    <th scope="col" className="num">New equity</th>
                    <th scope="col" className="num">Exit EBITDA</th>
                    <th scope="col" className="num">Multiple arbitrage</th>
                  </tr>
                </thead>
                <tbody>
                  {m.addOns.map((a, k) => (
                    <tr key={k} className={a.inHold ? '' : 'muted'}>
                      <th scope="row">{a.name || 'Add-on ' + (k + 1)}{!a.inHold && ' (after exit)'}</th>
                      <td className="num">{a.year}</td>
                      <td className="num">{mult(a.multiple, 1)}</td>
                      <td className="num">{usd(a.price)}</td>
                      <td className="num">{usd(a.debt)}</td>
                      <td className="num">{usd(a.equity)}</td>
                      <td className="num">{a.inHold ? usd(a.exitEbitda) : '–'}</td>
                      <td className={'num' + (a.arbitrage < 0 ? ' bad' : '')}>{a.inHold ? usd(a.arbitrage) : '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="card">
            <div className="card__head">
              <h3>Pro forma coverage and leverage</h3>
            </div>
            <div className="scroll-x" tabIndex={0} role="region" aria-label="Pro forma table">
              <table className="tbl tbl--grid" data-testid="proforma-table">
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
                  <tr>
                    <th scope="row">Platform EBITDA</th>
                    {m.years.map((y) => <td key={y.year} className="num">{usd(y.platformEbitda, { compact: true })}</td>)}
                  </tr>
                  <tr>
                    <th scope="row">Add-on EBITDA + synergies</th>
                    {m.years.map((y) => <td key={y.year} className="num">{usd(y.addOnEbitda + y.synergies, { compact: true })}</td>)}
                  </tr>
                  <tr className="strong">
                    <th scope="row">DSCR</th>
                    {m.years.map((y) => <td key={y.year} className={'num' + (y.dscr !== null && y.dscr < 1.25 ? ' bad' : '')}>{mult(y.dscr)}</td>)}
                  </tr>
                  <tr>
                    <th scope="row">Senior leverage</th>
                    {m.years.map((y) => <td key={y.year} className={'num' + ((y.seniorLeverage ?? 0) > 4 ? ' bad' : '')}>{mult(y.seniorLeverage, 1)}</td>)}
                  </tr>
                  <tr>
                    <th scope="row">Total leverage</th>
                    {m.years.map((y) => <td key={y.year} className="num">{mult(y.totalLeverage, 1)}</td>)}
                  </tr>
                  <tr>
                    <th scope="row">New equity called</th>
                    {m.years.map((y) => <td key={y.year} className="num">{y.addOnEquity ? usd(y.addOnEquity, { compact: true }) : ''}</td>)}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          {s && (
            <div className="card">
              <div className="card__head">
                <h3>Returns with and without the add-ons</h3>
              </div>
              <table className="tbl" data-testid="addon-returns">
                <thead>
                  <tr>
                    <th scope="col"></th>
                    <th scope="col" className="num">Platform only</th>
                    <th scope="col" className="num">With add-ons</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">{m.inputs.mode === 'search_fund' ? 'Investor' : 'Buyer'} IRR</th>
                    <td className="num">{irrText(s.headlineIrr)}</td>
                    <td className="num">{irrText(m.headlineIrr)}</td>
                  </tr>
                  <tr>
                    <th scope="row">MOIC</th>
                    <td className="num">{mult(s.headlineMoic, 1)}</td>
                    <td className="num">{mult(m.headlineMoic, 1)}</td>
                  </tr>
                  <tr>
                    <th scope="row">Equity value at exit</th>
                    <td className="num">{usd(s.equityValue)}</td>
                    <td className="num">{usd(r.equityValue)}</td>
                  </tr>
                  <tr>
                    <th scope="row">Minimum DSCR</th>
                    <td className="num">{mult(s.minDscr)}</td>
                    <td className="num">{mult(m.minDscr)}</td>
                  </tr>
                </tbody>
              </table>
              <p className="explain small">
                {held.length} add-on{held.length === 1 ? '' : 's'} within the hold add {usd(r.addOnEquityInvested)} of new equity
                {m.inputs.mode === 'search_fund' ? ', split between investors and the searcher like the equity at close, and earning the same ' + pct(m.inputs.prefRate, 0) + ' preference' : ''}. Add-on
                prices are amortized for tax over 15 years (asset deals assumed); each term loan is a level annual payment.
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
