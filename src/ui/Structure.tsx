import { useMemo, useState } from 'react';
import { runModel } from '../model/model';
import { negotiate, sellerAfterTax, sellerDealOf, sellerTaxOf, structureComparison, STATE_PRESETS, type NegotiationCombo } from '../model/seller';
import type { DealInputs, EquipDepMethod, ModelResult, TaxStructure } from '../model/types';
import { NumberField, Segmented, SelectField, Toggle } from './fields';
import { irrText, mult, pct, usd } from './format';

type SetInputs = (f: (p: DealInputs) => DealInputs) => void;

export const TAX_SOURCES: { rule: string; cite: string; url: string }[] = [
  { rule: 'Asset acquisitions: residual method; Classes IV (inventory), V (equipment), VI (§197 intangibles), VII (goodwill)', cite: 'IRC §1060; Instructions for Form 8594', url: 'https://www.irs.gov/instructions/i8594' },
  { rule: 'Sale of a business: each asset treated separately; inventory = ordinary; §1245 recapture = ordinary; §1231 / capital otherwise', cite: 'IRS Publication 544', url: 'https://www.irs.gov/publications/p544' },
  { rule: '§197 intangibles (goodwill, going concern, covenant not to compete) amortized over 15 years', cite: 'Instructions for Form 4562', url: 'https://www.irs.gov/instructions/i4562' },
  { rule: '100% bonus depreciation for qualified property acquired after Jan 19, 2025', cite: 'IRS Notice 2026-11 / IR-2026-06', url: 'https://www.irs.gov/newsroom/treasury-irs-issue-guidance-on-the-additional-first-year-depreciation-deduction-amended-as-part-of-the-one-big-beautiful-bill' },
  { rule: '7-year MACRS, half-year convention (Table A-1)', cite: 'IRS Publication 946', url: 'https://www.irs.gov/publications/p946' },
  { rule: 'Installment sales: recapture taxed in the year of sale; inventory not eligible', cite: 'IRS Publication 537', url: 'https://www.irs.gov/publications/p537' },
  { rule: 'Long-term capital gains rates 0% / 15% / 20%', cite: 'IRS Topic 409', url: 'https://www.irs.gov/taxtopics/tc409' },
  { rule: 'Net investment income tax 3.8% (trade-or-business exceptions apply)', cite: 'Instructions for Form 8960', url: 'https://www.irs.gov/instructions/i8960' },
  { rule: 'Self-employment tax 15.3% on 92.35% of net earnings', cite: 'IRS Topic 554', url: 'https://www.irs.gov/taxtopics/tc554' },
  { rule: '2026 Social Security wage base $184,500', cite: 'SSA', url: 'https://www.ssa.gov/faqs/en/questions/KA-02387.html' },
  { rule: 'California taxes capital gains as ordinary income', cite: 'California FTB', url: 'https://www.ftb.ca.gov/file/personal/income-types/capital-gains-and-losses.html' },
  { rule: 'California top rate: 12.3% bracket plus 1% Behavioral Health Services Tax on taxable income over $1M (13.3%)', cite: 'FTB 2025 Form 540 booklet, line 62', url: 'https://www.ftb.ca.gov/forms/2025/2025-540-booklet.pdf' },
  { rule: 'Covenant-not-to-compete payments are ordinary income to the seller', cite: 'IRS Field Service Advice 200130002 (non-precedential)', url: 'https://www.irs.gov/pub/irs-wd/0130002.pdf' },
];

export function Disclaimer() {
  return (
    <p className="disclaimer" role="note">
      <b>Simplified. Not tax advice.</b> Federal rules are reduced to a few classes and flat rates (sources below). Real outcomes depend on entity type, basis, state, AMT, timing and elections (e.g. §338(h)(10)). Talk to a CPA before you negotiate on these numbers.
    </p>
  );
}

