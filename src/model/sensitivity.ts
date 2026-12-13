import { runModel } from './model';
import { normalizeInputs } from './limits';
import type { DealInputs, ModelResult } from './types';

export interface Grid {
  title: string;
  rowLabel: string;
  colLabel: string;
  rows: number[];
  cols: number[];
  values: (number | null)[][];
  metric: 'irr' | 'dscr';
  baseRow: number;
  baseCol: number;
}

const steps = (center: number, step: number, n = 2) => Array.from({ length: 2 * n + 1 }, (_, k) => +(center + (k - n) * step).toFixed(6));

export function purchaseVsExit(raw: DealInputs, base: ModelResult): Grid | null {
  const inputs = normalizeInputs(raw);
  if (base.adjEbitda <= 0) return null;
  const m0 = inputs.purchasePrice / base.adjEbitda;
  const e0 = inputs.exitMultiple;
  const rows = steps(m0, 0.5);
  const cols = steps(e0, 0.5);
  const values = rows.map((m) =>
    cols.map((e) => runModel({ ...inputs, purchasePrice: m * base.adjEbitda, exitMultiple: e }).headlineIrr),
  );
  return { title: 'IRR: purchase multiple vs. exit multiple', rowLabel: 'Purchase (x adj. EBITDA)', colLabel: 'Exit multiple (x EBITDA)', rows, cols, values, metric: 'irr', baseRow: 2, baseCol: 2 };
}

export function growthVsMargin(raw: DealInputs): Grid {
  const inputs = normalizeInputs(raw);
  const rows = steps(inputs.revenueGrowth, 0.02);
  const cols = steps(inputs.marginChange, 0.005);
  const values = rows.map((g) => cols.map((m) => runModel({ ...inputs, revenueGrowth: g, marginChange: m }).headlineIrr));
  return { title: 'IRR: revenue growth vs. margin change per year', rowLabel: 'Revenue growth / yr', colLabel: 'EBITDA margin change (pts / yr)', rows, cols, values, metric: 'irr', baseRow: 2, baseCol: 2 };
}

export function priceVsRate(raw: DealInputs, base: ModelResult): Grid | null {
  const inputs = normalizeInputs(raw);
  if (base.adjEbitda <= 0) return null;
  const m0 = inputs.purchasePrice / base.adjEbitda;
  const rows = steps(m0, 0.5);
  const rate0 = inputs.seniorType === 'sba' ? inputs.primeRate : inputs.conventionalRate;
  const cols = steps(rate0, 0.01);
  const values = rows.map((m) =>
    cols.map((r) => {
      const over = inputs.seniorType === 'sba' ? { primeRate: r } : { conventionalRate: r };
      return runModel({ ...inputs, purchasePrice: m * base.adjEbitda, ...over }).year1Dscr;
    }),
  );
  return {
    title: 'Year-1 DSCR: purchase multiple vs. ' + (inputs.seniorType === 'sba' ? 'Prime rate' : 'loan rate'),
    rowLabel: 'Purchase (x adj. EBITDA)',
    colLabel: inputs.seniorType === 'sba' ? 'Prime rate (spread held constant)' : 'Senior loan rate',
    rows,
    cols,
    values,
    metric: 'dscr',
    baseRow: 2,
    baseCol: 2,
  };
}
