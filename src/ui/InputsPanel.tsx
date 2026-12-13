import { Term } from './learn';
import type { Dispatch, SetStateAction } from 'react';
import { SBA, maxSpreadOverPrime, PRIME_AS_OF, PRIME_SOURCE, DEFAULT_PRIME } from '../model/sba';

const DEFAULT_PRIME_PCT = (DEFAULT_PRIME * 100).toFixed(2) + '%';
import type { AddOn, DealInputs, ModelResult } from '../model/types';
import { MAX_ADDONS, defaultAddOn } from '../model/addons';
import { NumberField, Section, Segmented, SelectField, TextField, Toggle } from './fields';
import { mult, pct, usd } from './format';

type Setter = Dispatch<SetStateAction<DealInputs>>;

export function InputsPanel({ inputs, setInputs, model, pro = true, setPro }: { inputs: DealInputs; setInputs: Setter; model: ModelResult; pro?: boolean; setPro?: (v: boolean) => void }) {
  const set = <K extends keyof DealInputs>(k: K) => (v: DealInputs[K]) => setInputs((p) => ({ ...p, [k]: v }));
  const i = inputs;
  const isSba = i.seniorType === 'sba';
  const capSpread = maxSpreadOverPrime(model.su.seniorLoan);
  return (
    <div className="inputs">
      {setPro && (
        <div className="inputs__mode">
          <Segmented<'simple' | 'pro'>
            label="Input detail"
            value={pro ? 'pro' : 'simple'}
            onChange={(v) => setPro(v === 'pro')}
            options={[
              { value: 'simple', label: 'Simple' },
              { value: 'pro', label: 'Pro' },
            ]}
          />
          <p className="inputs__mode-hint">{pro ? 'Every assumption: fees, standby, taxes, add-ons, vesting, diligence.' : 'The inputs that move the answer most. Switch to Pro for fees, standby, taxes and add-ons.'}</p>
        </div>
      )}
      <Section title="Business & listing" defaultOpen>
        <TextField label="Deal name" value={i.name} onChange={set('name')} />
        <div className="grid2">
          <TextField label="Industry" value={i.industry} onChange={set('industry')} placeholder="e.g. HVAC" />
          <TextField label="Location" value={i.location} onChange={set('location')} placeholder="City, State" />
        </div>
        <div className="grid2">
          <NumberField label="Asking price" value={i.askingPrice} onChange={set('askingPrice')} min={0} />
          <NumberField label="Revenue (last FY)" value={i.revenue} onChange={set('revenue')} min={0} />
        </div>
        <NumberField
          label="Reported earnings before addbacks" term="sde"
          value={i.reportedEarnings}
          onChange={set('reportedEarnings')}
          step={5000}
          hint="Pre-tax profit before interest, D&A and owner adjustments (the seller's EBITDA)."
        />
        <fieldset className="addbacks">
          <legend>
            Addbacks <Term k="addbacks" inline />
          </legend>
          {i.addbacks.map((a, k) => (
            <div className="addback" key={k}>
              <input
                aria-label={'Addback ' + (k + 1) + ' description'}
                value={a.label}
                onChange={(e) => setInputs((p) => ({ ...p, addbacks: p.addbacks.map((x, j) => (j === k ? { ...x, label: e.target.value } : x)) }))}
              />
              <div className="field__box addback__amt">
                <span className="field__affix" aria-hidden="true">$</span>
                <input
                  aria-label={'Addback ' + (k + 1) + ' amount'}
                  inputMode="decimal"
                  value={a.amount ? Math.round(a.amount).toLocaleString('en-US') : ''}
                  onChange={(e) => {
                    const n = Number(e.target.value.replace(/[$,\s]/g, ''));
                    if (Number.isFinite(n)) setInputs((p) => ({ ...p, addbacks: p.addbacks.map((x, j) => (j === k ? { ...x, amount: n } : x)) }));
                  }}
                />
              </div>
              <button type="button" className="icon-btn" aria-label={'Remove addback ' + (a.label || k + 1)} onClick={() => setInputs((p) => ({ ...p, addbacks: p.addbacks.filter((_, j) => j !== k) }))}>
                ×
              </button>
            </div>
          ))}
          <button type="button" className="link-btn" onClick={() => setInputs((p) => ({ ...p, addbacks: [...p.addbacks, { label: 'New addback', amount: 0 }] }))}>
            + Add addback
          </button>
        </fieldset>
{pro && (<>
        <NumberField
          label="QoE haircut on addbacks" term="qoe"
          kind="pct"
          value={i.addbackHaircut}
          onChange={set('addbackHaircut')}
          min={0}
          max={1}
          step={0.05}
          hint="Stress test: the share of the seller's addbacks you expect a quality-of-earnings review to throw out."
        />
</>)}
        <NumberField
          label="Market salary for whoever runs it" term="ebitda"
          value={i.operatorSalary}
          onChange={set('operatorSalary')}
          min={0}
          step={5000}
          hint="SDE assumes the owner works for free. Subtract a real salary (yours or a GM's) to get EBITDA."
        />
        <dl className="readout">
          <div>
            <dt>SDE</dt>
            <dd>{usd(model.sde)}</dd>
          </div>
          <div>
            <dt>Adj. EBITDA</dt>
            <dd className={model.adjEbitda <= 0 ? 'neg' : ''}>{usd(model.adjEbitda)}</dd>
          </div>
          <div>
            <dt>Margin</dt>
            <dd>{pct(model.baseMargin)}</dd>
          </div>
        </dl>
      </Section>

      <Section title="Offer & closing">
        <NumberField label="Purchase price (your offer)" term="walkaway" value={i.purchasePrice} onChange={set('purchasePrice')} min={0} hint={<>{mult(model.priceToSde)} SDE · {mult(model.priceToEbitda)} adj. EBITDA{i.askingPrice > 0 ? ' · ' + pct(i.purchasePrice / i.askingPrice - 1, 0) + ' vs. ask' : ''}</>} />
        <div className={pro ? 'grid2' : ''}>
          <NumberField label="Working capital at close" value={i.workingCapital} onChange={set('workingCapital')} min={0} step={5000} />
          <NumberField label="Closing costs" value={i.closingCosts} onChange={set('closingCosts')} min={0} step={5000} hint="Legal, QoE, appraisal" />
{pro && (<>
          <NumberField label="NWC true-up at close" value={i.nwcTrueUp} onChange={set('nwcTrueUp')} step={5000} hint="Closing NWC − peg (Financials tab)" />
          <NumberField label="Seller consulting fees" value={i.consultingTotal} onChange={set('consultingTotal')} min={0} step={5000} hint={'Over ' + i.consultingMonths + ' mo (Structure tab)'} />
</>)}
        </div>
      </Section>

      <Section title="Financing">
        <Segmented
          label="Senior debt" term="sba"
          value={i.seniorType}
          onChange={set('seniorType')}
          options={[
            { value: 'sba', label: 'SBA 7(a)' },
            { value: 'conventional', label: 'Conventional' },
          ]}
        />
        {isSba ? (
          <>
            <div className={pro ? 'grid2' : ''}>
              <NumberField label="Prime rate" kind="pct" value={i.primeRate} onChange={set('primeRate')} min={0} max={0.25} step={0.0025} hint={'Default ' + (DEFAULT_PRIME_PCT) + ' as of ' + PRIME_AS_OF + ' · ' + PRIME_SOURCE} />
{pro && (
              <NumberField
                label="Spread over Prime"
                kind="pct"
                value={i.sbaSpread}
                onChange={set('sbaSpread')}
                min={0}
                max={0.1}
                step={0.0025}
                hint={'SBA cap at this size: +' + (capSpread * 100).toFixed(1) + '%'}
                warn={i.sbaSpread > capSpread + 1e-9 ? 'Above the SBA cap of Prime + ' + (capSpread * 100).toFixed(1) + '%' : null}
              />
)}
            </div>
{pro && (<>
            <Toggle label="Finance the SBA guaranty fee into the loan" term="fee" checked={i.financeGuarantyFee} onChange={set('financeGuarantyFee')} />
            <Toggle label="Fee exemption (manufacturer, food supply chain or rural; loans ≤ $700k)" checked={i.guarantyFeeExempt} onChange={set('guarantyFeeExempt')} />
</>)}
            <dl className="readout">
              <div>
                <dt>7(a) loan</dt>
                <dd>{usd(model.su.seniorLoan)}</dd>
              </div>
              <div>
                <dt>Rate</dt>
                <dd>{pct(model.seniorRate, 2)}</dd>
              </div>
              <div>
                <dt>Guaranty fee</dt>
                <dd>{usd(model.su.seniorFee)}</dd>
              </div>
            </dl>
            <p className="note">10-year, fully amortizing, monthly payments. Change-of-ownership loans can't amortize longer than 10 years unless real estate is included.</p>
          </>
        ) : (
          <>
            <div className="grid2">
              <NumberField label="Interest rate" kind="pct" value={i.conventionalRate} onChange={set('conventionalRate')} min={0} max={0.3} step={0.0025} />
              <NumberField label="Amortization" kind="int" suffix="yrs" value={i.conventionalAmortYears} onChange={set('conventionalAmortYears')} min={1} max={30} />
            </div>
{pro && <NumberField label="Origination fee" kind="pct" value={i.conventionalFeePct} onChange={set('conventionalFeePct')} min={0} max={0.2} step={0.0025} />}
          </>
        )}
        <NumberField
          label="Cash equity (% of project cost)" term="injection"
          kind="pct"
          value={i.equityPct}
          onChange={set('equityPct')}
          min={0}
          max={1}
          step={0.01}
          hint={usd(model.su.totalEquity) + ' cash at close' + (isSba ? ' · SBA minimum is 10% for an initial acquisition' : '')}
          warn={isSba && model.sba && !model.sba.injectionOk ? 'Below the SBA 10% equity injection' : null}
        />
        <div className={pro ? 'grid2' : ''}>
          <NumberField label="Seller note (% of price)" term="sellerNote" kind="pct" value={i.sellerNotePct} onChange={set('sellerNotePct')} min={0} max={1} step={0.01} hint={usd(model.su.sellerNote)} />
{pro && <NumberField label="Seller note rate" kind="pct" value={i.sellerNoteRate} onChange={set('sellerNoteRate')} min={0} max={0.3} step={0.0025} />}
        </div>
{pro && (<>
        <div className="grid2">
          <NumberField
            label="Standby (no payments)" term="standby"
            kind="int"
            suffix="yrs"
            value={i.sellerNoteStandbyYears}
            onChange={set('sellerNoteStandbyYears')}
            min={0}
            max={15}
            hint={isSba ? (i.sellerNoteStandbyYears >= 10 ? 'Full standby: counts toward SBA equity' : '10 = full standby (counts as equity)') : undefined}
          />
          <NumberField label="Then amortize over" kind="int" suffix="yrs" value={i.sellerNoteTermYears} onChange={set('sellerNoteTermYears')} min={1} max={15} />
        </div>
        <Toggle label="Interest accrues during standby" checked={i.sellerNoteAccrues} onChange={set('sellerNoteAccrues')} />
        <details className="subsection">
          <summary>Earnout {i.earnoutAmount > 0 ? '(' + usd(i.earnoutAmount, { compact: true }) + ')' : '(none)'}</summary>
          {isSba && <p className="note note--warn">SBA 7(a) loans prohibit seller earnouts (SOP 50 10 8.1, Appendix 15). Switch to conventional debt to model one.</p>}
          <NumberField label="Earnout amount" term="earnout" value={i.earnoutAmount} onChange={set('earnoutAmount')} min={0} />
          <div className="grid2">
            <NumberField label="Paid in year" kind="int" value={i.earnoutYear} onChange={set('earnoutYear')} min={1} max={10} />
            <NumberField label="If EBITDA ≥" value={i.earnoutEbitdaTarget} onChange={set('earnoutEbitdaTarget')} min={0} />
          </div>
        </details>
</>)}
      </Section>

      <Section title="Projections & exit">
        <div className="grid2">
          <NumberField label="Hold period" kind="int" suffix="yrs" value={i.holdYears} onChange={set('holdYears')} min={1} max={10} />
          <NumberField label="Revenue growth / yr" kind="pct" value={i.revenueGrowth} onChange={set('revenueGrowth')} min={-0.5} max={1} step={0.01} />
        </div>
{pro && (<>
        <div className="grid2">
          <NumberField label="Margin change / yr (pts)" kind="pct" value={i.marginChange} onChange={set('marginChange')} min={-0.1} max={0.1} step={0.0025} />
          <NumberField label="Exit multiple" term="exitMultiple" kind="mult" value={i.exitMultiple} onChange={set('exitMultiple')} min={0} max={30} hint="x exit-year EBITDA" />
        </div>
        <div className="grid2">
          <NumberField label="Capex (% revenue)" kind="pct" value={i.capexPct} onChange={set('capexPct')} min={0} max={0.5} step={0.005} />
          <NumberField label="NWC (% of rev. growth)" kind="pct" value={i.nwcPct} onChange={set('nwcPct')} min={0} max={1} step={0.01} />
        </div>
        <div className="grid2">
          <NumberField label="Cash tax rate" kind="pct" value={i.taxRate} onChange={set('taxRate')} min={0} max={0.6} step={0.01} />
          <NumberField label="Exit costs (% EV)" kind="pct" value={i.exitCostPct} onChange={set('exitCostPct')} min={0} max={0.2} step={0.005} />
        </div>
        <NumberField label="Price allocated to goodwill & intangibles" kind="pct" value={i.intangiblePct} onChange={set('intangiblePct')} min={0} max={1} step={0.05} hint="Amortized over 15 years for taxes (IRC §197) in an asset purchase" />
</>)}
      </Section>

      {pro && <Section title="Add-on acquisitions" badge={i.addOns.length ? <span className="badge">{i.addOns.length}</span> : undefined}>
        <p className="muted small">Buy-and-build: add up to {MAX_ADDONS} smaller companies bought at their own multiple and financed with new term debt and equity. Results are in the Value creation tab.</p>
        {i.addOns.map((a, k) => {
          const up = (patch: Partial<AddOn>) => setInputs((p) => ({ ...p, addOns: p.addOns.map((x, j) => (j === k ? { ...x, ...patch } : x)) }));
          const am = model.addOns[k];
          return (
            <fieldset className="addon" key={k} aria-label={'Add-on ' + (k + 1)}>
              <legend>
                Add-on {k + 1}
                <button type="button" className="icon-btn" aria-label={'Remove add-on ' + (k + 1)} onClick={() => setInputs((p) => ({ ...p, addOns: p.addOns.filter((_, j) => j !== k) }))}>
                  ×
                </button>
              </legend>
              <TextField label="Name" value={a.name} onChange={(v) => up({ name: v })} />
              <div className="grid2">
                <NumberField label="Closes in year" kind="int" value={a.year} onChange={(v) => up({ year: v })} min={1} max={10} />
                <NumberField label="Purchase multiple" kind="mult" value={a.multiple} onChange={(v) => up({ multiple: v })} min={0} max={30} hint="x add-on EBITDA" />
              </div>
              <div className="grid2">
                <NumberField label="Add-on revenue" value={a.revenue} onChange={(v) => up({ revenue: v })} min={0} />
                <NumberField label="Add-on EBITDA" value={a.ebitda} onChange={(v) => up({ ebitda: v })} />
              </div>
              <div className="grid2">
                <NumberField label="Growth / yr" kind="pct" value={a.growth} onChange={(v) => up({ growth: v })} min={-0.5} max={1} step={0.01} />
                <NumberField label="Deal costs (% price)" kind="pct" value={a.costsPct} onChange={(v) => up({ costsPct: v })} min={0} max={0.5} step={0.005} />
              </div>
              <div className="grid2">
                <NumberField label="Term debt (% of cost)" kind="pct" value={a.debtPct} onChange={(v) => up({ debtPct: v })} min={0} max={1} step={0.05} hint="Rest is new equity" />
                <NumberField label="Debt rate" kind="pct" value={a.debtRate} onChange={(v) => up({ debtRate: v })} min={0} max={0.5} step={0.0025} />
              </div>
              <div className="grid2">
                <NumberField label="Debt term" kind="int" suffix="yrs" value={a.debtTermYears} onChange={(v) => up({ debtTermYears: v })} min={1} max={10} />
                <NumberField label="Run-rate synergies" value={a.synergies} onChange={(v) => up({ synergies: v })} hint="EBITDA / yr" />
              </div>
              <NumberField label="Synergy phase-in" kind="int" suffix="yrs" value={a.synergyYears} onChange={(v) => up({ synergyYears: v })} min={1} max={5} />
              {am && (
                <p className="muted small" data-testid={'addon-summary-' + k}>
                  Price {usd(am.price)} · debt {usd(am.debt)} · new equity {usd(am.equity)}
                  {!am.inHold && ' · closes after the exit year, so it is ignored'}
                </p>
              )}
            </fieldset>
          );
        })}
        {i.addOns.length < MAX_ADDONS && (
          <button type="button" className="btn btn--light" onClick={() => setInputs((p) => ({ ...p, addOns: [...p.addOns, { ...defaultAddOn(p.addOns.length), year: Math.min(p.holdYears, 2 + p.addOns.length) }] }))}>
            + Add an add-on acquisition
          </button>
        )}
      </Section>}

      <Section title="Equity structure">
        <Segmented
          label="Structure" term="searchFund"
          value={i.mode}
          onChange={set('mode')}
          options={[
            { value: 'self_funded', label: 'Self-funded' },
            { value: 'search_fund', label: 'Traditional search fund' },
          ]}
        />
        {i.mode === 'search_fund' ? (
          <>
            <div className="grid2">
              <NumberField label="Search capital raised" value={i.searchCapital} onChange={set('searchCapital')} min={0} />
              <NumberField label="Years searching" kind="int" suffix="yrs" value={i.searchYears} onChange={set('searchYears')} min={0} max={5} />
            </div>
{pro && (<>
            <div className="grid2">
              <NumberField label="Step-up on search capital" term="stepUp" kind="mult" value={i.stepUp} onChange={set('stepUp')} min={1} max={3} step={0.1} hint="Commonly 1.5x" />
              <NumberField label="Investor preferred return" term="pref" kind="pct" value={i.prefRate} onChange={set('prefRate')} min={0} max={0.3} step={0.005} />
            </div>
            <div className="grid2">
              <NumberField label="Searcher equity (max)" term="carry" kind="pct" value={i.searcherMaxPct} onChange={set('searcherMaxPct')} min={0} max={0.5} step={0.01} hint="Vests in 3 equal tranches" />
              <NumberField label="Time vesting" kind="int" suffix="yrs" value={i.vestYears} onChange={set('vestYears')} min={1} max={10} />
            </div>
            <div className="grid2">
              <NumberField label="Perf. vesting starts at IRR" kind="pct" value={i.irrHurdleLow} onChange={set('irrHurdleLow')} min={0} max={1} step={0.01} />
              <NumberField label="Fully vested at IRR" kind="pct" value={i.irrHurdleHigh} onChange={set('irrHurdleHigh')} min={0} max={1} step={0.01} />
            </div>
</>)}
            <NumberField label="Searcher co-invest" value={i.searcherCash} onChange={set('searcherCash')} min={0} step={5000} />
          </>
        ) : (
          <>
            <NumberField label="Outside investors' share of the equity check" kind="pct" value={i.investorEquityPct} onChange={set('investorEquityPct')} min={0} max={1} step={0.05} hint={usd(model.su.investorCash) + ' from investors · ' + usd(model.su.searcherCash) + ' from you'} />
            {i.investorEquityPct > 0 && (
              <div className="grid2">
                <NumberField label="Investor preferred return" term="pref" kind="pct" value={i.prefRate} onChange={set('prefRate')} min={0} max={0.3} step={0.005} />
                <NumberField label="Your share of upside" kind="pct" value={i.searcherCommonPct} onChange={set('searcherCommonPct')} min={0} max={1} step={0.05} hint="After capital + pref is returned" />
              </div>
            )}
          </>
        )}
      </Section>

      {pro && <Section title="Diligence inputs">
        <div className="grid2">
          <NumberField label="Top customer / payer" kind="pct" value={i.topCustomerPct} onChange={set('topCustomerPct')} min={0} max={1} step={0.01} hint="% of revenue" />
          <NumberField label="Recurring revenue" kind="pct" value={i.recurringRevenuePct} onChange={set('recurringRevenuePct')} min={0} max={1} step={0.05} />
        </div>
        <SelectField
          label="Owner dependence"
          value={i.ownerDependence}
          onChange={set('ownerDependence')}
          options={[
            { value: 'low', label: 'Low – runs without the owner' },
            { value: 'medium', label: 'Medium – owner sells or manages key accounts' },
            { value: 'high', label: 'High – owner is the product (licenses, relationships)' },
          ]}
        />
        <div className="grid2">
          <NumberField label="Seller transition" kind="int" suffix="mo" value={i.sellerTransitionMonths} onChange={set('sellerTransitionMonths')} min={0} max={60} hint={isSba ? 'SBA max: ' + SBA.sellerConsultingMaxMonths + ' months' : undefined} />
          <NumberField label="Years in business" kind="int" suffix="yrs" value={i.yearsInBusiness} onChange={set('yearsInBusiness')} min={0} max={200} />
        </div>
      </Section>}
      {!pro && setPro && (
        <p className="inputs__more">
          Pro mode adds closing costs, SBA fee options, seller-note standby, earnouts, growth detail, taxes, add-on acquisitions, search fund vesting and diligence inputs.{' '}
          <button type="button" className="link-btn" onClick={() => setPro(true)}>
            Show all inputs
          </button>
        </p>
      )}
    </div>
  );
}
