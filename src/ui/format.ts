export const usd = (x: number | null | undefined, opts: { compact?: boolean } = {}) => {
  if (x === null || x === undefined || !Number.isFinite(x)) return '–';
  if (opts.compact) {
    const a = Math.abs(x);
    const sign = x < 0 ? '-' : '';
    // Round first so $999,600 reads $1.00M, not $1000K.
    if (a >= 999_500) return sign + '$' + (a / 1e6).toFixed(a >= 9_995_000 ? 1 : 2) + 'M';
    if (a >= 999.5) return sign + '$' + Math.round(a / 1e3) + 'K';
    return sign + '$' + Math.round(a);
  }
  const s = '$' + Math.round(Math.abs(x)).toLocaleString('en-US');
  return x < 0 ? '(' + s + ')' : s;
};
export const pct = (x: number | null | undefined, d = 1) => (x === null || x === undefined || !Number.isFinite(x) ? '–' : (x * 100).toFixed(d) + '%');
export const mult = (x: number | null | undefined, d = 2) => (x === null || x === undefined || !Number.isFinite(x) ? '–' : x.toFixed(d) + 'x');
export const irrText = (x: number | null | undefined, invested = true) => {
  if (!invested) return 'n/a';
  if (x === null || x === undefined) return 'Total loss';
  return pct(x, 1);
};
