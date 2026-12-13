import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ANALYTICS_EVENTS, cleanCode, cleanReferrer, countUrl, privacySentence } from '../src/analyticsCore';
import { encodeDeal } from '../src/model/share';
import { SAMPLES } from '../src/model/samples';

describe('analytics (GoatCounter, optional)', () => {
  it('accepts only a plausible site code, so a bad config value cannot point requests elsewhere', () => {
    expect(cleanCode('searchcase')).toBe('searchcase');
    expect(cleanCode(' My-Site ')).toBe('my-site');
    for (const bad of ['', undefined, null, 'a', 'x.evil.com', 'a/b', 'evil.com/x#', '-lead', 'trail-', 'sp ace', 'a'.repeat(50)]) expect(cleanCode(bad), String(bad)).toBe('');
  });

  it('a page view carries only the path and the other site that referred it, never the #hash or a query', () => {
    const deal = encodeDeal(SAMPLES[0].inputs);
    const u = new URL(countUrl('searchcase', { path: '/searchcase/app/', referrer: cleanReferrer('https://t.co/abc?utm=1#frag', 'https://hellomate2.github.io') }));
    expect(u.origin).toBe('https://searchcase.goatcounter.com');
    expect(u.pathname).toBe('/count');
    expect([...u.searchParams.keys()].sort()).toEqual(['p', 'r']);
    expect(u.searchParams.get('p')).toBe('/searchcase/app/');
    expect(u.searchParams.get('r')).toBe('https://t.co/abc');
    expect(u.href).not.toContain(deal.slice(0, 20));
  });

  it('referrers from the site itself or non-web schemes are dropped', () => {
    expect(cleanReferrer('https://hellomate2.github.io/searchcase/', 'https://hellomate2.github.io')).toBe('');
    expect(cleanReferrer('android-app://com.twitter.android', 'https://x.com')).toBe('');
    expect(cleanReferrer('not a url', 'https://x.com')).toBe('');
    expect(cleanReferrer('', 'https://x.com')).toBe('');
  });

  it('an event is only its fixed name: no deal data, no free text', () => {
    expect(ANALYTICS_EVENTS).toEqual(['example-opened', 'deal-created', 'listing-pasted', 'optimizer-run', 'compare-used', 'loi-generated', 'loan-package-generated', 'investor-onepager-opened', 'excel-export', 'lender-package-export', 'share-link-copied', 'landing-example-cta', 'landing-own-listing-cta']);
    for (const e of ANALYTICS_EVENTS) {
      const u = new URL(countUrl('searchcase', { path: '/app/', event: e }));
      expect(u.searchParams.get('p')).toBe(e);
      expect(u.searchParams.get('e')).toBe('true');
      expect([...u.searchParams.keys()].sort()).toEqual(['e', 'p', 't']);
    }
  });

  it('the track() calls in the app only use names from the list', () => {
    const src = ['src/App.tsx', 'src/ui/Compare.tsx', 'src/landing/landing.ts', 'index.html'].map((f) => readFileSync(f, 'utf8')).join('\n');
    const used = new Set([...src.matchAll(/track\('([a-z-]+)'\)/g)].map((m) => m[1]).concat([...src.matchAll(/(?:optimize|loi|package|investor): '([a-z-]+)'/g)].map((m) => m[1]), [...src.matchAll(/data-event="([a-z-]+)"/g)].map((m) => m[1])));
    for (const n of used) expect(ANALYTICS_EVENTS as readonly string[], n).toContain(n);
    for (const must of ['example-opened', 'deal-created', 'listing-pasted', 'optimizer-run', 'compare-used', 'loi-generated', 'loan-package-generated', 'excel-export', 'share-link-copied']) expect(used.has(must), must).toBe(true);
  });

  it('the privacy sentence is honest in both states', () => {
    expect(privacySentence(false)).toContain('no analytics');
    expect(privacySentence(true)).toContain('GoatCounter');
    expect(privacySentence(true)).toContain('never leaves your browser');
    expect(privacySentence(true)).not.toContain('no analytics');
  });

  it('the workflow passes the code from a repository variable, never a hard-coded value', () => {
    const wf = readFileSync('.github/workflows/pages.yml', 'utf8');
    expect(wf).toContain('VITE_GOATCOUNTER_CODE: ${{ vars.GOATCOUNTER_CODE }}');
  });
});
