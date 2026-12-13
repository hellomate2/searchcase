# SearchCase: launch kit (drafts only, nothing posted)

Nothing here has been posted, deployed or sent. Replace [link] with the deployed URL; X counts any link as 23 characters.

## Assets (in docs/)

| Asset | File | Notes |
|---|---|---|
| Demo video, 58 s, 1280×800, H.264 | docs/searchcase-demo.mp4 (about 4.0 MB) | Landing page → first run (three numbers → model) → case study (a restaurant that passes on the seller's numbers and fails the lender's DSCR test after a quality-of-earnings review) → red flags → Own mode (actuals vs. covenants, early warning) → Excel export → SBA loan package (the personal figures typed in are example numbers). Captioned, with a visible cursor. Recorded by `npm run demo` (Playwright video capture). |
| Demo GIF | docs/searchcase-demo.gif (about 6.5 MB, 720 px wide, 8 fps) | For places that do not autoplay MP4 (README, LinkedIn). X accepts GIFs up to 15 MB, but the MP4 looks sharper. |
| Hero image, 1600×900 | docs/hero-1600x900.png | Refreshed in Phase 7 (new headline, Own-mode and value-creation cards). For the X post or as the first image. Built by `npm run hero` from live app screenshots; the same run writes the link-preview card public/og.png (1200×630). |
| Screenshots | docs/industry-hvac.png, risk-hvac.png, overview-hvac.png, compare.png, pipeline.png, loi-hvac.png, memo-hvac.png | All show illustrative sample deals, labeled as such. |
| Phase 4 screenshots | docs/negotiation.png, qoe-ledger.png, qoe-trends.png, seller-view.png, structure-ppa.png, nwc-peg.png | Built by `npm run shots:phase4`. Best three for a post: negotiation.png, qoe-ledger.png, seller-view.png. The P&L is the invented HVAC example. |

| Phase 6 screenshots | docs/value-creation.png, own-covenants.png, board-pack.png | Built by scripts/phase6-shots.mjs (preview on port 4317, DOCS=docs). Illustrative HVAC example with generated actuals (labeled in the app). |
| Owner's guide | docs/DEV-GUIDE.pdf (and .md) | Phase 8. A plain-English guide to every feature and formula with worked numbers and 30 interview questions. For study, not for posting. |
| Phase 7 screenshots | docs/ux/after-landing.png, after-first-result.png, after-model-dark.png (best three), plus after-landing-dark, after-landing-full, after-welcome, after-model, after-value-creation, after-sensitivity-dark, after-mobile-landing, after-mobile-model, and before-after-model.png | Built by `node scripts/after-shots.mjs` (2× resolution). The UX review that explains them is docs/UX-REVIEW.md. |

## X post (main), 264 characters with the link

> I built SearchCase, a free deal modeler for buying a small business: SBA 7(a) rules, DSCR, search fund IRR, a 2,000-run Monte Carlo, and real SBA history from 949,395 loans: charge-off rates by industry and top acquisition lenders by state. [link]

Attach docs/searchcase-demo.mp4 (best) or docs/hero-1600x900.png.

## X post (alternate, data angle), 251 characters

> Share of resolved SBA 7(a) loans (approved FY2010–16) that were charged off: restaurants 10.2%, HVAC 6.4%, laundromats 4.7%, dentists 3.0%. I built these numbers into SearchCase, a free deal modeler for buying a small business. [link]

Attach docs/industry-hvac.png or the hero image. Every figure is from SBA's 7(a) FOIA data as of Sep 30, 2026 (NAICS 722511, 238220, 812310 and 621210). "Resolved" means paid in full or charged off; 96% of those cohorts' loans are resolved.

## X post (alternate, risk angle), 254 characters

> How often does a small-business deal break? SearchCase models SBA 7(a) sizing, DSCR and search fund returns, then runs 2,000 Monte Carlo scenarios with your industry's real SBA charge-off rate built in. Free, runs in your browser: [link]

## X post (alternate, diligence and tax angle), 280 characters

> New in SearchCase: upload a seller's 3-year P&L, normalize it with a tracked add-back ledger, set the working-capital peg, then see asset vs. stock taxes from both sides and the price/terms that keep IRR on target and DSCR at 1.25x+. Free, in your browser: [link]

