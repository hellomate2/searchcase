/** Parse "$1.2M", "1,250,000", "$850K", "1.1 million" into dollars. Returns null if no number. */
export function parseMoney(raw: string): number | null {
  const s = raw.replace(/,/g, '').trim();
  const m = s.match(/\$?\s*(-?\d+(?:\.\d+)?)\s*(k|thousand|m|mm|million|b|billion)?\b/i);
  if (!m) return null;
  let v = parseFloat(m[1]);
  const unit = (m[2] || '').toLowerCase();
  if (unit === 'k' || unit === 'thousand') v *= 1e3;
  else if (unit === 'm' || unit === 'mm' || unit === 'million') v *= 1e6;
  else if (unit === 'b' || unit === 'billion') v *= 1e9;
  return Math.round(v);
}
