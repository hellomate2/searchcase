import { useEffect, useMemo, useState, type RefObject } from 'react';
import { EmptyState, Loading } from './states';
import {
  headlineChargeOff,
  loadSbaData,
  loanPercentile,
  matchNaics,
  SBA_DATA_URL,
  stateFromLocation,
  type LenderRow,
  type SbaData,
  type Stats,
} from '../model/industry';
import { sectorOf } from '../../scripts/sba/aggregate';
import type { DealInputs, ModelResult } from '../model/types';
import { useWidth } from './charts';
import { NumberField, Toggle } from './fields';
import { pct, usd } from './format';

const STATE_KEY = 'searchcase:state';

export function useSbaData() {
  const [data, setData] = useState<SbaData | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    loadSbaData().then(
      (d) => live && setData(d),
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, []);
  return { data, error };
}

const fy = (c: [number, number]) => 'FY' + c[0] + '–' + String(c[1]).slice(2);
const small = (s: Stats | null | undefined) => !s?.co || s.co.resolved < 30;
const ord = (p: number) => Math.round(p) + (Math.round(p) % 10 === 1 && Math.round(p) !== 11 ? 'st' : Math.round(p) % 10 === 2 && Math.round(p) !== 12 ? 'nd' : Math.round(p) % 10 === 3 && Math.round(p) !== 13 ? 'rd' : 'th');

