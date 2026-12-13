import { useLayoutEffect, useRef, useState } from 'react';
import type { ModelResult } from '../model/types';
import { mult, usd } from './format';

const C = {
  ebitda: 'var(--c-ebitda)',
  ds: 'var(--c-ds)',
  line: 'var(--c-line)',
  senior: 'var(--c-senior)',
  seller: 'var(--c-seller)',
  equity: 'var(--c-equity)',
  grid: 'var(--c-grid)',
  text: 'var(--c-axis)',
  danger: 'var(--c-danger)',
  pos: 'var(--c-pos)',
  neg: 'var(--c-neg)',
};

/** Render charts at their real pixel width so text stays readable in narrow cards and on phones. */
export function useWidth(fallback = 640) {
  const ref = useRef<HTMLElement>(null);
  const [w, setW] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setW(Math.max(280, Math.round(el.clientWidth || fallback)));
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fallback]);
  return [ref, w] as const;
}

export function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

export function CoverageChart({ m, threshold }: { m: ModelResult; threshold: number }) {
  const ys = m.years;
  const [ref, W] = useWidth();
  const H = 260;
  const pad = { l: 56, r: 48, t: 16, b: 34 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const hiRaw = Math.max(1, ...ys.map((y) => Math.max(y.ebitda, y.debtService)));
  const loRaw = Math.min(0, ...ys.map((y) => y.ebitda));
  const step = niceMax((hiRaw - loRaw) / 4);
  const minV = Math.floor(loRaw / step) * step;
  const maxV = Math.max(minV + step, Math.ceil(hiRaw / step) * step);
  const range = maxV - minV;
  const ticks: number[] = [];
  for (let v = minV; v <= maxV + step / 2; v += step) ticks.push(v);
  const yv = (v: number) => pad.t + ih - ((v - minV) / range) * ih;
  const dscrs = ys.map((y) => y.dscr ?? 0);
  // Right axis shares the left axis's gridlines, so every DSCR label sits on a line (no 1.88x / 0.63x ticks).
  const nDiv = ticks.length - 1;
  const zeroIdx = ticks.findIndex((v) => v === 0);
  const dTarget = Math.max(threshold * 1.4, ...dscrs);
  const dDivs = Math.max(1, nDiv - Math.max(0, zeroIdx));
  const dStep = [0.25, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 5, 10, 20, 50].find((s) => s * dDivs >= dTarget) ?? niceMax(dTarget / dDivs);
  const maxD = dStep * dDivs;
  const dTicks = Array.from({ length: dDivs + 1 }, (_, k) => k * dStep);
  const yd = (d: number) => yv(0) - (Math.max(0, d) / maxD) * (yv(0) - pad.t);
  const bw = iw / ys.length;
  const bar = Math.min(26, bw * 0.32);
  const label = 'Adjusted EBITDA vs. debt service by year with DSCR line. ' + ys.map((y) => 'Year ' + y.year + ': EBITDA ' + usd(y.ebitda) + ', debt service ' + usd(y.debtService) + ', DSCR ' + mult(y.dscr)).join('; ');
  return (
    <figure className="chart" ref={ref}>
      <svg viewBox={'0 0 ' + W + ' ' + H} role="img" aria-label={label}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={yv(v)} y2={yv(v)} stroke={v === 0 ? 'var(--line-2)' : C.grid} />
            <text x={pad.l - 8} y={yv(v) + 4} textAnchor="end" fontSize="11" fill={C.text}>
              {usd(v, { compact: true })}
            </text>
          </g>
        ))}
        {dTicks.map((d) => (
          <text key={d} x={W - pad.r + 8} y={yd(d) + 4} fontSize="11" fill={C.text}>
            {Number(d.toFixed(2)) + 'x'}
          </text>
        ))}
        {ys.map((y, k) => {
          const cx = pad.l + bw * k + bw / 2;
          const e0 = yv(Math.max(0, y.ebitda));
          const e1 = yv(Math.min(0, y.ebitda));
          return (
            <g key={y.year}>
              <rect x={cx - bar - 1} y={e0} width={bar} height={Math.max(1, e1 - e0)} fill={y.ebitda < 0 ? C.neg : C.ebitda} rx="3">
                <title>{'Year ' + y.year + ' adjusted EBITDA: ' + usd(y.ebitda)}</title>
              </rect>
              <rect x={cx + 1} y={yv(y.debtService)} width={bar} height={Math.max(0, yv(0) - yv(y.debtService))} fill={C.ds} rx="3">
                <title>{'Year ' + y.year + ' debt service: ' + usd(y.debtService)}</title>
              </rect>
              <text x={cx} y={H - 12} textAnchor="middle" fontSize="11" fill={C.text}>
                Y{y.year}
              </text>
            </g>
          );
        })}
        <line x1={pad.l} x2={W - pad.r} y1={yd(threshold)} y2={yd(threshold)} stroke={C.danger} strokeDasharray="5 4" />
        <text x={pad.l + 6} y={yd(threshold) - 6} fontSize="11" fontWeight="600" fill={C.danger} stroke="var(--surface)" strokeWidth="4" paintOrder="stroke">
          {threshold.toFixed(2)}x lender minimum
        </text>
        <polyline
          fill="none"
          stroke={C.line}
          strokeWidth="2.5"
          points={ys
            .filter((y) => y.dscr !== null)
            .map((y) => pad.l + bw * (y.year - 1) + bw / 2 + ',' + yd(y.dscr as number))
            .join(' ')}
        />
        {ys.map((y) =>
          y.dscr === null ? null : (
            <circle key={y.year} cx={pad.l + bw * (y.year - 1) + bw / 2} cy={yd(y.dscr)} r="4" fill="var(--surface)" stroke={y.dscr < threshold ? C.danger : C.line} strokeWidth="2.5">
              <title>{'Year ' + y.year + ' DSCR: ' + mult(y.dscr)}</title>
            </circle>
          ),
        )}
      </svg>
      <figcaption className="legend">
        <span><i style={{ background: C.ebitda }} /> Adj. EBITDA</span>
        <span><i style={{ background: C.ds }} /> Debt service</span>
        <span><i className="line" style={{ background: C.line }} /> DSCR (right axis)</span>
      </figcaption>
    </figure>
  );
}

