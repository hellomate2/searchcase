// Pure financial math helpers. No DOM, no React. Mirrors Excel semantics where noted.

/** Excel PMT(rate, nper, pv) returned as a positive payment for a positive pv. */
export function pmt(rate: number, nper: number, pv: number): number {
  if (nper <= 0 || pv === 0) return 0;
  // expm1/log1p keep precision for tiny rates; (1+r)^n - 1 underflows to 0 for r near 0 (found by property tests).
  const g = rate > -1 ? Math.expm1(nper * Math.log1p(rate)) : Math.pow(1 + rate, nper) - 1;
  if (Math.abs(rate) < 1e-12 || g === 0 || !Number.isFinite(g)) return pv / nper;
  return (pv * rate * (g + 1)) / g;
}

export interface PeriodRow {
  period: number;
  payment: number;
  interest: number;
  principal: number;
  balance: number;
}

/** Level-payment amortization schedule (e.g. monthly SBA 7(a) note). */
export function amortize(principal: number, periodicRate: number, nper: number): PeriodRow[] {
  const rows: PeriodRow[] = [];
  if (principal <= 0 || nper <= 0) return rows;
  const pay = pmt(periodicRate, nper, principal);
  let bal = principal;
  for (let p = 1; p <= nper; p++) {
    const interest = bal * periodicRate;
    let prin = pay - interest;
    if (p === nper) prin = bal; // kill rounding residue
    bal = bal - prin;
    rows.push({ period: p, payment: interest + prin, interest, principal: prin, balance: Math.abs(bal) < 1e-6 ? 0 : bal });
  }
  return rows;
}

/** Excel CUMIPMT/CUMPRINC equivalent (positive numbers) for periods [start, end] inclusive, 1-indexed. */
export function cumulative(principal: number, periodicRate: number, nper: number, start: number, end: number) {
  const rows = amortize(principal, periodicRate, nper);
  let interest = 0;
  let prin = 0;
  for (const r of rows) {
    if (r.period >= start && r.period <= end) {
      interest += r.interest;
      prin += r.principal;
    }
  }
  return { interest, principal: prin };
}

export function npv(rate: number, flows: number[]): number {
  let v = 0;
  for (let i = 0; i < flows.length; i++) v += flows[i] / Math.pow(1 + rate, i);
  return v;
}

/**
 * IRR for evenly spaced cash flows (index 0 = time 0), same convention as Excel IRR().
 * Returns null when the flows have no sign change or no root can be bracketed.
 */
export function irr(flows: number[]): number | null {
  const hasPos = flows.some((f) => f > 1e-9);
  const hasNeg = flows.some((f) => f < -1e-9);
  if (!hasPos || !hasNeg) return null;
  // Bracket a root on (-0.9999, 1000) and bisect; then polish with Newton.
  let lo = -0.9999;
  let hi = 10;
  let fLo = npv(lo, flows);
  let fHi = npv(hi, flows);
  let tries = 0;
  while (fLo * fHi > 0 && tries < 6) {
    hi *= 4;
    fHi = npv(hi, flows);
    tries++;
  }
  if (fLo * fHi > 0) return null;
  for (let i = 0; i < 300; i++) {
    const mid = (lo + hi) / 2;
    const fMid = npv(mid, flows);
    if (Math.abs(fMid) < 1e-10 || hi - lo < 1e-12) return mid;
    if (fLo * fMid < 0) {
      hi = mid;
      fHi = fMid;
    } else {
      lo = mid;
      fLo = fMid;
    }
  }
  return (lo + hi) / 2;
}

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
