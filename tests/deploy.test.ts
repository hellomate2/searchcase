import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Deploy configs: same CSP everywhere, relative base, link-preview tags, license and privacy note present.
const root = new URL('../', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8');

describe('deploy readiness', () => {
  const vite = read('vite.config.ts');
  const csp = /export const CSP = "([^"]+)"/.exec(vite)![1];

  it('uses one Content-Security-Policy in vite preview, vercel.json and netlify.toml, with no third-party origins', () => {
    const vercel = JSON.parse(read('vercel.json')) as { headers: { source: string; headers: { key: string; value: string }[] }[] };
    const v = vercel.headers.flatMap((h) => h.headers).find((h) => h.key === 'Content-Security-Policy')!.value;
    expect(v).toBe(csp);
    expect(read('netlify.toml')).toContain('Content-Security-Policy = "' + csp + '"');
    expect(csp).toContain("connect-src 'self'");
    // The only allowed outside origin is GoatCounter's count image (img-src); scripts and connections stay on this site.
    expect([...csp.matchAll(/https?:\/\/[^\s;]+/g)].map((x) => x[0])).toEqual(['https://*.goatcounter.com']);
    expect(/img-src[^;]*https:\/\/\*\.goatcounter\.com/.test(csp)).toBe(true);
    expect(/(script|connect|default)-src[^;]*https?:/.test(csp)).toBe(false);
  });

  it('builds with a relative base so GitHub Pages sub-paths work', () => {
    expect(vite).toContain("base: './'");
    const wf = read('.github/workflows/pages.yml');
    expect(wf).toContain('actions/deploy-pages');
    expect(wf).toContain('path: dist');
  });

  it('has link-preview tags, an OG image of 1200x630 and the privacy and license files', () => {
    const html = read('index.html');
    for (const t of ['og:title', 'og:description', 'og:image', 'twitter:card']) expect(html).toContain(t);
    const png = readFileSync(new URL('public/og.png', root));
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
    expect(read('LICENSE')).toContain('MIT License');
    expect(read('PRIVACY.md')).toContain('GoatCounter');
    expect(read('PRIVACY.md')).toContain('never leaves your browser');
  });
});
