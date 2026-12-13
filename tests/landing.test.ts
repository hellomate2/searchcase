import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { legacyAppHash } from '../src/landing/hash';
import { DEFAULT_PRIME, PRIME_AS_OF } from '../src/model/sba';
import { quickDeal } from '../src/ui/Welcome';
import { DEFAULT_INPUTS } from '../src/model/defaults';
import { runModel } from '../src/model/model';

const root = new URL('../', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8');
const landing = read('index.html');
const stat = (k: string) => new RegExp('data-stat="' + k + '">([^<]+)<').exec(landing)?.[1];

describe('landing page', () => {
  it('quotes numbers that match the bundled data and model defaults', () => {
    const data = JSON.parse(read('public/data/sba-7a.json')) as { meta: { rows: number }; naics: Record<string, unknown> };
    expect(stat('loans')).toBe(data.meta.rows.toLocaleString('en-US'));
    expect(stat('naics')).toBe(Object.keys(data.naics).length.toLocaleString('en-US'));
    expect(stat('prime')).toBe((DEFAULT_PRIME * 100).toFixed(2) + '%');
    expect(landing).toContain('effective ' + PRIME_AS_OF);
    expect(stat('sop')).toBe('SOP 50 10 8.1');
    expect(stat('tests')).toMatch(/^\d{3}$/);
  });

  it('credits the builder by name and school only, with no outbound links', () => {
    expect(landing).toContain('Built by Dev Lakhani · UC Berkeley');
    const hrefs = [...landing.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs.filter((h) => /^https?:/.test(h))).toEqual([]);
  });

  it('sends old root share links to the modeler and leaves page anchors alone', () => {
    expect(legacyAppHash('#d=abc')).toBe('#d=abc');
    expect(legacyAppHash('#example=hvac')).toBe('#example=hvac');
    expect(legacyAppHash('#view=pipeline&d=x')).toBe('#view=pipeline&d=x');
    expect(legacyAppHash('#faq')).toBeNull();
    expect(legacyAppHash('#features')).toBeNull();
    expect(legacyAppHash('')).toBeNull();
  });
});

describe('quick start', () => {
  it('builds a full, runnable deal from three numbers', () => {
    const i = quickDeal({ price: 1_500_000, revenue: 2_500_000, sde: 450_000, industry: 'hvac', sba: true });
    expect(i.purchasePrice).toBe(1_500_000);
    expect(i.askingPrice).toBe(1_500_000);
    expect(i.reportedEarnings).toBe(450_000);
    expect(i.addbacks).toEqual([]);
    expect(i.seniorType).toBe('sba');
    expect(i.name).toMatch(/acquisition/i);
    const m = runModel(i);
    expect(m.years[0].dscr).toBeGreaterThan(0);
    expect(Number.isFinite(m.su.totalUses)).toBe(true);
  });

  it('falls back to a generic name and keeps every default it was not given', () => {
    const i = quickDeal({ price: 900_000, revenue: 1_200_000, sde: 300_000, industry: '', sba: false });
    expect(i.name).toBe('My first deal');
    expect(i.seniorType).toBe('conventional');
    expect(i.holdYears).toBe(DEFAULT_INPUTS.holdYears);
  });
});
