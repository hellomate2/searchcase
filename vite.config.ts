import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { cleanCode, privacySentence } from './src/analyticsCore.ts';

// Absolute site URL for link previews (og:image must be absolute for most crawlers).
// Set SITE_URL when building for a real host, e.g. SITE_URL=https://you.github.io/searchcase npm run build.
// Without it the tags fall back to relative paths, which still work for local previews.
const SITE_URL = (process.env.SITE_URL ?? '').replace(/\/+$/, '');
const ANALYTICS_ON = cleanCode(process.env.VITE_GOATCOUNTER_CODE) !== '';
function linkPreview(): Plugin {
  return {
    name: 'searchcase-link-preview',
    // The landing page sits at the root and the modeler at /app/, so relative fallbacks depend on the page.
    transformIndexHtml: (html, ctx) => {
      const sub = ctx.path.replace(/^\//, '').replace(/index\.html$/, '');
      const up = sub ? '../'.repeat(sub.split('/').filter(Boolean).length) : './';
      return html.replaceAll('%OG_IMAGE%', SITE_URL ? SITE_URL + '/og.png' : up + 'og.png').replaceAll('%PRIVACY_SENTENCE%', privacySentence(ANALYTICS_ON)).replaceAll('%SITE_URL%', SITE_URL ? SITE_URL + '/' + sub : './');
    },
  };
}

// Inlines each page's stylesheets into its HTML at build time. A <link rel=stylesheet> blocks first paint and costs a
// network round trip; the CSS here is small (about 14 KB gzipped for the app), so inlining it removes the round trip
// from the critical path (it was the main Lighthouse mobile LCP cost). The CSS files stay in dist/ for lazy chunks.
function inlineCss(): Plugin {
  return {
    name: 'searchcase-inline-css',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const bundle = ctx.bundle;
        if (!bundle) return html;
        return html.replace(/<link rel="stylesheet"[^>]*href="([^"]+\.css)"[^>]*>/g, (tag, href: string) => {
          const name = href.replace(/^.*\/assets\//, 'assets/');
          const asset = bundle[name];
          if (!asset || asset.type !== 'asset') return tag;
          const dir = href.slice(0, href.indexOf('assets/') + 'assets/'.length);
          const css = String(asset.source)
            // url(./font.woff2) was relative to the CSS file; make it relative to the HTML page instead.
            .replace(/url\((['"]?)(?!data:|https?:|\/|#)\.?\/?([^'")]+)\1\)/g, (_m, q: string, p: string) => 'url(' + q + dir + p + q + ')')
            .replace(/<\/style/gi, '<\\/style');
          return '<style>' + css + '</style>';
        });
      },
    },
  };
}

// Content-Security-Policy for production hosts. Kept identical to vercel.json and netlify.toml (a unit test checks),
// and applied to `vite preview` so the e2e suite runs under the same policy.
export const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.goatcounter.com; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'";

// base './' so the built site works from any static host or sub-path (GitHub Pages, S3, Netlify, Vercel, a zip).
export default defineConfig({
  base: './',
  plugins: [react(), linkPreview(), inlineCss()],
  // Two pages: the landing page at / and the modeler at /app/.
  build: {
    chunkSizeWarningLimit: 1200,
    rollupOptions: { input: { landing: fileURLToPath(new URL('./index.html', import.meta.url)), app: fileURLToPath(new URL('./app/index.html', import.meta.url)) } },
  },
  preview: { headers: { 'Content-Security-Policy': CSP } },
  test: { include: ['tests/**/*.test.ts'] },
} as never);
