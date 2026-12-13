# Deploying SearchCase

SearchCase is a static site: a landing page at `/` and the modeler at `/app/`. There is no server, database or API. Deal data lives in the browser (local storage) and in share links after the `#`, which browsers never send to a server.

## What is already set up

| Item | Where | Notes |
|---|---|---|
| Base path | `vite.config.ts` (`base: './'`) | Every asset path is relative, so the same build works at a domain root, a sub-path (`/searchcase/`) or from a zip. |
| Link previews | `index.html`, `app/index.html` | `og:title`, `og:description`, `og:image` (1200x630), `twitter:card=summary_large_image`, image alt text. |
| Preview image | `public/og.png` (copy: `docs/launch/og-image.png`) | Built from the real modeler by `node scripts/og-image.mjs`. |
| Icons | `public/favicon.svg`, `favicon-32.png`, `apple-touch-icon.png` | PNGs are rendered from the SVG by the same script. |
| Security headers | `netlify.toml`, `vercel.json`, `vite.config.ts` | Same Content-Security-Policy in all three (a unit test keeps them in sync): connections only to the site itself, no third-party scripts. |
| CI deploy | `.github/workflows/pages.yml` | Runs the unit tests, builds with the right `SITE_URL`, deploys to GitHub Pages. |

## The one thing you must set: SITE_URL

X, LinkedIn and Slack need an **absolute** `og:image` URL. Build with the final public URL, without a trailing slash:

```bash
npm ci
SITE_URL=https://YOUR-DOMAIN npm run build    # output: dist/
```

Without `SITE_URL` the build still works, but the image tags fall back to relative paths and **the X card will show no image**. The prebuilt `dealscout-dist.zip` was built without it, so rebuild it with your URL before you deploy.

## Optional: usage counts (GoatCounter)

1. Create a free site at https://www.goatcounter.com/signup (site code = the part before `.goatcounter.com`).
2. Set the code: GitHub repo → Settings → Secrets and variables → Actions → Variables → `GOATCOUNTER_CODE`. Or locally: `VITE_GOATCOUNTER_CODE=yourcode SITE_URL=… npm run build`.
3. Re-run the Pages workflow. The dashboard is `https://<code>.goatcounter.com`. With no code, nothing is sent and the page says the site uses no analytics.

## Option A: GitHub Pages (free; needs a GitHub account)

1. Create a repository and push this folder to `main`.
2. Repository Settings → Pages → Source: **GitHub Actions**.
3. The workflow builds with `SITE_URL=https://<owner>.github.io/<repo>` and deploys. The site is at that URL; the modeler is at `/app/`.

GitHub Pages cannot set custom response headers, so the CSP in `netlify.toml`/`vercel.json` does not apply there. The site works the same; you just do not get the extra header.

## Option B: Netlify (free tier; needs a Netlify account)

- **Git:** "Add new site" → import the repository. `netlify.toml` supplies the build command (`npm run build`), the publish folder (`dist`) and the headers. Add `SITE_URL` under Site settings → Environment variables, then redeploy.
- **CLI:** `npx netlify-cli deploy --prod --dir dist` after `netlify login` and a build with `SITE_URL` set.

## Option C: Vercel (free tier; needs a Vercel account)

Import the repository. `vercel.json` sets the framework, build command, output directory and headers. Add `SITE_URL` as an environment variable (Production) and redeploy. CLI: `npx vercel --prod` after `vercel login`.

## Option D: Cloudflare Pages (free; needs a Cloudflare account)

Build command `npm run build`, output `dist`, environment variable `SITE_URL`. To get the CSP header there, copy the header block from `netlify.toml` into a `public/_headers` file (same format).

## Checks after deploying (5 minutes)

1. `https://YOUR-DOMAIN/` loads the landing page; **Try an example deal** opens `/app/#example=hvac` with numbers.
2. `https://YOUR-DOMAIN/og.png` opens the preview image (1200x630).
3. View source on `/`: `og:image` and `twitter:image` are absolute `https://` URLs.
4. Paste the URL into a draft post on X (do not send it) and confirm the large-image card appears.
5. In the modeler, **Copy share link** and open the copied link in a private window: the same deal loads.
6. DevTools → Network: no requests to any other domain.

## Launch assets

All in `docs/launch/`:

- `searchcase-demo-1920x1080.mp4` (about 37 s) and `searchcase-demo-1080x1350.mp4` (vertical cut). Rebuild: `node scripts/launch-video.mjs wide` / `tall` with `npx vite preview --port 4317` running.
- `01-model.png`, `02-optimizer.png`, `03-compare.png`, `04-loan-package.png` (1600x900). Rebuild: `node scripts/launch-images.mjs`.
- `og-image.png` (1200x630). Rebuild: `node scripts/og-image.mjs`.

Every deal shown is one of the app's labeled, invented examples; every number is computed live by the app.