Attach docs/negotiation.png and docs/qoe-ledger.png (or the demo video). If anyone asks, say the tax part is simplified and not tax advice, and point to the IRS sources table in the README.

## X post (alternate, owner angle), 264 characters with the link

> SearchCase now follows the deal past close: model add-ons and multiple arbitrage, track actuals vs. plan, test SBA DSCR and leverage covenants, see when a breach would hit at the current trend, and print a board pack. Free, in your browser: [link]

Attach docs/own-covenants.png and docs/board-pack.png (or value-creation.png). Say the actuals in screenshots are illustrative.

## X post (alternate, launch / first-run angle), 264 characters with the link

> SearchCase now has a 60-second first run: type a listing's asking price, revenue and cash flow, and get the SBA 7(a) loan, year-1 DSCR and your IRR, then stress it, track it after close, and export live-formula Excel. Free, in your browser: [link]

Attach docs/searchcase-demo.mp4, or docs/ux/after-landing.png + after-first-result.png. Link to the root (the landing page); its "Open the modeler" button goes to /app/.

## Optional reply (sources and honesty)

> Data: SBA 7(a) FOIA loan-level files, FY2010 to Sep 30, 2026. Charge-off ≠ a failed deal, the data has survivorship bias, and recent loans haven't seasoned yet. Caveats are on the page. Sample deals are invented.

## Resume bullets

**SearchCase: small-business acquisition modeler** (React, TypeScript, Node; personal project, Dec 2026)
- Built a web app that models SBA 7(a) and search-fund acquisitions end to end. It sizes loans and fees against SBA SOP 50 10 8.1, projects 10-year DSCR and IRR/MOIC waterfalls, and solves for the walk-away price.
- Built a data pipeline over 949,395 SBA 7(a) loan records (445 MB of public FOIA data) that computes charge-off rates, loan-size percentiles and top lenders by state for 1,105 NAICS codes. The results feed the app's red flags and a Monte Carlo default overlay.
- Built a quality-of-earnings workbench (P&L import with category mapping, normalizing-adjustment ledger, anomaly flags, NWC peg) and an asset-vs-stock structure model with §1060 allocation, buyer depreciation/§197 shield, seller after-tax proceeds, and a 264-scenario negotiation search under IRR and DSCR ≥ 1.25x constraints.
- Added roll-up modeling (up to 3 add-on acquisitions with incremental debt or equity, phased synergies, pro forma DSCR/leverage and a value-creation bridge isolating multiple arbitrage) and a post-close module: actuals vs. plan, rolling LTM, DSCR and leverage covenant tests with an early-warning breach projection, cash runway, and a printable quarterly board pack with an investor update.
- Added a seeded Monte Carlo engine (web worker, up to 20,000 runs), deal comparison, a pipeline tracker, and LOI and lender-package generators.
- Ran a heuristic UX review and redesign: a 60-second first-run flow, Simple/Pro progressive disclosure, a five-group information architecture, a token-based design system with dark mode, a landing page, and 0 axe-core WCAG 2.1 AA violations across every screen.
- Verified a live-formula Excel export cell by cell (80,136 formula cells across 27 workbooks, 0 mismatches) against the app with LibreOffice, reproduced the Stanford search fund primer's worked example (payouts within $1k, IRR within 0.5 pt), and cross-checked the finance math against numpy-financial. The project has 222 unit and property-based tests and 41 Playwright end-to-end tests, including adversarial inputs.

One-line version:
- Built SearchCase, a React/TypeScript acquisition modeler that applies current SBA 7(a) rules and real SBA loan-default history (949K loans) to run Monte Carlo risk on DSCR and IRR, with an Excel export verified cell by cell.

