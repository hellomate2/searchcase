import { describe, expect, it } from 'vitest';
import { DEFAULT_INPUTS, SAMPLES } from '../src/model';
import { DEFAULT_MC, drawAll, quantile, rng, runModel, simulate, spearman } from '../src/model';

const hvac = SAMPLES.find((s) => s.id === 'hvac')!.inputs;

describe('Monte Carlo', () => {
  it('rng is deterministic for a seed and differs across seeds', () => {
    const a = rng(7);
    const b = rng(7);
    const c = rng(8);
    const xa = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(xa);
    expect(c()).not.toBe(xa[0]);
    for (const x of xa) expect(x >= 0 && x < 1).toBe(true);
  });

  it('same seed gives an identical summary; different seed differs', () => {
    const s1 = simulate(hvac, { ...DEFAULT_MC, runs: 400 });
    const s2 = simulate(hvac, { ...DEFAULT_MC, runs: 400 });
    const s3 = simulate(hvac, { ...DEFAULT_MC, runs: 400, seed: 99 });
    expect(JSON.stringify(s2)).toBe(JSON.stringify(s1));
    expect(s3.irr.p50).not.toBe(s1.irr.p50);
  });

  it('pins a golden value so accidental changes to the sampler show up', () => {
    const d = drawAll(hvac, { ...DEFAULT_MC, runs: 3, seed: 1 });
    expect(d.length).toBe(100); // run count is clamped to the 100 minimum
    const again = drawAll(hvac, { ...DEFAULT_MC, runs: 100, seed: 1 });
    expect(again).toEqual(d);
    expect(d[0].growth).toBeCloseTo(0.08863896236060906, 12);
    expect(d[0].marginChange).toBeCloseTo(0.0062302605903317935, 12);
    expect(d[0].exitMultiple).toBeCloseTo(4.842328145314416, 12);
    expect(d[0].rateShift).toBeCloseTo(-0.001343525350713427, 12);
    // Draws are centered on the deal's own assumptions.
    const many = drawAll(hvac, { ...DEFAULT_MC, runs: 5000, seed: 3 });
    const mean = (f: (x: (typeof many)[number]) => number) => many.reduce((s, x) => s + f(x), 0) / many.length;
    expect(mean((x) => x.growth)).toBeCloseTo(hvac.revenueGrowth, 2);
    expect(mean((x) => x.marginChange)).toBeCloseTo(hvac.marginChange, 3);
    expect(mean((x) => x.rateShift)).toBeCloseTo(0, 2);
    const sd = Math.sqrt(mean((x) => (x.growth - hvac.revenueGrowth) ** 2));
    expect(sd).toBeGreaterThan(0.036);
    expect(sd).toBeLessThan(0.044);
  });

  it('respects the growth/margin correlation', () => {
    const d = drawAll(hvac, { ...DEFAULT_MC, runs: 4000, growthMarginCorr: 0.8 });
    expect(spearman(d.map((x) => x.growth), d.map((x) => x.marginChange))).toBeGreaterThan(0.7);
    const n = drawAll(hvac, { ...DEFAULT_MC, runs: 4000, growthMarginCorr: -0.6 });
    expect(spearman(n.map((x) => x.growth), n.map((x) => x.marginChange))).toBeLessThan(-0.5);
  });

  it('zero volatility collapses to the base case (default overlay off)', () => {
    const s = simulate({ ...hvac, histChargeOffRate: 0 }, { ...DEFAULT_MC, runs: 100, growthSd: 0, marginSd: 0, exitSd: 0, rateSd: 0 });
    const base = runModel(hvac);
    expect(s.irr.p10).toBeCloseTo(base.headlineIrr!, 9);
    expect(s.irr.p90).toBeCloseTo(base.headlineIrr!, 9);
    expect(s.pBreach).toBe(base.years.some((y) => y.dscr !== null && y.dscr < 1.25) ? 1 : 0);
  });

  it('probabilities are coherent', () => {
    const s = simulate(hvac, { ...DEFAULT_MC, runs: 1000 });
    for (const p of [s.pBreach, s.pLoss, s.pWipeout, s.pCashShort, s.pTarget]) expect(p >= 0 && p <= 1).toBe(true);
    expect(s.pWipeout).toBeLessThanOrEqual(s.pLoss);
    expect(s.irr.p10).toBeLessThanOrEqual(s.irr.p50);
    expect(s.irr.p50).toBeLessThanOrEqual(s.irr.p90);
    expect(s.histogram.reduce((a, b) => a + b.count, 0)).toBe(1000);
    expect(s.drivers[0].key).toBeDefined();
  });

  it('more volatility raises the chance of a covenant breach on a levered deal', () => {
    const calm = simulate(hvac, { ...DEFAULT_MC, runs: 800, growthSd: 0.01, marginSd: 0.001 });
    const wild = simulate(hvac, { ...DEFAULT_MC, runs: 800, growthSd: 0.1, marginSd: 0.02 });
    expect(wild.pBreach).toBeGreaterThan(calm.pBreach);
    expect(wild.irr.p90 - wild.irr.p10).toBeGreaterThan(calm.irr.p90 - calm.irr.p10);
  });

  it('works for every sample and the default deal without NaN', () => {
    for (const d of [DEFAULT_INPUTS, ...SAMPLES.map((x) => x.inputs)]) {
      const s = simulate(d, { ...DEFAULT_MC, runs: 200 });
      expect(Number.isFinite(s.irr.p50)).toBe(true);
      expect(Number.isFinite(s.pLoss)).toBe(true);
    }
  });

  it('quantile interpolates', () => {
    expect(quantile([0, 10], 0.5)).toBe(5);
    expect(quantile([1, 2, 3, 4, 5], 0.1)).toBeCloseTo(1.4, 9);
  });

  it('is fast enough to run in the browser', () => {
    const t0 = performance.now();
    simulate(hvac, { ...DEFAULT_MC, runs: 2000 });
    const ms = performance.now() - t0;
    console.log('2000 runs: ' + ms.toFixed(0) + ' ms');
    expect(ms).toBeLessThan(10000);
  });
});