function SizeChart({ rows, loan }: { rows: { label: string; s: Stats }[]; loan: number }) {
  const [ref, w] = useWidth();
  const lo = Math.log10(10_000);
  const hiV = Math.max(5_000_000, loan * 1.2, ...rows.map((r) => r.s.p90));
  const hi = Math.log10(hiV);
  const L = 150;
  const R = 16;
  const W = Math.max(320, w);
  const x = (v: number) => L + ((Math.log10(Math.max(10_000, v)) - lo) / (hi - lo)) * (W - L - R);
  const ticks = [10_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000, 2_500_000, 5_000_000, 10_000_000].filter((t) => t <= hiV).filter((t, k, a) => k === 0 || x(t) - x(a[k - 1]) >= 46 || t === 1_000_000);
  const rowH = 44;
  const H = 30 + rows.length * rowH + 24;
  return (
    <div ref={ref as RefObject<HTMLDivElement>} className="chart">
      <svg width={W} height={H} role="img" aria-label={'Historical SBA 7(a) loan sizes (P10 to P90, box P25 to P75, line at median) compared with this deal\'s senior loan of ' + usd(loan)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={22} y2={H - 22} stroke="var(--c-grid)" />
            <text x={x(t)} y={H - 6} textAnchor="middle" fontSize="11" fill="var(--c-axis)">
              {usd(t, { compact: true })}
            </text>
          </g>
        ))}
        {rows.map((r, k) => {
          const y = 30 + k * rowH + rowH / 2;
          return (
            <g key={r.label}>
              <text x={0} y={y - 4} fontSize="12" fontWeight="600" fill="var(--ink-2)">
                {r.label}
              </text>
              <text x={0} y={y + 11} fontSize="11" fill="var(--c-axis)">
                {r.s.n.toLocaleString()} loans
              </text>
              <line x1={x(r.s.p10)} x2={x(r.s.p90)} y1={y} y2={y} stroke="var(--c-ds)" strokeWidth="2" />
              <rect x={x(r.s.p25)} y={y - 9} width={Math.max(2, x(r.s.p75) - x(r.s.p25))} height={18} rx="4" fill="var(--brand-soft)" stroke="var(--brand)" />
              <line x1={x(r.s.p50)} x2={x(r.s.p50)} y1={y - 9} y2={y + 9} stroke="var(--brand)" strokeWidth="2.5" />
            </g>
          );
        })}
        {loan > 0 && (
          <g>
            <line x1={x(loan)} x2={x(loan)} y1={16} y2={H - 22} stroke="var(--c-danger)" strokeWidth="2" strokeDasharray="4 3" />
            <text x={Math.min(W - R, Math.max(L, x(loan)))} y={12} textAnchor={x(loan) > W - 120 ? 'end' : x(loan) < L + 60 ? 'start' : 'middle'} fontSize="11.5" fontWeight="700" fill="var(--c-danger)">
              This deal {usd(loan, { compact: true })}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}

function LenderTable({ title, rows, acqFirst }: { title: string; rows: LenderRow[]; acqFirst?: boolean }) {
  if (!rows.length) return null;
  return (
    <div className="tbl-scroll">
    <table className="tbl tbl--lenders">
      <caption>{title}</caption>
      <thead>
        <tr>
          <th scope="col">Lender</th>
          <th scope="col" className="num">{acqFirst ? 'Acquisition loans' : '7(a) loans'}</th>
          <th scope="col" className="num">{acqFirst ? 'All 7(a) loans' : 'Acquisitions'}</th>
          <th scope="col" className="num">Approved</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((l) => (
          <tr key={l.name}>
            <th scope="row">{l.name}</th>
            <td className="num">{(acqFirst ? l.acquisitions : l.loans).toLocaleString()}</td>
            <td className="num">{(acqFirst ? l.loans : l.acquisitions).toLocaleString()}</td>
            <td className="num">{l.amountM >= 1000 ? '$' + (l.amountM / 1000).toFixed(2) + 'B' : '$' + l.amountM.toFixed(l.amountM >= 100 ? 0 : 1) + 'M'}</td>
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  );
}

export function IndustryData({ m, onPatch }: { m: ModelResult; onPatch: (p: Partial<DealInputs>) => void }) {
  const { data, error } = useSbaData();
  const i = m.inputs;
  const [query, setQuery] = useState(i.industry);
  // Follow edits to the deal's industry/location (adjusting state during render, per the React docs).
  const [seen, setSeen] = useState({ industry: i.industry, location: i.location });
  const [state, setStateRaw] = useState<string>(() => stateFromLocation(i.location) || localStorage.getItem(STATE_KEY) || '');
  if (seen.industry !== i.industry || seen.location !== i.location) {
    setSeen({ industry: i.industry, location: i.location });
    if (seen.industry !== i.industry) setQuery(i.industry);
    const s = stateFromLocation(i.location);
    if (seen.location !== i.location && s) setStateRaw(s);
  }
  const setState = (s: string) => {
    setStateRaw(s);
    try {
      localStorage.setItem(STATE_KEY, s);
    } catch {
      /* ignore */
    }
  };

  const matches = useMemo(() => (data ? matchNaics(query, data, 8) : []), [data, query]);
  const auto = !i.naicsCode;
  const code = i.naicsCode && data?.naics[i.naicsCode] ? i.naicsCode : (matches[0]?.code ?? '');
  const entry = code && data ? data.naics[code] : undefined;
  const sec = code ? sectorOf(code) : '';
  const sector = sec && data ? data.sectors[sec] : undefined;
  const rate = headlineChargeOff(entry);
  const using = i.histChargeOffRate > 0;

  if (error) return <EmptyState icon="data" title="Could not load the SBA dataset">{error}. Reload the page to try again.</EmptyState>;
  if (!data) return <Loading label="Loading SBA 7(a) loan history…" />;

  const nat = data.national;
  const loan = m.su.seniorLoan;
  const sizeBase = entry?.acq && entry.acq.n >= 30 ? entry.acq : nat.acq;
  const sizeBaseLabel = entry?.acq && entry.acq.n >= 30 ? 'acquisition loans in this industry' : 'acquisition loans across all industries';
  const pctl = loan > 0 ? loanPercentile(loan, sizeBase) : 0;
  const st = state ? data.lenders.byState[state] : undefined;
  const options = [...matches];
  if (i.naicsCode && data.naics[i.naicsCode] && !options.some((o) => o.code === i.naicsCode)) options.unshift({ code: i.naicsCode, name: data.naics[i.naicsCode].name, score: 0, via: 'code' });
  const choose = (c: string) => {
    const r = headlineChargeOff(data.naics[c]);
    onPatch({ naicsCode: c, ...(using && r !== null ? { histChargeOffRate: r } : {}) });
  };
  const toggle = (on: boolean) => onPatch({ naicsCode: code, histChargeOffRate: on && rate !== null ? Math.max(0.0001, rate) : 0 });
  const rows: { label: string; s: Stats }[] = [];
  if (entry?.acq) rows.push({ label: 'This industry: acquisitions', s: entry.acq });
  if (entry) rows.push({ label: 'This industry: all 7(a)', s: entry.all });
  rows.push({ label: 'All industries: acquisitions', s: nat.acq });

  return (
    <div className="stack industry">
      <p className="explain">
        Real loan history from the SBA's public 7(a) FOIA data: {data.meta.rows.toLocaleString()} loans approved {fy(data.meta.fyRange)}, as of {new Date(data.meta.asOf + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}. Use it to sanity-check the loan size you are asking for, see how often lenders lost money in this industry, and find lenders that actually do acquisition loans in your state.
      </p>
      <div className="card ind-controls">
        <div className="field">
          <label htmlFor="naics-q">Search industries</label>
          <div className="field__box">
            <input id="naics-q" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. HVAC, dentist, 722511" />
          </div>
        </div>
        <div className="field">
          <label htmlFor="naics-pick">NAICS code</label>
          <div className="field__box">
          <select id="naics-pick" value={code} onChange={(e) => choose(e.target.value)}>
            {!options.length && <option value="">No match – try other words</option>}
            {options.map((o) => (
              <option key={o.code} value={o.code}>
                {o.code} · {o.name} ({data.naics[o.code].all.n.toLocaleString()} loans)
              </option>
            ))}
          </select>
          </div>
          <span className="field__hint">{entry ? (auto ? 'Auto-matched from the industry field. Pick another code to pin it.' : 'Pinned to this deal (saved in share links).') : ''}</span>
        </div>
        <div className="field">
          <label htmlFor="ind-state">State for lender rankings</label>
          <div className="field__box">
          <select id="ind-state" value={state} onChange={(e) => setState(e.target.value)}>
            <option value="">National</option>
            {Object.keys(data.lenders.byState).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          </div>
        </div>
      </div>

      {!entry ? (
        <EmptyState icon="search" title={query.trim() ? 'No match' : 'Pick an industry'}>
          {query.trim()
            ? 'No NAICS code with enough SBA loans matches "' + query + '". Try a broader word (e.g. "dentist", "restaurant") or type a 6-digit NAICS code.'
            : 'Type the industry above (e.g. "HVAC", "dental practice", "car wash") or a 6-digit NAICS code to see its SBA loan history.'}
        </EmptyState>
      ) : (
        <>
          <div className="kpis ind-kpis">
            <div className="kpi">
              <span>SBA 7(a) loans, {fy(data.meta.fyRange)}</span>
              <b>{entry.all.n.toLocaleString()}</b>
              <em>{entry.acq ? entry.acq.n.toLocaleString() + ' for acquisitions (FY2018+)' : 'Too few tagged acquisitions to show'}</em>
            </div>
            <div className="kpi">
              <span>Median acquisition loan</span>
              <b>{usd(sizeBase.p50, { compact: true })}</b>
              <em>
                Middle half {usd(sizeBase.p25, { compact: true })}–{usd(sizeBase.p75, { compact: true })}
                {sizeBase === nat.acq ? ' (all industries)' : ''}
              </em>
            </div>
            <div className={'kpi' + (loan > 0 && pctl >= 90 ? ' kpi--warn' : '')}>
              <span>This deal's {i.seniorType === 'sba' ? 'SBA' : 'senior'} loan</span>
              <b>{loan > 0 ? usd(loan, { compact: true }) : 'n/a'}</b>
              <em>{loan > 0 ? (pctl >= 95 ? 'Larger than about 90%+ of ' : pctl <= 5 ? 'Smaller than about 90% of ' : 'About the ' + ord(pctl) + ' percentile of ') + sizeBaseLabel : 'No senior debt'}</em>
            </div>
            <div className={'kpi' + (rate !== null && rate >= 0.1 ? ' kpi--bad' : rate !== null && rate >= nat.all.co!.rate! ? ' kpi--warn' : ' kpi--good')}>
              <span>Historical charge-off rate</span>
              <b>{pct(rate, 1)}</b>
              <em>
                vs {pct(nat.all.co?.rate, 1)} all 7(a) · {fy(data.meta.matureCohort)} loans{small(entry.all) ? ' · small sample' : ''}
              </em>
            </div>
            <div className="kpi">
              <span>Median term</span>
              <b>{Math.round((entry.acq?.term || entry.all.term) / 12)} yrs</b>
              <em>{entry.acq ? 'Acquisition loans' : 'All 7(a) loans'}</em>
            </div>
          </div>

          <div className="card ind-use">
            <Toggle
              label={'Use the ' + pct(rate, 1) + ' historical charge-off rate in red flags and the Monte Carlo downside'}
              checked={using}
              onChange={toggle}
              hint={'Adds a red flag graded against the ' + pct(nat.all.co?.rate, 1) + ' all-7(a) rate, and a default overlay to the simulation: each run defaults during the hold with probability 1 − (1 − rate)^(hold ÷ 10), treated as a total equity loss.'}
            />
            {using && (
              <div className="ind-override">
                <NumberField label="Charge-off rate used" kind="pct" value={i.histChargeOffRate} min={0} max={0.6} onChange={(v) => onPatch({ histChargeOffRate: Math.max(0.0001, v) })} hint={rate !== null && Math.abs(rate - i.histChargeOffRate) > 0.00005 ? 'Data says ' + pct(rate, 2) + ' for ' + code + '.' : 'From SBA data for ' + code + '. Override it if you have a better base rate.'} />
              </div>
            )}
          </div>

          <div className="stack">
            <div className="card">
              <div className="card__head">
                <h3>Loan size vs. history</h3>
                <span className="muted small">Box = middle 50%, whiskers P10–P90</span>
              </div>
              <SizeChart rows={rows} loan={loan} />
              <p className="small muted">Approved gross amounts in nominal dollars (not inflation-adjusted). Acquisition loans are those SBA tags "Change of Ownership", available from FY2018.</p>
            </div>
            <div className="card">
              <div className="card__head">
                <h3>How often lenders lost money</h3>
              </div>
              <div className="tbl-scroll">
              <table className="tbl tbl--co">
                <caption className="sr-only">Charge-off rates for this industry, its sector and all 7(a) loans</caption>
                <thead>
                  <tr>
                    <th scope="col">Group</th>
                    <th scope="col" className="num">Charge-off rate</th>
                    <th scope="col" className="num">Resolved loans</th>
                    <th scope="col" className="num">$ lost ÷ $ lent</th>
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      [code + ' ' + entry.name, entry.all],
                      [sector ? 'Sector: ' + sector.name : '', sector?.all],
                      ['All 7(a) loans', nat.all],
                      ['Acquisitions in ' + code + ' (to date)', entry.acq],
                      ['All acquisitions (to date)', nat.acq],
                    ] as [string, Stats | null | undefined][]
                  )
                    .filter(([l, s]) => l && s?.co)
                    .map(([l, s], k) => (
                      <tr key={k} className={k === 0 ? 'is-key' : ''}>
                        <th scope="row">
                          {l}
                          <span className="muted small"> · {fy(s!.co!.cohort)}{small(s) ? ' · small sample' : ''}</span>
                        </th>
                        <td className="num">{pct(s!.co!.rate, 1)}</td>
                        <td className="num">{s!.co!.resolved.toLocaleString()}</td>
                        <td className="num">{pct(s!.co!.lossRate, 1)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
              </div>
              <p className="small muted">
                Charge-off rate = loans charged off ÷ loans that have been paid in full or charged off, for loans approved {fy(data.meta.matureCohort)} (seasoned 10+ years). Acquisition cohorts ({fy(data.meta.acqCohort)}) are still seasoning, so their rates will rise.
              </p>
            </div>
          </div>

          <div className="card">
            <div className="card__head">
              <h3>Who lends here{state ? ' in ' + state : ' nationally'}</h3>
              <span className="muted small">Loans approved {fy(data.meta.lenderWindow)}, by the lender currently holding the loan</span>
            </div>
            <div className="ind-lenders">
              <LenderTable title="Most SBA acquisition loans" rows={st ? st.acq : data.lenders.nationalAcq} acqFirst />
              <LenderTable title="Most 7(a) loans overall" rows={st ? st.all : data.lenders.national} />
            </div>
            {state && !st && <p className="small muted">No lender data for {state}.</p>}
          </div>
        </>
      )}

      <div className="card ind-limits">
        <h3>What this data can and cannot tell you</h3>
        <ul>
          <li>
            <b>A charge-off is not a failed deal.</b> It means the lender wrote off the loan. Owners can lose their equity without a charge-off (a distressed sale that repays the bank), and SBA loans here
            include start-ups and expansions, not just acquisitions.
          </li>
          <li>
            <b>Survivorship and selection.</b> These are businesses that got approved. Loans that were refinanced or paid off when the business sold count as paid in full, and SBA reports loans still
            outstanding only as "exempt", so recent cohorts look safer than they will end up.
          </li>
          <li>
            <b>Data lag.</b> Charge-off rates come from loans approved {fy(data.meta.matureCohort)}, a low-rate era; today's loans at prime + spread carry heavier debt service. The snapshot is as of{' '}
            {data.meta.asOf}.
          </li>
          <li>
            <b>Self-reported codes.</b> NAICS codes are chosen at origination and change between NAICS editions, so a business can sit under a neighboring code.
          </li>
        </ul>
        <p className="small muted">
          Source: U.S. Small Business Administration,{' '}
          <a href={SBA_DATA_URL} target="_blank" rel="noreferrer">
            7(a) &amp; 504 FOIA loan-level data
          </a>{' '}
          ({data.meta.files.map((f) => f.name).join(', ')}), as of {data.meta.asOf}. Aggregated by scripts/build-sba-data.ts.
        </p>
      </div>
    </div>
  );
}