function ShieldTable({ m, alt }: { m: ModelResult; alt: ModelResult }) {
  const n = m.returns.exitYear;
  const ys = m.years.slice(0, n);
  return (
    <div className="scroll-x" tabIndex={0} role="region" aria-label="Buyer tax deductions by year">
      <table className="tbl tbl--compact" data-testid="shield-table">
        <thead>
          <tr>
            <th scope="col">Year</th>
            {ys.map((y) => (
              <th key={y.year} scope="col" className="num">
                {y.year}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Equipment depreciation</th>
            {ys.map((y) => (
              <td key={y.year} className="num">{usd(y.equipDep, { compact: true })}</td>
            ))}
          </tr>
          <tr>
            <th scope="row">§197 amortization</th>
            {ys.map((y) => (
              <td key={y.year} className="num">{usd(y.amort197, { compact: true })}</td>
            ))}
          </tr>
          <tr>
            <th scope="row">Seller consulting (deductible)</th>
            {ys.map((y) => (
              <td key={y.year} className="num">{usd(y.consulting, { compact: true })}</td>
            ))}
          </tr>
          <tr>
            <th scope="row">Cash taxes</th>
            {ys.map((y) => (
              <td key={y.year} className="num">{usd(y.taxes, { compact: true })}</td>
            ))}
          </tr>
          <tr className="is-key">
            <th scope="row">Tax saved vs. stock deal</th>
            {ys.map((y, k) => (
              <td key={y.year} className="num">{usd(alt.years[k].taxes - y.taxes, { compact: true })}</td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function comboLabel(c: NegotiationCombo) {
  return (c.structure === 'asset' ? 'Asset' : 'Stock') + ' · ' + usd(c.total, { compact: true }) + (c.notePct ? ' · ' + Math.round(c.notePct * 100) + '% note' : ' · no note') + (c.consultPct ? ' · ' + Math.round(c.consultPct * 100) + '% consulting' : '');
}

export function StructureView({ inputs, setInputs, say, onBack }: { inputs: DealInputs; setInputs: SetInputs; say: (s: string) => void; onBack: () => void }) {
  const set = <K extends keyof DealInputs>(k: K, v: DealInputs[K]) => setInputs((p) => ({ ...p, [k]: v }));
  const m = useMemo(() => runModel(inputs), [inputs]);
  const alt = useMemo(() => runModel({ ...inputs, taxStructure: 'stock' }), [inputs]);
  const price = Math.max(0, inputs.purchasePrice);
  const seller = useMemo(() => sellerAfterTax(sellerDealOf(inputs), sellerTaxOf(inputs)), [inputs]);
  const rows = useMemo(() => structureComparison(inputs), [inputs]);
  const [minIrr, setMinIrr] = useState(0.25);
  const [minDscr, setMinDscr] = useState(1.25);
  const neg = useMemo(() => negotiate(inputs, { minIrr, minDscr }), [inputs, minIrr, minDscr]);
  const bestRow = rows.reduce((a, b) => (b.seller.netPV > a.seller.netPV ? b : a), rows[0]);
  const statePreset = STATE_PRESETS.find((s) => Math.abs(s.rate - inputs.sellerStateRate) < 1e-9)?.id ?? 'custom';
  const goodwill = seller.alloc.goodwill;
  const isAsset = inputs.taxStructure === 'asset';
  const shield = alt.headlineIrr !== null && m.headlineIrr !== null ? m.headlineIrr - alt.headlineIrr : null;

  const applyCombo = (c: NegotiationCombo) => {
    setInputs((p) => ({ ...p, purchasePrice: c.price, sellerNotePct: c.notePct, consultingTotal: Math.round(c.total * c.consultPct), consultingMonths: Math.min(24, Math.max(12, Math.round(p.consultingMonths))), taxStructure: c.structure }));
    say('Applied: ' + comboLabel(c) + '. Buyer IRR ' + irrText(c.buyerIrr) + ', min DSCR ' + mult(c.minDscr) + '.');
  };

  // heatmap: price step x note; best seller PV among feasible (structure / consulting)
  const steps = [...new Set(neg.combos.map((c) => c.priceMult))];
  const notes = [...new Set(neg.combos.map((c) => c.notePct))];
  const cell = (pm: number, np: number) => {
    const f = neg.combos.filter((c) => c.priceMult === pm && c.notePct === np && c.feasible);
    return f.length ? f.reduce((a, b) => (b.sellerNetPV > a.sellerNetPV ? b : a)) : null;
  };
  const pvMax = Math.max(1, ...neg.feasible.map((c) => c.sellerNetPV));
  const pvMin = Math.min(pvMax - 1, ...neg.feasible.map((c) => c.sellerNetPV));

  return (
    <div className="page page--structure">
      <div className="page__head">
        <div>
          <h1>Deal structure &amp; taxes</h1>
          <p className="muted">Asset vs. stock, purchase price allocation, the buyer’s tax shield, the seller’s after-tax proceeds, and the structures that work for both sides.</p>
        </div>
        <div className="page__actions">
          <button type="button" className="btn btn--light" onClick={onBack}>
            ← Model
          </button>
        </div>
      </div>
      <Disclaimer />

      <div className="grids">
        <section className="card" aria-labelledby="st-buyer">
          <div className="card__head">
            <h3 id="st-buyer">Structure &amp; purchase price allocation</h3>
          </div>
          <Segmented<TaxStructure>
            label="Buyer tax treatment"
            value={inputs.taxStructure}
            options={[
              { value: 'simple', label: 'Simple (% of price)' },
              { value: 'asset', label: 'Asset purchase' },
              { value: 'stock', label: 'Stock purchase' },
            ]}
            onChange={(v) => set('taxStructure', v)}
          />
          <p className="note">
            {inputs.taxStructure === 'simple'
              ? 'Legacy shortcut: ' + pct(inputs.intangiblePct, 0) + ' of the price amortized over 15 years. Pick Asset or Stock to model the structure explicitly.'
              : inputs.taxStructure === 'asset'
                ? 'Buyer gets a stepped-up basis: equipment is depreciated, the non-compete and goodwill are amortized over 15 years (§197). Most small deals are asset purchases.'
                : 'Buyer inherits the seller’s tax basis: no step-up, no new depreciation or amortization (a §338(h)(10) election is not modeled).'}
          </p>
          <div className="grid2">
            <NumberField label="Class IV: inventory" value={inputs.ppaInventory} min={0} onChange={(v) => set('ppaInventory', v)} />
            <NumberField label="Class V: equipment & vehicles" value={inputs.ppaEquipment} min={0} onChange={(v) => set('ppaEquipment', v)} />
            <NumberField label="Class VI: non-compete" value={inputs.ppaNonCompete} min={0} onChange={(v) => set('ppaNonCompete', v)} />
            <div className="field">
              <div className="field__lbl">Class VII: goodwill (residual)</div>
              <div className="field__static" data-testid="goodwill">{usd(goodwill)}</div>
            </div>
          </div>
          <Segmented<EquipDepMethod>
            label="Equipment depreciation"
            value={inputs.equipDepMethod}
            options={[
              { value: 'bonus', label: '100% bonus (yr 1)' },
              { value: 'macrs7', label: '7-yr MACRS' },
            ]}
            onChange={(v) => set('equipDepMethod', v)}
          />
          <div className="scroll-x" tabIndex={0} role="region" aria-label="Purchase price allocation">
          <table className="tbl tbl--compact tbl--ppa" data-testid="ppa-table">
            <thead>
              <tr>
                <th scope="col">Class</th>
                <th scope="col" className="num">Allocated</th>
                <th scope="col" className="num">% of price</th>
                <th scope="col">Buyer deducts</th>
                <th scope="col">Seller’s gain is</th>
              </tr>
            </thead>
            <tbody>
              {[
                ['IV Inventory', seller.alloc.inventory, 'through COGS as sold', 'ordinary (≈0 gain at cost)'],
                ['V Equipment', seller.alloc.equipment, inputs.equipDepMethod === 'bonus' ? '100% in year 1' : '7-yr MACRS', 'ordinary (§1245 recapture)'],
                ['VI Non-compete', seller.alloc.nonCompete, '15 yrs (§197)', 'ordinary*'],
                ['VII Goodwill', goodwill, '15 yrs (§197)', 'capital gain'],
              ].map(([l, a, b, s]) => (
                <tr key={l as string}>
                  <th scope="row">{l}</th>
                  <td className="num">{usd(a as number)}</td>
                  <td className="num">{pct(price > 0 ? (a as number) / price : null, 0)}</td>
                  <td>{b}</td>
                  <td>{s}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          {!isAsset && <p className="note">Allocation drives the buyer’s deductions only in an Asset purchase; the seller view below uses it for the asset-sale rows either way.</p>}
        </section>

        <section className="card" aria-labelledby="st-shield">
          <div className="card__head">
            <h3 id="st-shield">Buyer tax shield</h3>
            <span className="muted small">vs. the same deal as a stock purchase</span>
          </div>
          <div className="push-grid">
            <div className="kpi">
              <span>Headline IRR</span>
              <b>{irrText(m.headlineIrr)}</b>
              <em>stock deal {irrText(alt.headlineIrr)}</em>
            </div>
            <div className={'kpi ' + (shield !== null && shield > 0 ? 'kpi--good' : '')}>
              <span>IRR from structure</span>
              <b>{shield === null ? '–' : (shield >= 0 ? '+' : '') + (shield * 100).toFixed(1) + ' pts'}</b>
              <em>
                taxes saved {usd(alt.years.slice(0, m.returns.exitYear).reduce((a, y) => a + y.taxes, 0) - m.years.slice(0, m.returns.exitYear).reduce((a, y) => a + y.taxes, 0), { compact: true })} over the hold
              </em>
            </div>
          </div>
          <ShieldTable m={m} alt={alt} />
          <h4 className="h4">Seller consulting agreement</h4>
          <div className="grid2">
            <NumberField label="Consulting fees (total)" value={inputs.consultingTotal} min={0} onChange={(v) => set('consultingTotal', v)} hint="Paid by the business after close; deductible to the buyer." />
            <NumberField
              label="Term (months)"
              kind="int"
              value={inputs.consultingMonths}
              min={1}
              max={60}
              onChange={(v) => set('consultingMonths', v)}
              warn={inputs.seniorType === 'sba' && inputs.consultingMonths > 24 && inputs.consultingTotal > 0 ? 'SBA 7(a): max 24 months (SOP 50 10 8.1)' : null}
              hint="SBA change of ownership: up to 24 months under SOP 50 10 8.1."
            />
          </div>
          <p className="note">Consulting is paid below EBITDA but before debt service, so it lowers DSCR in the years it is paid. It is not an earnout (earnouts are prohibited with SBA 7(a)).</p>
        </section>
      </div>

      <section className="card" aria-labelledby="st-seller">
        <div className="card__head">
          <h3 id="st-seller">Seller view: after-tax proceeds</h3>
          <span className="muted small">Same total consideration (price + consulting) paid different ways. PV at {pct(inputs.sellerDiscountRate, 0)}.</span>
        </div>
        <div className="seller-inputs">
          <NumberField label="Federal ordinary rate" kind="pct" value={inputs.sellerOrdRate} min={0} max={0.6} onChange={(v) => set('sellerOrdRate', v)} hint="Top bracket 37%" />
          <NumberField label="Federal LTCG rate" kind="pct" value={inputs.sellerCgRate} min={0} max={0.6} onChange={(v) => set('sellerCgRate', v)} hint="0 / 15 / 20% (Topic 409)" />
          <SelectField
            label="State"
            value={statePreset}
            options={[...STATE_PRESETS.map((s) => ({ value: s.id, label: s.label })), { value: 'custom', label: 'Custom rate' }]}
            onChange={(v) => {
              const p = STATE_PRESETS.find((s) => s.id === v);
              if (p) set('sellerStateRate', p.rate);
            }}
          />
          <NumberField label="State rate (all income)" kind="pct" value={inputs.sellerStateRate} min={0} max={0.6} onChange={(v) => set('sellerStateRate', v)} />
          <NumberField label="Seller’s equipment tax basis" value={inputs.sellerEquipBasis} min={0} onChange={(v) => set('sellerEquipBasis', v)} hint="Usually near 0 after depreciation" />
          <NumberField label="Seller’s stock basis" value={inputs.sellerStockBasis} min={0} onChange={(v) => set('sellerStockBasis', v)} />
          <NumberField label="Seller discount rate" kind="pct" value={inputs.sellerDiscountRate} min={0} max={0.6} onChange={(v) => set('sellerDiscountRate', v)} hint="For PV of note and consulting payments" />
          <div className="seller-toggles">
            <Toggle label="Apply 3.8% NIIT" checked={inputs.sellerNiit} onChange={(v) => set('sellerNiit', v)} hint="Often not owed by an owner who materially participates (Form 8960)" />
            <Toggle label="SE tax on consulting" checked={inputs.sellerSeTax} onChange={(v) => set('sellerSeTax', v)} />
          </div>
        </div>
        <div className="scroll-x" tabIndex={0} role="region" aria-label="Seller proceeds by structure">
          <table className="tbl tbl--seller" data-testid="seller-table">
            <thead>
              <tr>
                <th scope="col">Structure</th>
                <th scope="col">Sale</th>
                <th scope="col" className="num">Price</th>
                <th scope="col" className="num">Consulting</th>
                <th scope="col" className="num">Ordinary / capital gain</th>
                <th scope="col" className="num">Total tax</th>
                <th scope="col" className="num">Net (nominal)</th>
                <th scope="col" className="num">Net (PV)</th>
                <th scope="col" className="num">Buyer IRR</th>
                <th scope="col" className="num">Min DSCR</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={(r === bestRow ? 'is-key ' : '') + (r.id === 'model-' + inputs.taxStructure ? 'is-current' : '')}>
                  <th scope="row">{r.label}</th>
                  <td>{r.structure === 'asset' ? 'Asset' : 'Stock'}</td>
                  <td className="num">{usd(r.price, { compact: true })}</td>
                  <td className="num">{r.consulting ? usd(r.consulting, { compact: true }) : '–'}</td>
                  <td className="num">
                    {usd(r.seller.ordinaryGain, { compact: true })} / {usd(r.seller.capitalGain, { compact: true })}
                  </td>
                  <td className="num">{usd(r.seller.taxTotal, { compact: true })}</td>
                  <td className="num">{usd(r.seller.netNominal, { compact: true })}</td>
                  <td className="num">
                    <b>{usd(r.seller.netPV, { compact: true })}</b>
                  </td>
                  <td className={'num' + (r.buyerIrr !== null && r.buyerIrr < minIrr ? ' bad' : '')}>{irrText(r.buyerIrr)}</td>
                  <td className={'num' + (r.buyerMinDscr !== null && r.buyerMinDscr < minDscr ? ' bad' : '')}>{mult(r.buyerMinDscr)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {inputs.taxStructure === 'simple' && (
          <p className="muted small" data-testid="simple-tax-note">
            Your model uses the simple flat buyer tax, so the buyer IRRs in this table (which apply asset-sale step-up or stock-sale carryover depreciation) can differ from the Overview. Pick asset or stock above to make them match.
          </p>
        )}
        <details className="seller-detail">
          <summary>How the seller’s tax is computed for the deal as modeled ({inputs.taxStructure === 'stock' ? 'stock' : 'asset'} sale)</summary>
          <div className="scroll-x" tabIndex={0} role="region" aria-label="Seller tax by year">
          <table className="tbl tbl--compact" data-testid="seller-years">
            <thead>
              <tr>
                <th scope="col">Year</th>
                <th scope="col" className="num">Price received</th>
                <th scope="col" className="num">Note interest</th>
                <th scope="col" className="num">Consulting</th>
                <th scope="col" className="num">Ordinary income</th>
                <th scope="col" className="num">Capital gain</th>
                <th scope="col" className="num">Income tax</th>
                <th scope="col" className="num">SE tax</th>
                <th scope="col" className="num">Net</th>
              </tr>
            </thead>
            <tbody>
              {seller.years
                .filter((y) => y.cash !== 0 || y.year === 0)
                .map((y) => (
                  <tr key={y.year}>
                    <th scope="row">{y.year === 0 ? 'Close' : 'Yr ' + y.year}</th>
                    <td className="num">{usd(y.pricePrincipal)}</td>
                    <td className="num">{usd(y.interest)}</td>
                    <td className="num">{usd(y.consulting)}</td>
                    <td className="num">{usd(y.ordinaryIncome)}</td>
                    <td className="num">{usd(y.capitalGain)}</td>
                    <td className="num">{usd(y.taxIncome)}</td>
                    <td className="num">{usd(y.taxSe)}</td>
                    <td className="num">{usd(y.net)}</td>
                  </tr>
                ))}
              <tr className="total">
                <th scope="row">Total</th>
                <td className="num">{usd(seller.years.reduce((a, y) => a + y.pricePrincipal, 0))}</td>
                <td className="num">{usd(seller.years.reduce((a, y) => a + y.interest, 0))}</td>
                <td className="num">{usd(seller.years.reduce((a, y) => a + y.consulting, 0))}</td>
                <td className="num">{usd(seller.years.reduce((a, y) => a + y.ordinaryIncome, 0))}</td>
                <td className="num">{usd(seller.capitalGain)}</td>
                <td className="num">{usd(seller.taxIncome)}</td>
                <td className="num">{usd(seller.taxSe)}</td>
                <td className="num">{usd(seller.netNominal)}</td>
              </tr>
            </tbody>
          </table>
          </div>
          <p className="note">
            Rates: ordinary {pct(inputs.sellerOrdRate + inputs.sellerStateRate)} (federal + state), capital {pct(inputs.sellerCgRate + inputs.sellerStateRate + (inputs.sellerNiit ? 0.038 : 0))}. Installment method: the capital gain is recognized as note principal is received; ordinary items are taxed at close. Pass-through seller assumed (no C-corp double tax). *Non-compete as ordinary income to the seller is standard practice but not confirmed from an IRS publication here.
          </p>
        </details>
      </section>

      <section className="card" aria-labelledby="st-neg">
        <div className="card__head">
          <h3 id="st-neg">Negotiation panel</h3>
          <span className="muted small">{neg.evaluated} price × note × consulting × asset/stock combinations</span>
        </div>
        <div className="neg-controls">
          <NumberField label="Buyer IRR at least" kind="pct" value={minIrr} min={0} max={1} onChange={setMinIrr} hint={inputs.mode === 'search_fund' ? 'Investor IRR' : 'Buyer IRR'} />
          <NumberField label="Min DSCR at least" kind="mult" step={0.05} value={minDscr} min={1} max={3} onChange={setMinDscr} hint="SBA initial acquisition: 1.25x" />
          <div className="kpi" data-testid="neg-best">
            <span>Best for the seller that still works</span>
            <b>{neg.best ? usd(neg.best.sellerNetPV) : 'None'}</b>
            <em>{neg.best ? comboLabel(neg.best) + ' · ' + (neg.best.sellerNetPV >= neg.currentSellerPV ? '+' : '') + usd(neg.best.sellerNetPV - neg.currentSellerPV, { compact: true }) + ' vs. as modeled' : 'No combination meets both thresholds'}</em>
          </div>
        </div>
        <div className="scroll-x" tabIndex={0} role="region" aria-label="Feasibility map">
          <table className="tbl tbl--heat" data-testid="neg-heat">
            <caption className="sr-only">Best seller after-tax PV by total price and seller note; dash = no structure meets the buyer thresholds</caption>
            <thead>
              <tr>
                <th scope="col">Total price (× ask)</th>
                {notes.map((n) => (
                  <th key={n} scope="col" className="num">
                    {n ? Math.round(n * 100) + '% note' : 'No note'}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {steps.map((pm) => (
                <tr key={pm}>
                  <th scope="row">
                    {usd((inputs.askingPrice > 0 ? inputs.askingPrice : inputs.purchasePrice) * pm, { compact: true })} <span className="muted">({(pm * 100).toFixed(1)}%)</span>
                  </th>
                  {notes.map((np) => {
                    const c = cell(pm, np);
                    const t = c ? (c.sellerNetPV - pvMin) / Math.max(1, pvMax - pvMin) : 0;
                    return (
                      <td key={np} className={'num heat' + (c ? '' : ' heat--no')} style={c ? { background: 'rgba(5,150,105,' + (0.06 + 0.3 * t).toFixed(3) + ')' } : undefined} title={c ? comboLabel(c) + ' · buyer IRR ' + irrText(c.buyerIrr) + ' · DSCR ' + mult(c.minDscr) : 'Fails buyer IRR or DSCR'}>
                        {c ? usd(c.sellerNetPV, { compact: true }) : '—'}
                        {c && <small>{(c.structure === 'asset' ? 'A' : 'S') + (c.consultPct ? '+C' : '')}</small>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="note">Cells show the seller’s best after-tax PV at that price and note size across asset/stock and consulting options (A = asset, S = stock, +C = with consulting). The grid stops at 110% of the ask.</p>
        <div className="scroll-x" tabIndex={0} role="region" aria-label="Top combinations">
        <table className="tbl tbl--compact" data-testid="neg-top">
          <thead>
            <tr>
              <th scope="col">Top combinations</th>
              <th scope="col" className="num">Seller net PV</th>
              <th scope="col" className="num">Buyer IRR</th>
              <th scope="col" className="num">Min DSCR</th>
              <th scope="col">
                <span className="sr-only">Apply</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {neg.feasible.slice(0, 6).map((c, k) => (
              <tr key={k}>
                <th scope="row">{comboLabel(c)}</th>
                <td className="num">{usd(c.sellerNetPV)}</td>
                <td className="num">{irrText(c.buyerIrr)}</td>
                <td className="num">{mult(c.minDscr)}</td>
                <td>
                  <button type="button" className="btn btn--light btn--sm" onClick={() => applyCombo(c)}>
                    Apply
                  </button>
                </td>
              </tr>
            ))}
            {neg.feasible.length === 0 && (
              <tr>
                <td colSpan={5} className="muted">
                  Nothing in the grid meets both thresholds. Lower the price, add a standby seller note, or revisit the earnings.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        </div>
      </section>

      <section className="card" aria-labelledby="st-src">
        <div className="card__head">
          <h3 id="st-src">Tax rules used and sources</h3>
        </div>
        <ul className="src-list">
          {TAX_SOURCES.map((s) => (
            <li key={s.url + s.rule}>
              {s.rule}:{' '}
              <a href={s.url} target="_blank" rel="noreferrer">
                {s.cite}
              </a>
            </li>
          ))}
        </ul>
        <p className="note">
          Not verified here: whether NIIT applies to a particular seller (it depends on material participation); state rules other than California’s; the 2026 federal bracket thresholds (rates are inputs). The non-compete rule rests on non-precedential IRS advice and case law. Not modeled: §453A interest charge, §338(h)(10) / F-reorg elections, C-corp double tax, AMT, depreciation recapture on real property, imputed interest rules.
        </p>
      </section>
    </div>
  );
}