## Talking points (interviews)
- **Why charge-off ÷ resolved loans, only for FY2010–16 cohorts?** Recent loans have not had time to default, and SBA hides the status of active loans ("EXEMPT"). Dividing by all loans would make young cohorts look safe. The 2010–16 cohorts are 96% resolved, so the rate is close to lifetime.
- **Why not show acquisition-only charge-off rates as the headline?** SBA has tagged "Change of Ownership" loans only since FY2018, so those loans are still seasoning. The app shows them labeled "to date".
- **How do you know the math is right?** Four independent checks: the Excel export recalculated in LibreOffice matches the app on every formula cell; the Stanford primer's Structure 1 example reproduces (capitalization exact, payouts within $1k, IRR within 0.5 pt); PMT, IRR, amortization and DSCR match numpy-financial on 660 seeded random cases; and property tests check invariants like sources = uses on random deals. The property tests caught a real bug: the payment formula returned garbage for near-zero rates.
- **How does the default overlay work?** It pro-rates a roughly 10-year cumulative rate to the hold period, 1 − (1 − p)^(hold/10). It uses its own seeded random stream, so toggling it never changes the other draws. A test checks this.

- **Why would a seller accept a lower price?** Structure. In the HVAC example a stock sale gives the seller the most after tax (all capital gain), but the buyer loses the step-up, so at a high IRR target (45%) the best combination that still works is an asset deal. The negotiation panel shows that trade-off as a grid instead of a guess.
- **What is an NWC peg and why does it change cash at close?** The buyer expects a normal level of working capital to come with the business. If the seller delivers more than the trailing average, the buyer pays the difference at close; if less, the buyer gets a credit. The app adds that true-up to sources & uses.
- **Why do consulting fees lower DSCR?** They are paid out of the business's cash before debt service, and SBA limits seller consulting after a change of ownership to 24 months in total (SOP 50 10 8.1, Appendix 15 §A.9). For SBA deals the app also checks DSCR on historical earnings, because the SOP says lenders may not rely on projections to meet the 1.25x minimum. Shifting price into consulting gives the buyer a deduction but costs the seller SE tax.

- **What is multiple arbitrage?** Buying a small add-on at 3.5x EBITDA and owning it inside a platform that exits at 4x+ creates value on day one: (exit multiple − purchase multiple) × EBITDA bought. The bridge separates it from organic growth (valued at the entry multiple) and from debt paydown, so you can see how much of a roll-up's return is just the multiple.
- **How does the early warning work?** It fits a line through the last six months of EBITDA, extends it 36 months, and recomputes the LTM covenant tests at each future quarter-end. In the HVAC example the DSCR still passes at 1.58x today, but the trend fails the 1.25x test in Q3 2028, six months out, which is when you would call the lender, not after.
- **Why is the first-year LTM partly pre-close?** Lenders test LTM coverage from the first quarter; until you have 12 months of your own numbers, the window is filled with the seller's historical run rate. The app labels how many months are pre-close.

## Before posting
- New in the audit pass: README sections "Benchmarks and independent checks" and "Adversarial testing", plus PRIVACY.md and an MIT LICENSE. Good material for a reply if someone asks how it was tested.
- Site structure: the landing page is at the root and the modeler at /app/. Share links made before Phase 7 (root + #d=…) redirect automatically.
- Deploy: nothing has been deployed. Easiest path is GitHub Pages: push the repo to GitHub, set Settings → Pages → Source to "GitHub Actions", and .github/workflows/pages.yml builds and deploys (it sets SITE_URL so the link-preview card works). Vercel and Netlify configs are included too; set SITE_URL there. After deploying, paste the URL into X's post composer or a card validator to confirm the preview image (public/og.png) shows.
- The four sample deals are labeled as illustrative and invented. Keep them labeled that way in any screenshots. The demo builds a deal from typed numbers ($1.5M price, $2.5M revenue, $450K cash flow), which are made up too.
- The LOI generator is labeled "not legal advice". Keep that label in any screenshot or demo of the LOI.
- The Structure view and seller view are labeled "Simplified. Not tax advice." with IRS citations. Keep the label in any screenshot, and don't present the seller numbers as tax guidance. Rules not verified against an IRS publication are listed in the README (Tax sources).
- The SBA 24-month consulting limit is now confirmed in the SOP text (Appendix 15 §A.9), along with every other SBA rule cited; the README quotes the sections.
- Prime: the default is 7.25% (WSJ Prime, effective Dec 10, 2026, after the Dec 9 FOMC hike). The Fed's H.15 release still showed 7.00% for Dec 10 when checked on Dec 12; if a later H.15 disagrees with WSJ, recheck and update DEFAULT_PRIME / PRIME_AS_OF in src/model/sba.ts and the README Sources row.
- "SearchCase" looked unused in a quick web search, but no trademark search was done.
