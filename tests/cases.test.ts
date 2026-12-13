import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CASES, findCaseVariant } from '../src/model/cases';
import { redFlags } from '../src/model/flags';
import { runModel } from '../src/model/model';
import { dscrThreshold } from '../src/model/montecarlo';

const sba = JSON.parse(readFileSync('public/data/sba-7a.json', 'utf8'));
const run = (id: string, v: string) => {
  const found = findCaseVariant(id + '.' + v)!;
  const m = runModel(found.variant.inputs);
  return { m, flags: redFlags(m), th: dscrThreshold(found.variant.inputs) };
};

describe('case studies: real SBA statistics', () => {
  for (const c of CASES) {
    it(c.id + ' constants match public/data/sba-7a.json', () => {
      const n = sba.naics[c.stats.naics];
      expect(n.name).toBe(c.stats.name);
      expect(c.stats.chargeOffRate).toBeCloseTo(n.all.co.rate, 3);
      expect(c.stats.resolved).toBe(n.all.co.resolved);
      expect(c.stats.acqMedianLoan).toBe(n.acq.p50);
      expect(c.stats.acqP75Loan).toBe(n.acq.p75);
      expect(c.stats.acqLoans).toBe(n.acq.n);
      expect(c.stats.allLoansRate).toBeCloseTo(sba.national.all.co.rate, 3);
    });
    it(c.id + ' is labeled illustrative, and every variant is a sane deal', () => {
      for (const v of c.variants) {
        expect(v.inputs.isExample).toBe(true);
        expect(v.inputs.exampleNote).toMatch(/invented/i);
        const m = runModel(v.inputs);
        expect(Number.isFinite(m.sde) && m.sde > 0).toBe(true);
        expect(m.su.totalUses).toBeGreaterThan(0);
      }
    });
  }
  it('share-link keys resolve, defaulting to the first variant', () => {
    expect(findCaseVariant('pest')?.variant.id).toBe(CASES[0].variants[0].id);
    expect(findCaseVariant('grill.qoe')?.variant.id).toBe('qoe');
    expect(findCaseVariant('nope')).toBeNull();
    expect(findCaseVariant(null)).toBeNull();
  });
});

describe('case studies: the story each one tells is true in the model', () => {
  it('1. the pest control deal clears the lender test with room, in the downside too, and has no high flag', () => {
    const { m, flags, th } = run('pest', 'listed');
    expect(m.historicalDscr!).toBeGreaterThan(th + 0.4);
    expect(runModel({ ...m.inputs, scenario: 'down' }).minDscr!).toBeGreaterThan(th);
    expect(flags.filter((f) => f.severity === 'high')).toHaveLength(0);
    expect(m.su.sellerNote).toBeGreaterThan(0);
  });
  it('2. the restaurant clears DSCR on the seller numbers and fails it after the quality-of-earnings review', () => {
    const l = run('grill', 'listed');
    const q = run('grill', 'qoe');
    expect(l.m.historicalDscr!).toBeGreaterThanOrEqual(l.th);
    expect(q.m.historicalDscr!).toBeLessThan(q.th);
    expect(q.m.inputs.purchasePrice).toBe(l.m.inputs.purchasePrice);
    expect(q.m.sde).toBeLessThan(l.m.sde);
    expect(l.m.addbackTotal / l.m.sde).toBeGreaterThan(0.4);
    expect(l.flags.some((f) => f.severity === 'high')).toBe(true);
  });
  it('3. the body shop fails as first structured, and passes with a standby seller note at the same price', () => {
    const b = run('collision', 'bank-no');
    const r = run('collision', 'restructured');
    expect(r.m.inputs.purchasePrice).toBe(b.m.inputs.purchasePrice);
    expect(b.m.historicalDscr!).toBeLessThan(b.th);
    expect(r.m.historicalDscr!).toBeGreaterThanOrEqual(r.th + 0.15);
    expect(b.m.su.sellerNote).toBe(0);
    expect(r.m.su.sellerNote).toBeGreaterThan(0);
    expect(r.m.inputs.sellerNoteStandbyYears).toBeGreaterThanOrEqual(10);
    // the buyer's cash is about the same either way: the note replaces bank debt, not equity
    expect(Math.abs(r.m.su.totalEquity - b.m.su.totalEquity) / b.m.su.totalEquity).toBeLessThan(0.1);
  });
});
