import { useId, useState, type FormEvent } from 'react';
import { DEFAULT_INPUTS } from '../model/defaults';
import { SAMPLES } from '../model/samples';
import type { DealInputs } from '../model/types';

const parseMoney = (s: string): number | null => {
  const t = s.replace(/[$,\s]/g, '').toLowerCase();
  if (!t) return null;
  const m = t.match(/^(-?\d*\.?\d+)(k|m|mm)?$/);
  if (!m) return null;
  const n = Number(m[1]) * (m[2] === 'k' ? 1e3 : m[2] ? 1e6 : 1);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/** Builds a deal from the four numbers on a typical listing. Cash flow (SDE) goes in as earnings with no separate addbacks. */
export function quickDeal(q: { price: number; revenue: number; sde: number; industry: string; sba: boolean }): DealInputs {
  const name = q.industry.trim() ? q.industry.trim().replace(/^./, (c) => c.toUpperCase()) + ' acquisition' : 'My first deal';
  return {
    ...DEFAULT_INPUTS,
    name,
    industry: q.industry.trim(),
    askingPrice: q.price,
    purchasePrice: q.price,
    revenue: q.revenue,
    reportedEarnings: q.sde,
    addbacks: [],
    seniorType: q.sba ? 'sba' : 'conventional',
    isExample: false,
    exampleNote: '',
  };
}

export function Welcome({ onDeal, onExample, onPaste, onCases }: { onDeal: (d: DealInputs) => void; onExample: (id: string) => void; onPaste: () => void; onCases: () => void }) {
  const id = useId();
  const [price, setPrice] = useState('');
  const [revenue, setRevenue] = useState('');
  const [sde, setSde] = useState('');
  const [industry, setIndustry] = useState('');
  const [sba, setSba] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const p = parseMoney(price);
    const r = parseMoney(revenue);
    const c = parseMoney(sde);
    if (!p || !r || c === null) return setErr('Enter the asking price, revenue and cash flow (numbers like 1,500,000 or 1.5m).');
    if (c > r) return setErr('Cash flow can’t be larger than revenue. Check the listing’s “cash flow” or “SDE” line.');
    setErr(null);
    onDeal(quickDeal({ price: p, revenue: r, sde: c, industry, sba }));
  };
  const field = (k: string, label: string, v: string, set: (s: string) => void, ph: string, hint?: string) => (
    <label className="qs__field" htmlFor={id + k}>
      <span className="qs__label">{label}</span>
      <span className="qs__box">
        <span aria-hidden="true">$</span>
        <input id={id + k} inputMode="decimal" autoComplete="off" value={v} placeholder={ph} onChange={(e) => set(e.target.value)} data-testid={'qs-' + k} />
      </span>
      {hint && <span className="qs__hint">{hint}</span>}
    </label>
  );
  return (
    <main id="main" className="welcome" tabIndex={-1}>
      <div className="welcome__intro">
        <p className="eyebrow">Free · No sign-up · Runs in your browser</p>
        <h1>Model a small-business acquisition in under a minute.</h1>
        <p className="welcome__lede">Type three numbers from any listing. SearchCase sizes the SBA 7(a) loan, checks it against the current SOP, and shows whether the business can carry the debt and what you could earn.</p>
      </div>
      <div className="welcome__grid">
        <form className="card qs" onSubmit={submit} aria-labelledby={id + 'h'} noValidate>
          <h2 id={id + 'h'} className="qs__title">
            <span className="step-dot" aria-hidden="true">1</span> Quick start
          </h2>
          <div className="qs__fields">
            {field('price', 'Asking price', price, setPrice, '1,500,000')}
            {field('revenue', 'Annual revenue', revenue, setRevenue, '2,500,000')}
            {field('sde', 'Cash flow (SDE)', sde, setSde, '450,000', 'Listings call it “cash flow” or “seller’s discretionary earnings”.')}
            <label className="qs__field" htmlFor={id + 'ind'}>
              <span className="qs__label">
                Industry <span className="muted">(optional)</span>
              </span>
              <span className="qs__box">
                <input id={id + 'ind'} value={industry} placeholder="e.g. HVAC, dental, laundromat" onChange={(e) => setIndustry(e.target.value)} data-testid="qs-industry" />
              </span>
            </label>
          </div>
          <label className="chk qs__sba">
            <input type="checkbox" checked={sba} onChange={(e) => setSba(e.target.checked)} /> Finance it with an SBA 7(a) loan (10% down)
          </label>
          {err && (
            <p className="notice notice--error" role="alert">
              {err}
            </p>
          )}
          <button type="submit" className="btn btn--primary btn--lg" data-testid="qs-submit">
            Build my model →
          </button>
          <p className="qs__fine">Everything stays in this browser. You can refine every assumption afterwards.</p>
        </form>
        <div className="welcome__side">
          <div className="card welcome__alt">
            <h2 className="qs__title">
              <span className="step-dot step-dot--muted" aria-hidden="true">2</span> Have a listing open?
            </h2>
            <p className="muted">Paste the listing text and SearchCase pulls out price, revenue, cash flow and location.</p>
            <button type="button" className="btn btn--light" onClick={onPaste}>
              Paste listing
            </button>
          </div>
          <div className="card welcome__alt">
            <h2 className="qs__title">
              <span className="step-dot step-dot--muted" aria-hidden="true">3</span> Just exploring?
            </h2>
            <p className="muted">Open an illustrative example (invented numbers, labeled as such).</p>
            <div className="chips">
              {SAMPLES.map((s) => (
                <button key={s.id} type="button" className="chip" onClick={() => onExample(s.id)}>
                  {s.title.replace(/ (company|practice|business)$/i, '')}
                </button>
              ))}
            </div>
            <p className="muted welcome__cases">
              Want to learn the method? <button type="button" className="link-btn" onClick={onCases}>Read the three case studies</button>: a good deal, a trap and a rescue.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
