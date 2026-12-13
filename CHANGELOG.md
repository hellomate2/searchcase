# Changelog

SearchCase was built in twelve phases in December 2026. This log is reconstructed from the repository (feature set, test files, screenshot scripts and docs); where a feature spans phases it is listed once under the phase that introduced it. Versioning: the app is not published to a registry, so entries are by phase rather than by semver.

## Phase 12 follow-up: launch week (Dec 12, 2026)

- **Optional anonymous usage counts** ([GoatCounter](https://www.goatcounter.com), no cookies). Off unless a build sets `VITE_GOATCOUNTER_CODE` (the deploy workflow reads the repository variable `GOATCOUNTER_CODE`). It counts page views with their referrer and 13 fixed events (example opened, deal created, listing pasted, optimizer run, compare used, LOI generated, loan package generated, investor one-pager opened, Excel export, lender package export, share link copied, and the two landing buttons). A request holds the page path (never the `#` part), the referring site's address and an event name, never deal data. Skipped for Do Not Track / Global Privacy Control, localhost and automated browsers. The landing page, app footer, PRIVACY.md and README say so, and say "no analytics" when it is off. The CSP gained `img-src https://*.goatcounter.com`; scripts and connections stay on the site. Code: `src/analytics.ts`, `src/analyticsCore.ts`; tests in `tests/analytics.test.ts`.
- **Copy pass:** removed "in minutes" from the app's meta description, renamed the landing's "Credibility" label to "Sources", and made the Content-Security-Policy sentence accurate.
- Tests: 326 unit and 61 end-to-end.

## Phase 12: launch kit, pipeline board, LOI, share links and a first-run tour (Dec 12, 2026)

- **Launch kit** (`docs/launch/`): a 37-second demo video in 1920x1080 and a 36-second 1080x1350 vertical cut (`searchcase-demo-1920x1080.mp4`, `searchcase-demo-1080x1350.mp4`), recorded from the real app at 30 fps: the question up front, then paste a listing, the model (DSCR 1.68x, IRR 54.3%), the optimizer (1,332 mixes, IRR 54.3% → 69.4%, DSCR 2.03x), the loan package, the investor one-pager and Compare. Four 1600x900 images (`01-model.png` … `04-loan-package.png`), a 1200x630 social card (`og-image.png`, also `public/og.png`) cropped from the real UI, 32px and Apple touch icons, `twitter:image:alt`, and `DEPLOY.md` (GitHub Pages, Netlify, Vercel or Cloudflare Pages; `SITE_URL` is required for absolute social-card URLs). Every deal shown is an invented example and is labeled as one.
- **Landing page, rewritten to sell in five seconds:** "Paste a broker listing. Get the SBA 7(a) loan, the lender's 1.25x DSCR test year by year, the financing mix that passes, and your IRR." A primary **Try an example deal** button opens the HVAC example; "Start with your own listing" opens a blank model. Trust line: free, no sign-up, runs in your browser, deal data stays on your device.
- **Visual cleanup:** gradient headline text, gradient bars and backgrounds, the tilted 3D screenshot, the floating animation and hover lifts are gone; result tiles use a flat surface with a colored left rule. Form placeholders no longer use made-up names.
- **Pipeline board:** stages renamed to Diligence and Passed; each card shows industry, asking price and multiple and a **pass/fail 1.25x DSCR quick screen at the asking price**, plus a pass reason. Cards move with ← → keys when focused (Enter edits), with a screen-reader announcement. A first visit is seeded with the four examples, labeled "Example:" with no notes, broker or dates, removable in one click. Example: HVAC asks $2.10M (4.4x) and passes at **1.57x**.
- **LOI draft:** opens with "A TEMPLATE FOR DISCUSSION, NOT LEGAL ADVICE; HAVE AN ATTORNEY REVIEW IT."; the date and party names are never pre-filled (they print as bracketed blanks); new conditions-to-closing section; the working-capital peg is always in the letter, as a placeholder until diligence sets it; the financing section states the 10-year term at Prime plus a spread. Example: `docs/loi-example-hvac.pdf` (2 pages) and `.docx`.
- **Share links:** the button is now **Copy share link**. Tests check the round trip and that personal guarantor figures never enter a link, including a link crafted to smuggle them in.
- **First-run tour:** five steps (model, optimizer, compare, loan package, pipeline), each switching to its view. Non-modal, keyboard-accessible (focus moves in, Escape closes), skippable, and shown only once and never on a share or example link.
- **Scores** (Lighthouse, mobile / desktop): landing 100 / 100 / 100 / 100 both; pipeline 96 / 100 / 100 / 100 and 100 / 100 / 100 / 100; LOI 97 / 100 / 100 / 100 and 100 / 100 / 100 / 100. axe: 0 violations, now including the seeded pipeline, the card dialog and the first-run tour.
- **Docs:** owner's guide sections 4.18 (pipeline), 4.19 (LOI), 4.20 (share links) and 4.21 (first-run tour), numbers asserted in `tests/guide.test.ts`; screenshots `docs/pipeline.png`, `docs/loi-draft.png`, `docs/first-run-tour.png`.
- Tests: 319 unit (new `tests/pipeline12.test.ts`, `tests/loi12.test.ts`, `tests/share12.test.ts`, guide additions) and 61 end-to-end (new `e2e/phase12.spec.ts` incl. keyboard moves, `e2e/phase12-share.spec.ts`, `e2e/phase12-tour.spec.ts`). Excel reconciliation unchanged at 0 mismatches.

## Phase 11: comparing deals and the investor one-pager (Dec 12, 2026)

- **Compare, rebuilt for the decision.** The Compare view (pick 2 to 4 deals) now offers the three case studies alongside saved deals and the examples, with a one-click "three case studies with the HVAC example". New rows: senior loan, historical DSCR, payback year (first year cumulative cash flow to equity covers the cash in), the industry's SBA charge-off rate, and **SBA constraints pass/fail** (equity injection, $5M cap, 1.25x DSCR on the historical test and every year, no earnout; the optimizer's own tests applied to each deal as structured, with the first failure shown). IRR and MOIC rows are labeled as the buyer's. A **verdict** names the strongest deal from the computed numbers only: the highest risk-adjusted score among the deals that pass every SBA test, the rows it leads, why a higher-IRR deal is not the pick, and why each failing deal fails. Example: pest control (3.77x, 1.82x historical DSCR, 57.5% IRR, score 97) over HVAC (70), the restructured collision shop (33) and the grill after QoE (0, fails at 1.09x). Code: `src/model/compare.ts`, `src/ui/Compare.tsx`.
- **Investor one-pager** (new view, *Documents → Investor one-pager (PDF)*, `#view=investor`): a one-page "Deal summary for investors". Thesis fields (thesis, why it is for sale, value-creation plan, operator, the ask, prepared by) are the searcher's words, saved in the browser; blanks print as "To be written by the searcher." The rest comes from the model: headline numbers, sources and uses, returns, DSCR by year, key risks (coverage and its EBITDA cushion, the industry charge-off rate against the 7.29% 7(a) average, customer concentration as entered, up to two other high-severity flags), and the optimizer's pick only when the optimizer has run on this exact deal. Prints to one Letter page (checked by the generator script). Example: `docs/investor-onepager-example.pdf` and `.png` (HVAC, thesis left blank). Code: `src/model/investorOnePager.ts`, `src/ui/InvestorOnePager.tsx`.
- **Fixes:** the optimizer's DSCR failure now reads "Historical DSCR is 0.61x, below the 1.25x the lender needs every year." (no repeated figure), with a wording test; the shared empty-state heading is now an h2, which fixes Lighthouse's heading-order audit on the empty Compare view (accessibility 98 to 100).
- **Scores** (Lighthouse, mobile / desktop): investor one-pager 97 / 100 / 100 / 100 and 100 / 100 / 100 / 100; Compare 97 / 100 / 100 / 100 and 100 / 100 / 100 / 100. axe: 0 violations, now including the populated Compare view and the one-pager (light and dark).
- **Docs:** owner's guide sections 4.16 (compare) and 4.17 (one-pager), numbers asserted in `tests/guide.test.ts`; screenshots `docs/compare-cases.png`, `docs/investor-onepager.png`, refreshed `docs/optimizer-infeasible.png`.
- Tests: 304 unit (new `tests/compare.test.ts`: SBA pass/fail against a hand check, earnout and conventional cases, payback by hand, best-value highlighting, the verdict text, a higher-IRR deal that fails, no deal passing; `tests/investorOnePager.test.ts`: blank thesis, sanitizing, each risk rule, the pick wording) and 56 end-to-end (new `e2e/phase11.spec.ts`). Excel reconciliation unchanged at 0 mismatches.

## Phase 10: the deal structure optimizer and listing import (Dec 12, 2026)

- **Deal structure optimizer** (new view, *Optimize* in the nav, `#view=optimize`): searches cash equity (5%–40% of project cost), seller-note size (up to the user's limit, 30% by default) and standby length (none, 2 years, full term), 1,332 structures for the HVAC example, against hard constraints: the SBA equity-injection minimum of 10% of total project cost including the financed fee (SOP 50 10 8.1, Appendix 15; a seller note on full standby counts toward it, up to half of the requirement), the $5,000,000 7(a) loan cap, DSCR of at least 1.25x on the lender's basis in every year, and the seller-note limits. Earnouts are removed, because 7(a) does not allow them. Ranks by buyer IRR or by least cash in, draws the **equity-in vs IRR frontier**, tabulates the best structures against the current one (with the downside-scenario DSCR as a thin-cushion warning), explains every failing structure in dollars and ratios, and applies a structure with one click. When nothing passes it names the binding constraint and offers the highest price at which a structure does pass. Search is a grid, not a continuous solver. Code: `src/model/optimizer.ts`, `src/ui/Optimizer.tsx`.
- **Broker listing import** (replaces the old paste box): a deterministic parser (fixed rules; no AI, no network, no scraping) reads pasted listing text and extracts asking price, revenue, SDE or cash flow, EBITDA, inventory, FF&E, real estate, industry, location, year established and name. A review screen shows each field with a confidence level (high, medium, low) and the line it came from; ranges, duplicates and failed sanity checks lower confidence, and a missing field is never guessed. You edit anything, then create the deal (the current one is saved first). Eight invented listing fixtures in typical formats (labeled as invented) are in `tests/fixtures/listings.json`. Code: `src/model/listingImport.ts`, `src/ui/PasteListing.tsx`.
- **Fixes:** the model view's heading order is now h1, h2 (Lighthouse's heading-order audit now scores 1); the loan package shows a visible **"Example personal figures (invented)"** banner whenever example guarantor data is loaded, and the figures are only loaded on request.
- **Scores** (Lighthouse on the production build, mobile / desktop): model view 97 / 100 / 100 / 100 and 100 / 100 / 100 / 100; optimizer view 95 / 100 / 100 / 100 and 100 / 100 / 100 / 100. axe: 0 violations across all audited views, including the optimizer and the import dialog.
- **Docs:** owner's guide section 4.15 (every number asserted in `tests/guide.test.ts`), new screenshots `docs/optimizer.png` and `docs/listing-import.png`, refreshed `docs/loan-package.png` and `docs/loan-package-example.pdf`.
- Tests: 290 unit (new `tests/optimizer.test.ts`: hand-checked constraints across the whole grid, equity credit and standby rules, loan cap, every-year DSCR, seller-note limits, brute-force optimality on three deals, frontier properties, applying a structure, and two infeasible cases; `tests/listingImport.test.ts`: 17 tests on the eight listings) and 53 end-to-end (new `e2e/phase10.spec.ts`; the import flows in `e2e/flows.spec.ts`). Excel reconciliation unchanged at 0 mismatches.

## Phase 9: speed and the lender's view (Dec 12, 2026)

- **SBA loan package** (new view, `#view=package`; *Documents → SBA loan package (PDF)*, also inside the lender-package .zip as `04-loan-package.html`): sources & uses, DSCR by year, **global cash flow** with a global DSCR, and a **personal guaranty summary** (full loan covered by the guaranty, balance by year, liquidity left after closing, net worth against the loan). Business numbers come from the model; the guarantor types the personal ones (kept in the browser's local storage, never in a share link). Empty fields print as "not provided" and nothing is assumed except a labeled 20% personal-tax placeholder. Layout prints to about two Letter pages. Sample: `docs/loan-package-example.pdf` (invented HVAC deal, invented personal figures, labeled), screenshot `docs/loan-package.png`. Model code in `src/model/loanPackage.ts`.
- **Mobile LCP:** the app's first-visit LCP went from 2.7 s (performance 96) to 2.0–2.1 s (97–99, run-to-run noise from Lighthouse's simulated throttling). Changes: a build plugin inlines the CSS into each page's HTML (no render-blocking stylesheet request); the results tabs, inputs panel and checklist are code-split, so a first-time visitor downloads only the welcome screen (main bundle 148 → 127 KB gzipped); the idle warm-up of the other views starts 1.2 s after load so it does not compete with first paint (returning visitors preload them immediately, so they never see a loading flash).
- **Accessibility:** the non-model views now sit inside a `<main>` landmark; the axe audit covers the loan package (light and dark) and reports 0 violations.
- **Demo re-recorded** (58 s, `docs/searchcase-demo.mp4` and `.gif`): landing page → quick start → case study (a restaurant that passes on the seller's numbers and fails the lender's 1.25x test after a quality-of-earnings review) → red flags → Own mode → Excel export → loan package.
- Tests: 260 unit (new `tests/loanPackage.test.ts`: hand-computed global cash flow, monotonicity, guaranty summary, sanitizing, rendered page, standalone file; the owner's guide's new section 4.14 is asserted in `tests/guide.test.ts`) and 47 end-to-end (new `e2e/phase9.spec.ts`: menu to package, personal figures change the global DSCR and persist, print layout hides the form and fits two pages, phone width). Excel reconciliation unchanged at 0 mismatches.

## Phase 8: owning and defending it (Dec 12, 2026)

- **Case studies** (new view, `#view=cases`, `#case=<id>.<variant>`): three teardowns of invented businesses with real SBA industry statistics. A pest-control company that is a good deal; a restaurant that looks good on the seller's numbers and fails after a quality-of-earnings review; an auto-body shop that fails the bank's DSCR test and passes with a seller note on full standby. Every number is computed live by the model, and each variant opens in the full model with one click. The deal picker and the welcome screen link to them.
- **Owner's guide** (`docs/DEV-GUIDE.md` and `.pdf`): plain-English explanation of every feature and formula with worked HVAC examples, design tradeoffs, limitations, the verification story and 30 interview questions. `tests/guide.test.ts` asserts every quoted number against the model.
- **Repo polish:** `docs/ARCHITECTURE.md` with Mermaid diagrams, `CONTRIBUTING.md`, this changelog, a cleaner README top, doc comments across the model module (engine pipeline, units, waterfall, fee gross-up), removal of scratch scripts and dead exports, and a clean lint run.
- **Lighthouse** on the built pages: performance 96-100, accessibility 100, best practices 100, SEO 100 (added `robots.txt`, hero image priority).
- Tests: new `tests/cases.test.ts`, `tests/guide.test.ts`, `e2e/phase8.spec.ts`; the accessibility audit covers the case studies.

## Phase 7: launch (Dec 12, 2026)

- Landing page at `/` (hero, features, credibility numbers kept in sync by a test, FAQ, privacy) and the modeler at `/app/`; old root share links redirect.
- 60-second quick start: three numbers from a listing produce a full model and a one-sentence first read.
- Simple and Pro input modes; results grouped into five tabs with sub-tabs; one design-token system with light and dark themes; one empty, loading and error pattern.
- UX review with before and after screenshots (`docs/UX-REVIEW.md`), accessibility fixes, demo video and GIF, hero image and link-preview card.

## Phase 6: add-ons and ownership

- Up to three add-on acquisitions with their own price, financing and phased-in synergies; value-creation bridge (EBITDA growth, multiple arbitrage, debt paydown).
- **Own mode** after closing: monthly or quarterly actuals against plan, trailing-twelve-month metrics, DSCR and leverage covenant tests with headroom, early warning of when a breach would land, cash runway.
- Quarterly **board pack** (prints to PDF) and a copyable investor update.

## Phase 5: adversarial hardening

- One input normalizer (`limits.ts`) with a documented range for every field; fuzzing of the model, flags, solver, simulation, share links, CSV imports and pipeline imports.
- A regression test for every bug found (`tests/hardening.test.ts`); hostile-link browser tests (`e2e/adversarial.spec.ts`).
- Property-based tests (fast-check) for the engine's invariants.

## Phase 4: diligence and structure

- **Financials / QoE workbench:** CSV or Excel upload, category mapping, proposed normalizing adjustments in a tracked ledger, anomaly flags, push to the model on a TTM, latest-year or weighted basis.
- **NWC peg** and closing true-up flowing into sources and uses.
- **Structure:** asset versus stock, §1060 price allocation, §197 and equipment depreciation, buyer tax shield, the seller's after-tax view, and a negotiation search over price, note, consulting and structure.
- Excel QoE and NWC sheets; memo QoE block.

## Phase 3: real SBA data

- **Industry data** tab from 949,395 SBA 7(a) loans (FY2010 to Sep 30, 2026): loan sizes, resolved-loan charge-off rates by NAICS code, top acquisition lenders by state. Offline aggregation script with a unit-tested fixture; the charge-off rate feeds the red flags and the simulation's default overlay.

## Phase 2: risk and workflow

- **Monte Carlo** (seeded, in a web worker): correlated growth and margin, truncated exit multiple, rate shocks, driver ranking.
- **Compare** (2 to 4 deals, risk-adjusted ranking), **Pipeline** board, diligence checklist, **LOI** draft with .docx export, learn mode with a guided tour and a glossary.

## Phase 1: the core model

- SBA 7(a) sizing with the financed guaranty fee solved exactly, SBA rule checks (loan cap, spread, 10-year amortization, equity injection, standby seller note, DSCR minimum, earnout ban), monthly amortization, DSCR, projections with taxes and NOLs.
- Returns for self-funded buyers and search funds (step-up, participating preferred, three-part vesting), walk-away price solver, scenarios and sensitivity heatmaps, red flags.
- Listing paste parser, share links (the whole deal in the URL), saved deals, one-page memo, Excel export with live formulas.
- External benchmarks: Stanford search fund primer, SBA fee examples, IRS Publication 537, numpy-financial cross-checks.