export function DebtChart({ m }: { m: ModelResult }) {
  const pts = [{ year: 0, s: m.su.seniorLoan, n: m.su.sellerNote }, ...m.years.map((y) => ({ year: y.year, s: y.seniorBalance, n: y.sellerBalance }))];
  const [ref, W] = useWidth();
  const H = 220;
  const pad = { l: 56, r: 16, t: 12, b: 30 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const maxV = niceMax(Math.max(1, ...pts.map((p) => p.s + p.n)));
  const y = (v: number) => pad.t + ih - (v / maxV) * ih;
  const bw = iw / pts.length;
  const bar = Math.min(34, bw * 0.6);
  return (
    <figure className="chart" ref={ref}>
      <svg viewBox={'0 0 ' + W + ' ' + H} role="img" aria-label={'Debt balances by year. ' + pts.map((p) => 'Year ' + p.year + ': senior ' + usd(p.s) + ', seller note ' + usd(p.n)).join('; ')}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={pad.l} x2={W - pad.r} y1={y(f * maxV)} y2={y(f * maxV)} stroke={C.grid} />
            <text x={pad.l - 8} y={y(f * maxV) + 4} textAnchor="end" fontSize="11" fill={C.text}>
              {usd(f * maxV, { compact: true })}
            </text>
          </g>
        ))}
        {pts.map((p, k) => {
          const cx = pad.l + bw * k + bw / 2;
          return (
            <g key={p.year}>
              <rect x={cx - bar / 2} y={y(p.s)} width={bar} height={y(0) - y(p.s)} fill={C.senior} rx="2" />
              <rect x={cx - bar / 2} y={y(p.s + p.n)} width={bar} height={y(p.s) - y(p.s + p.n)} fill={C.seller} rx="2" />
              <text x={cx} y={H - 10} textAnchor="middle" fontSize="11" fill={C.text}>
                {p.year === 0 ? 'Close' : 'Y' + p.year}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="legend">
        <span><i style={{ background: C.senior }} /> {m.inputs.seniorType === 'sba' ? 'SBA 7(a)' : 'Senior loan'}</span>
        <span><i style={{ background: C.seller }} /> Seller note</span>
      </figcaption>
    </figure>
  );
}

export function ExitBridge({ m }: { m: ModelResult }) {
  const r = m.returns;
  const steps = [
    { label: 'Enterprise value', v: r.enterpriseValue, kind: 'total' as const },
    { label: 'Exit costs', v: -r.exitCosts, kind: 'delta' as const },
    { label: 'Repay senior', v: -r.debtPayoff, kind: 'delta' as const },
    { label: 'Repay seller note', v: -r.sellerPayoff, kind: 'delta' as const },
    ...(r.addOnDebtPayoff > 0 ? [{ label: 'Repay add-on debt', v: -r.addOnDebtPayoff, kind: 'delta' as const }] : []),
    { label: 'Retained cash', v: r.cashAtExit, kind: 'delta' as const },
    { label: 'Equity value', v: r.equityValue, kind: 'total' as const },
  ];
  let run = 0;
  const bars = steps.map((s) => {
    if (s.kind === 'total') {
      run = s.v;
      return { ...s, a: 0, b: s.v };
    }
    const a = run;
    run += s.v;
    return { ...s, a, b: run };
  });
  const [ref, W] = useWidth();
  const H = 230;
  const pad = { l: 120, r: 80, t: 8, b: 8 };
  const iw = W - pad.l - pad.r;
  const rowH = (H - pad.t - pad.b) / bars.length;
  const lo = Math.min(0, ...bars.map((b) => Math.min(b.a, b.b)));
  const hi = Math.max(1, ...bars.map((b) => Math.max(b.a, b.b)));
  const x = (v: number) => pad.l + ((v - lo) / (hi - lo)) * iw;
  return (
    <figure className="chart" ref={ref}>
      <svg viewBox={'0 0 ' + W + ' ' + H} role="img" aria-label={'Exit bridge: ' + steps.map((s) => s.label + ' ' + usd(s.v)).join(', ')}>
        <line x1={x(0)} x2={x(0)} y1={pad.t} y2={H - pad.b} stroke={C.grid} />
        {bars.map((b, k) => {
          const y0 = pad.t + k * rowH + rowH * 0.18;
          const h = rowH * 0.64;
          const fill = b.kind === 'total' ? C.equity : b.v < 0 ? C.neg : C.pos;
          return (
            <g key={b.label}>
              <text x={pad.l - 8} y={y0 + h / 2 + 4} textAnchor="end" fontSize="12" fill={C.text}>
                {b.label}
              </text>
              <rect x={Math.min(x(b.a), x(b.b))} y={y0} width={Math.max(1, Math.abs(x(b.b) - x(b.a)))} height={h} fill={fill} rx="2" />
              <text x={Math.max(x(b.a), x(b.b)) + 6} y={y0 + h / 2 + 4} fontSize="12" fill={C.text} fontWeight={b.kind === 'total' ? 700 : 400}>
                {usd(b.v, { compact: true })}
              </text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

export function CapStack({ m }: { m: ModelResult }) {
  const parts = m.su.sources.filter((s) => s.amount > 0.5);
  const total = parts.reduce((s, p) => s + p.amount, 0) || 1;
  const colors = [C.senior, C.seller, C.equity, 'var(--c-searcher)'];
  return (
    <div className="capstack" role="img" aria-label={'Capital stack: ' + parts.map((p) => p.label + ' ' + ((p.amount / total) * 100).toFixed(0) + '%').join(', ')}>
      <div className="capstack__bar">
        {m.su.sources.map((p, k) =>
          p.amount > 0.5 ? <span key={p.label} style={{ width: (p.amount / total) * 100 + '%', background: colors[k] }} title={p.label} /> : null,
        )}
      </div>
      <div className="legend">
        {m.su.sources.map((p, k) =>
          p.amount > 0.5 ? (
            <span key={p.label}>
              <i style={{ background: colors[k] }} /> {p.label} {((p.amount / total) * 100).toFixed(0)}%
            </span>
          ) : null,
        )}
      </div>
    </div>
  );
}

/** Horizontal waterfall for any bridge: 'start'/'end' are totals, 'step' items float from the running total. */
export function BridgeChart({ items, label, highlight }: { items: { key: string; label: string; amount: number; kind: 'start' | 'step' | 'end' }[]; label: string; highlight?: string[] }) {
  // Each bar starts where the previous one ended (a = previous running total, b = new running total).
  const bars: ((typeof items)[number] & { a: number; b: number })[] = [];
  for (const s of items) {
    const prev = bars.length ? bars[bars.length - 1].b : 0;
    bars.push(s.kind !== 'step' ? { ...s, a: 0, b: s.amount } : { ...s, a: prev, b: prev + s.amount });
  }
  const [ref, W] = useWidth();
  const rowH = 26;
  const narrow = W < 520;
  const pad = { l: narrow ? 150 : 250, r: 70, t: 6, b: 6 };
  const H = pad.t + pad.b + rowH * bars.length;
  const iw = Math.max(40, W - pad.l - pad.r);
  const lo = Math.min(0, ...bars.map((b) => Math.min(b.a, b.b)));
  const hi = Math.max(1, ...bars.map((b) => Math.max(b.a, b.b)));
  const x = (v: number) => pad.l + ((v - lo) / (hi - lo)) * iw;
  return (
    <figure className="chart" ref={ref}>
      <svg viewBox={'0 0 ' + W + ' ' + H} role="img" aria-label={label + ': ' + items.map((s) => s.label + ' ' + usd(s.amount)).join(', ')}>
        <line x1={x(0)} x2={x(0)} y1={pad.t} y2={H - pad.b} stroke={C.grid} />
        {bars.map((b, k) => {
          const y0 = pad.t + k * rowH + 4;
          const h = rowH - 8;
          const hl = highlight?.includes(b.key);
          const fill = b.kind !== 'step' ? C.equity : hl ? 'var(--c-ebitda)' : b.amount < 0 ? C.neg : C.pos;
          const text = narrow && b.label.length > 24 ? b.label.slice(0, 22) + '…' : b.label;
          return (
            <g key={b.key}>
              <text x={pad.l - 8} y={y0 + h / 2 + 4} textAnchor="end" fontSize="12" fill={C.text} fontWeight={b.kind === 'step' ? 400 : 700}>
                {text}
              </text>
              <rect x={Math.min(x(b.a), x(b.b))} y={y0} width={Math.max(1, Math.abs(x(b.b) - x(b.a)))} height={h} fill={fill} rx="2" />
              <text x={Math.max(x(b.a), x(b.b)) + 6} y={y0 + h / 2 + 4} fontSize="12" fill={C.text} fontWeight={b.kind === 'step' ? 400 : 700}>
                {(b.kind === 'step' && b.amount > 0 ? '+' : '') + usd(b.amount, { compact: true })}
              </text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
