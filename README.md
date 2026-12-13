# SearchCase

**Model a small-business acquisition before you make an offer.**

Paste a listing (or type three numbers) and SearchCase sizes the SBA 7(a) loan, checks the deal against the SBA's rules, tests whether the business can carry the debt, calculates returns for buyers and investors, and shows how often it breaks. Free, in your browser, no account.

`SBA SOP 50 10 8.1` · `949,395 SBA loans analyzed` · `387 automated tests` · `80,136 Excel formulas reconciled, 0 mismatches` · `Lighthouse 100 / 100 / 100 / 100 (landing), 97–99 / 100 / 100 / 100 (modeler, mobile)` · `No server, no cookies` · `MIT license`

![SearchCase demo: landing page, quick start, a case study where a restaurant fails the lender's test after a quality-of-earnings review, red flags, Own mode covenants, Excel export, SBA loan package](docs/searchcase-demo.gif)

## Quick start

```bash
git clone <this repo> && cd searchcase    # or unzip the source archive
npm install
npm run dev                               # landing: http://localhost:5173/   modeler: http://localhost:5173/app/
```

Open the modeler, enter an asking price, revenue and cash flow, and press **Build my model**. Or open an example, or one of the three **case studies** (a good deal, a trap, and a rescue by restructuring). To publish it, `npm run build` produces a static site in `dist/`.

## Documentation

| Read | For |
|---|---|
| [docs/DEV-GUIDE.md](docs/DEV-GUIDE.md) ([PDF](docs/DEV-GUIDE.pdf)) | What every feature and formula does, with worked numbers, tradeoffs, limitations, how it was verified, and 30 interview questions |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the code fits together (diagrams) |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Setup, commands and ground rules |
| [CHANGELOG.md](CHANGELOG.md) | What was built, phase by phase |
| [PRIVACY.md](PRIVACY.md) | What stays in your browser (everything) |
| [LAUNCH.md](LAUNCH.md) | Launch kit (drafts only; nothing posted) |
| [docs/launch/](docs/launch/) | Demo videos (1920x1080 and 1080x1350), four 1600x900 images, the 1200x630 social card, and [DEPLOY.md](docs/launch/DEPLOY.md) |

## What it is

SearchCase is a browser-based deal modeler and search workspace for people buying a small business, whether through a traditional search fund, a self-funded search, or a first SBA-backed acquisition. Paste a listing and it sizes the SBA 7(a) loan and fees, checks the deal against current SBA rules, projects debt coverage and cash flow, and calculates returns for both the buyer and the investors. It also flags in plain English what could break the deal, and a Monte Carlo simulation shows how often it breaks. An **Industry data** tab grounds all of this in real history: 949,395 SBA 7(a) loan records (FY2010 to Sep 30, 2026) from SBA's public FOIA data, aggregated by NAICS code into loan sizes, charge-off rates and the lenders that actually make acquisition loans in each state. A **Financials** workbench turns the seller's 3-year P&L into a quality-of-earnings view (mapping, trends, anomaly flags and a tracked adjustment ledger) and sets the net working capital peg, and a **Structure** view models asset vs. stock purchases, the buyer's tax shield, the seller's after-tax proceeds and the price/terms combinations that work for both sides (simplified, not tax advice, with IRS citations). Every result can be exported as an Excel model with live formulas, a one-page memo, a draft LOI, a one-page summary for investors, a lender package, or a share link. You can add up to three **add-on acquisitions** (roll-up) with their own price, financing and phased-in synergies, and see a value-creation bridge that splits returns into EBITDA growth, multiple arbitrage and debt paydown. After close, **Own** mode tracks monthly or quarterly actuals against the plan, tests the lender's DSCR and senior leverage covenants with headroom and an early warning of when a breach would land at the current trend, and generates a printable quarterly **board pack** and an investor update you can copy. Around the model sits a search workspace: side-by-side deal comparison with SBA pass/fail and a plain-English verdict, a pipeline board from first listing to close, a diligence checklist for each deal, and a learn mode that explains every concept.

It runs entirely in the browser. There is no server, no account and no cookies; deal data never leaves your browser. A deal lives in the URL. Saved deals, the pipeline, checklists and LOI terms live in your own browser's storage, and you can move them with JSON export/import.

> All four sample deals are **illustrative examples with invented numbers**, labeled as such in the app, the memo and the export. They are not real listings.

The site has two pages: a **landing page** at `/` (what it is, the data behind it, FAQ, privacy) and the **modeler** at `/app/`. A first visit to the modeler opens a 60-second quick start (three numbers from a listing → a full model); returning visitors go straight to their last deal. Old share links that point at the root (`/#d=…`, `/#example=…`) redirect to `/app/`.

| Landing page | First run: three numbers → a result | Dark mode |
|---|---|---|
| ![Landing page](docs/ux/after-landing.png) | ![First result](docs/ux/after-first-result.png) | ![Dark mode](docs/ux/after-model-dark.png) |

(58-second demo: [docs/searchcase-demo.mp4](docs/searchcase-demo.mp4). Recorded with Playwright by `npm run demo`.) The Phase 7 UX review, with before/after screenshots, is in [docs/UX-REVIEW.md](docs/UX-REVIEW.md).

![Overview](docs/overview-hvac.png)

| Risk simulation | Compare | Pipeline |
|---|---|---|
| ![Risk](docs/risk-hvac.png) | ![Compare](docs/compare.png) | ![Pipeline](docs/pipeline.png) |

| Industry data (real SBA 7(a) history) |
|---|
| ![Industry data](docs/industry-hvac.png) |

| QoE: trends and anomalies | QoE: adjustment ledger |
|---|---|
| ![QoE trends](docs/qoe-trends.png) | ![QoE ledger](docs/qoe-ledger.png) |

| Seller view (after-tax proceeds) | Negotiation panel |
|---|---|
| ![Seller view](docs/seller-view.png) | ![Negotiation panel](docs/negotiation.png) |

| Value creation with two add-ons | Own: covenants and early warning |
|---|---|
| ![Value creation](docs/value-creation.png) | ![Own mode](docs/own-covenants.png) |

| Quarterly board pack (prints to PDF) |
|---|
| ![Board pack](docs/board-pack.png) |

| Purchase price allocation and buyer tax shield | NWC peg and true-up |
|---|---|
| ![Structure](docs/structure-ppa.png) | ![NWC peg](docs/nwc-peg.png) |

## What it does

| Area | What you get |
|---|---|
| **Landing page** | Hero with a product screenshot (light and dark), a 3-feature strip, the data behind the model (949,395 SBA 7(a) loans, 1,105 NAICS codes, SOP 50 10 8.1, current Prime, 80,136 reconciled Excel formulas; a unit test keeps these in sync with the code and data), an FAQ, a privacy section and an "Open the modeler" call to action. No external links, no scripts beyond its own. |
| **First run** | A welcome screen asks for asking price, revenue and cash flow (SDE), plus an optional industry and an SBA checkbox. It accepts "1.5m", "450k" or "1,500,000". "Build my model" opens the full model with a one-sentence *first read* (year-1 DSCR vs. the lender minimum, and the IRR) and the next step. Pasting a listing or opening an example is one click away. |
| **Simple / Pro inputs** | Simple (the default for new visitors) shows the inputs that move the answer most. Pro adds guaranty-fee options, spread, origination fee, seller-note standby and accrual, earnouts, QoE haircut, margin drift, capex, working capital, taxes, exit costs, add-ons, search-fund vesting and diligence inputs. The choice is remembered. |
| **Navigation** | The top bar is navigation only: *This deal* (Model, Financials, Structure, Own) and *All deals* (Pipeline, Compare), plus Learn and light/dark mode. Deal actions (deals & examples, save, paste, share, documents, Excel) sit in the deal header. Results are grouped into five tabs (Overview · Cash flow · Returns · Risk · Diligence) with sub-tabs, keyboard navigation and a red-flag badge. |
| **Design system** | Color, type, spacing, radius, motion and chart tokens in src/styles/tokens.css, with a light and a dark theme (follows the OS, toggle remembered, print always light), Inter Variable self-hosted, and one empty/loading/error state pattern across every view. |
| **Listing import** | Paste the text of a broker listing (BizBuySell-style, a teaser, an email). A fixed set of rules (no AI, no network) extracts asking price, revenue, SDE/cash flow, EBITDA, inventory, FF&E, real estate, industry, location and year established. A review screen gives each field a high/medium/low confidence and the line it came from; ranges, duplicates and implausible figures lower it, and a missing field is left blank, never guessed. Edit anything, then create the deal. Screenshot: [docs/listing-import.png](docs/listing-import.png). |
| **Structure optimizer** | *Optimize* tab. Searches cash in, seller-note size and standby length (1,332 structures for the HVAC example) against the SBA's hard rules: the 10% equity injection (a full-standby seller note counts, up to half of it), the $5M loan cap, DSCR of at least 1.25x every year, and your seller-note limits; earnouts are not allowed on 7(a) and are removed. Ranks by buyer IRR or least cash in, charts the equity-in vs IRR frontier, explains in dollars why each failing structure fails, says which constraint binds when nothing passes, and applies a structure in one click. A grid search, not a continuous solver. Screenshots: [docs/optimizer.png](docs/optimizer.png), and the case where nothing passes, [docs/optimizer-infeasible.png](docs/optimizer-infeasible.png). |
| **Earnings quality** | Seller earnings plus itemized addbacks, minus a market salary for whoever runs the business, gives adjusted EBITDA. A **QoE haircut** slider stress-tests how much of the seller's addbacks survive diligence. |
| **Financials / QoE workbench** | Upload a CSV or .xlsx, or paste from a spreadsheet: 3 fiscal years plus an optional TTM column (downloadable CSV and .xlsx templates). Each line item gets a standard category from smart defaults (revenue, COGS, staff payroll, owner comp, rent, other opex, D&A, interest, taxes, non-operating, subtotals ignored), and you can change any mapping. You see revenue growth, gross margin, reported EBITDA, adjusted earnings (SDE) and adjusted EBITDA by period, with a chart. Normalizing adjustments are proposed automatically (owner comp add-back, related-party rent to market, one-time items, owner discretionary spend, one-period expense spikes) into a **tracked ledger**: each item is proposed, accepted or rejected, and you can add your own. Anomaly flags: gross or EBITDA margin swings over 5 pts, declining revenue, growth concentrated in the last year, TTM diverging from the last FY, adjustments over 30% of reported EBITDA, a missing owner-comp line. **Use in model** pushes revenue, reported EBITDA, the accepted add-backs and the market GM salary into the model on a TTM, latest-FY or weighted 3-2-1 basis. The ledger appears in the Excel export (QoE sheet, live SUMPRODUCT/SUMIF formulas) and the memo. |
| **NWC peg** | Enter monthly or quarterly AR, inventory, AP and accrued liabilities (or load a 12-month example). The peg is the trailing average of operating NWC (cash-free, debt-free); the closing true-up is estimated closing NWC minus the peg, with a worked example. Applying it adds an "NWC true-up at close" line to sources & uses, so the cash needed at close and the loan size change; the peg can also set the projection's NWC % of revenue. Excel gets an NWC sheet with AVERAGE formulas. |
| **Deal structure & taxes** | Asset vs. stock purchase. For an asset deal, a simplified IRC §1060 purchase price allocation (Class IV inventory, Class V equipment, Class VI non-compete, Class VII goodwill as the residual) drives the buyer's deductions: 100% bonus depreciation or 7-year MACRS on equipment, and 15-year §197 amortization on the non-compete and goodwill. A stock deal gets no step-up. A seller consulting agreement is deducted below EBITDA and before debt service, so it lowers DSCR in the years it is paid. The buyer tax shield table compares taxes against the same deal as a stock purchase. All of it is mirrored as live formulas in the Excel Model sheet. Labeled **"Simplified. Not tax advice."** with IRS citations on the page. |
| **Seller view** | The seller's after-tax net proceeds (nominal and present value) for the same price paid four ways (all cash, seller note, part of the price shifted to a consulting agreement, as modeled), each as an asset and a stock sale. Character of each piece: inventory and §1245 equipment recapture ordinary, goodwill capital, stock gain capital; seller note on the installment method (capital gain deferred pro rata, recapture taxed at close, interest ordinary); consulting ordinary income plus self-employment tax. Inputs: federal ordinary and capital-gains rates, optional 3.8% NIIT, a state rate (California 13.3% default for income over $1M, California 12.3%, New York and no-tax presets), equipment and stock basis, discount rate. The buyer's IRR and minimum DSCR sit next to each row. |
| **Negotiation panel** | Searches 264 combinations of total price (85–110% of ask), seller note (0–15%), consulting share (0–10%) and asset/stock. It keeps those where the buyer's headline IRR meets your target and the minimum DSCR is at least 1.25x (both adjustable), ranks them by the seller's after-tax PV, and shows a price × note heatmap and the top combinations with one-click Apply. |
| **Sources & uses** | Purchase price, working capital, closing costs, any NWC true-up and the SBA guaranty fee, funded by senior debt, a seller note, and equity (buyer plus outside investors). The SBA fee is financed into the loan and solved exactly. Anything above the $5M 7(a) cap becomes an equity gap and is flagged. |
| **SBA 7(a) logic** | Guaranty % and guaranteed portion, the FY2027 upfront fee tiers, the maximum spread over Prime by loan size, a 10-year amortization for change-of-ownership loans, a 10% minimum equity injection, a full-standby seller note counted toward up to half of the injection, the DSCR minimum, the earnout prohibition and the 24-month seller-consulting cap. Each check shows as pass or fail with the rule it comes from. There is also a toggle for the 0% fee exemption (manufacturers, food supply chain businesses and rural businesses). |
| **Seller note** | Rate, term, and standby period (interest accrues or is waived during standby). Full standby for the 7(a) term counts toward the equity injection. |
| **Earnout** | Optional. It is paid out of cash flow in the chosen year if EBITDA hits the target. On an SBA deal it is flagged as a rule breach, because SOP 50 10 8.1 prohibits seller earnouts. |
| **Projections** | Up to 10 years: revenue growth, margin drift, capex, working capital, D&A, §197 amortization of goodwill, interest deductibility, and NOL carryforward. |
| **Debt** | A monthly-amortizing senior loan (SBA or conventional) and the seller note, rolled up to annual figures, with DSCR each year shown against the lender threshold. |
| **Returns** | IRR and MOIC for the buyer, and for investors where there are any. **Search fund mode:** search capital converts at a step-up, investors get a participating preferred return, and the searcher's carry vests in three tranches (at close, over time, and on performance, scaled from 20% to 35% investor IRR). **Self-funded mode:** the buyer's equity split with optional outside investors who hold a preferred return. |
| **Walk-away price** | Solves for the highest price that still meets the lender's DSCR minimum and the highest price that still delivers a 30% buyer IRR. Each answer re-runs the full model: loan size, fee, taxes and the waterfall. |
| **Scenarios & sensitivity** | Base, upside and downside toggles. Three heatmaps (purchase multiple × exit multiple, growth × margin, price × interest rate), each centered on the current deal so the outlined cell matches the headline. |
| **Red flags** | 20+ plain-English checks, each with a severity: DSCR, cash runway, customer concentration, owner dependence, addback share, leverage, SBA rule breaches, missing salary, price versus ask, and more. |
| **Excel export** | A real model, not a values dump. The Inputs sheet holds named input cells, including the structure and tax inputs. The Model sheet covers sources & uses, the fee solve, the 10-year projections (with consulting, §197 amortization and equipment depreciation by structure), debt, coverage, exit and the waterfall with IRR, all as live formulas. When used, a QoE sheet (mapped P&L, category sums, the adjustment ledger with statuses, and the basis pushed into the model) and an NWC sheet (peg and true-up) are added. The Sources sheet lists the SBA and IRS rules used. The Loan schedule sheet holds a monthly amortization that ties back to the annual figures. Change an input in Excel and the whole model recalculates. |
| **One-page memo** | A printable investment memo with a verdict, KPIs, structure, projections, key risks and diligence questions. It prints to exactly one Letter page. |
| **Share & save** | **Copy share link** compresses the whole deal into the URL after the `#`, so a link reproduces it exactly with no server (browsers never send the hash). Personal guarantor figures are never put in a link (tested). "Save deal" keeps a named library in your browser. |
| **Risk (Monte Carlo)** | Reruns the full model 100 to 20,000 times (2,000 by default) in a web worker. Each run draws revenue growth, margin trend, exit multiple and a rate shock, with an adjustable growth/margin correlation. Results: the chance DSCR falls below the lender minimum in any year, the chance of losing money, of a wipeout, of a cash call, and of reaching a 25% IRR; P10/P50/P90 for IRR, MOIC, exit equity and lowest DSCR; an IRR histogram; a DSCR fan chart by year; and a ranking of which inputs drive the outcome. Seeded, so the same inputs always give the same answer. |
| **Compare deals** | Pick 2 to 4 deals (saved, current, the case studies or examples). Each gets the full model and a 1,000-run simulation. Columns show price and multiple, cash in, loan, historical/year-1/lowest DSCR, buyer IRR and MOIC, payback year, the industry's SBA charge-off rate, simulated risk, red flags and an **SBA constraints pass/fail** (the optimizer's tests on the deal as structured). Deals are ranked on a transparent risk-adjusted score with the best value in each row highlighted, and a **verdict** names the strongest deal and why, from the computed numbers only. Screenshot: [docs/compare-cases.png](docs/compare-cases.png). |
| **Investor one-pager** | *Documents → Investor one-pager (PDF)*: a one-page deal summary for search-fund investors. Your thesis in your words (blanks print as "To be written by the searcher."), plus sources and uses, returns, DSCR by year, risks from the model (coverage cushion, industry charge-off rate, customer concentration) and the optimizer's pick if you ran it on this deal. Example: [docs/investor-onepager-example.pdf](docs/investor-onepager-example.pdf). |
| **Deal pipeline** | A board with Sourced, NDA, CIM review, IOI, LOI, Diligence, Closed and Passed stages. Each card shows industry, asking price and multiple, and a **quick screen**: pass or fail on the lender's 1.25x DSCR at the asking price. Cards hold notes, the broker, a dated next step that turns red when overdue, and a pass reason. One click opens the card's model. Move cards by drag and drop, the arrow buttons, or the keyboard (focus a card, press ← or →; Enter edits). A first visit is seeded with the four example deals, labeled as examples and removable in one click. Screenshot: [docs/pipeline.png](docs/pipeline.png). JSON export/import (validated on import) carries cards, saved deals and checklists. |
| **Add-on acquisitions (roll-up)** | Add 1 to 3 add-ons, each closing at the start of a chosen year, with its own revenue, EBITDA, purchase multiple, growth, transaction costs, and financing split between an incremental term loan (rate, term, level annual payments) and new equity. Synergies phase in over a chosen number of years. The projections, taxes (add-on price amortized over 15 years as an asset deal), debt service, DSCR, senior and total leverage, exit debt payoff and the waterfall all include them; add-on equity is split between investors and the searcher like the equity at close and earns the preferred return from the year it goes in. The Value creation tab shows each add-on, a pro forma coverage and leverage table, and returns with and without the add-ons. Red flags fire for add-on DSCR under 1.25x, leverage over 4x, negative arbitrage, add-ons after exit, and the SBA rules the model does not test for add-on loans. The Excel export carries an add-on input table and every add-on line as live formulas. |
| **Value-creation bridge** | Equity invested → exit equity in additive steps: fees and closing leakage, organic EBITDA growth valued at the entry multiple, multiple expansion or contraction, **add-on multiple arbitrage** (exit multiple − purchase multiple, times the EBITDA bought), add-on growth and synergies, debt paydown on both loans, cash kept, and exit costs. The steps sum exactly to exit equity (a property test checks 200 random deals) and the same bridge is in the Excel Model sheet as formulas. |
| **Own (after close)** | Mark a pipeline deal Closed and click **Track actuals**, or open Own from the nav. Enter monthly or quarterly revenue, EBITDA, capex, cash and (optionally) senior debt in an editable table, or import a CSV/TSV or paste from a spreadsheet (flexible period formats, template download, CSV export). You get actual vs. plan variance by period, a rolling LTM (pre-close months filled at the historical run rate, as lenders test the first year), and covenant tests at each calendar quarter-end or each December: LTM DSCR against your minimum and an optional senior leverage maximum, with headroom and the EBITDA cushion before each test fails. An **early warning** projects the last six months' EBITDA trend 36 months forward and names the first test date that would fail. A **cash runway** view projects cash at the recent burn down to your minimum. Illustrative actuals are one click away and clearly labeled. |
| **Board pack & investor update** | A printable quarterly board pack (Print / save PDF): KPI tiles, quarter and year-to-date vs. plan, commentary prompts generated from the variances and covenant headroom (with space to answer), the covenant table, a cap table at the current mark, and a bridge from equity invested to the mark (multiple × LTM EBITDA − net debt). Below it, a plain-text investor update with the headline numbers and [add] placeholders, with a Copy button. SearchCase never sends anything. |
| **LOI generator** | A non-binding letter of intent drafted from the model: price, cash at close, the seller note with standby language, the SBA financing contingency and valuation, working-capital peg, diligence period, exclusivity, transition (capped at SBA's 24-month consultant limit), non-compete, and which sections are binding. Download as .docx, print to PDF or copy the text. Party names and the date stay as bracketed blanks until you type them. Every version opens with **"A template for discussion, not legal advice; have an attorney review it."** and includes a conditions-to-closing section (SBA and lender approval, diligence, definitive agreement, lease and contracts, no material adverse change). Example: [docs/loi-example-hvac.pdf](docs/loi-example-hvac.pdf) and [.docx](docs/loi-example-hvac.docx). It warns when the model has terms SBA prohibits, such as an earnout. |
| **Diligence & QoE checklist** | About 40 items per deal. Some are built from the deal's own numbers: one per addback to document, customer concentration, healthcare licensing, SBA forms (1919, 413), equity-injection proof, an independent business valuation, and seller-note standby. Each item has a status and notes, and you can add your own. Download it as CSV, or as part of the lender package. |
| **SBA loan package** | *Documents → SBA loan package (PDF)*: sources & uses, DSCR by year (the historical test the SBA applies, then projections), **global cash flow** and global DSCR, and a **personal guaranty summary** (full loan covered, balance by year, liquidity left after closing, net worth against the loan). You type the personal figures; they stay in your browser, empty ones print as "not provided", and the only assumption is a labeled 20% personal tax placeholder. Prints to about two Letter pages; a sample built from the invented HVAC deal is [docs/loan-package-example.pdf](docs/loan-package-example.pdf). Global cash flow here is SearchCase's simplified definition; banks use their own worksheet. |
| **Lender package** | One .zip with a README, the one-page memo (standalone HTML, prints to one page), the loan package page, the live-formula Excel model and the checklist (HTML and CSV). |
| **Industry data (SBA 7(a) history)** | Pick a NAICS code or let it auto-match from the industry text (synonyms like "HVAC" → 238220, plus word matching across 1,105 codes). You see how many 7(a) loans the industry got, where this deal's loan falls among historical acquisition loans (P10–P90 chart), the industry's historical charge-off rate against its sector and all 7(a) loans, and the top lenders in your state, ranked both by acquisition loans and by all 7(a) loans. One toggle feeds the charge-off rate into a graded red flag and a Monte Carlo default overlay. The NAICS code and the rate travel with share links, the memo and the Excel Inputs sheet. The dataset, its vintage and its limits are cited on the page. |
| **Learn mode** | A five-step first-run tour across the model, optimizer, compare, loan package and pipeline (skippable, keyboard-accessible, shown once), a seven-step guided tour of the model, "?" explanations next to every key concept (SDE vs. EBITDA, DSCR, step-up, preferred return, standby, IRR vs. MOIC and more) and a full glossary. Written for students and first-time buyers. |

## Methodology

### Earnings
* **SDE** = reported pre-tax earnings + addbacks × (1 − QoE haircut).
* **Adjusted EBITDA** = SDE − market salary for an operator. Price multiples are shown on both.
* Projections grow revenue at the growth rate and move the EBITDA margin by the margin change each year. Capex is a percentage of revenue, and working capital is a percentage of the change in revenue.

### Financing
* **SBA loan** = (uses − equity − seller note) grossed up for the upfront guaranty fee. Because the fee depends on the loan and the loan includes the fee, the app solves the loop with three fixed-point passes, which are exact to well under $1. The Excel export repeats the same three passes as formulas.
* A senior loan amortizes monthly (120 months for an SBA change-of-ownership loan, or a term you set for conventional debt). It is aggregated to years with the same math as Excel's CUMIPMT/CUMPRINC.
* The **seller note** accrues or waives interest during standby, then amortizes annually. Any balance left at exit is repaid from exit proceeds.
* **DSCR** = adjusted EBITDA ÷ total debt service (senior + seller). The SBA check uses year-1 historical adjusted EBITDA against the 1.25x minimum for an initial acquisition.

### Taxes and cash
* Taxable income = EBITDA − seller consulting − D&A (set equal to capex) − §197 amortization − equipment depreciation − interest, with NOL carryforward. §197 amortization depends on the structure: *Simple* (the default for the samples) = intangible share of price ÷ 15; *Asset* = (price − inventory − equipment) ÷ 15, which covers the non-compete and goodwill; *Stock* = 0. Equipment depreciation (asset deals only) is 100% of the allocation in year 1 (bonus) or the 7-year MACRS half-year table.
* **DSCR** in projection years = (EBITDA − consulting) ÷ debt service. **FCFE** = EBITDA − consulting − cash taxes − capex − change in working capital − debt service. It is kept as cash and added to equity value at exit (no interim distributions).

### Quality of earnings
* Reported EBITDA for a period = revenue − COGS − staff payroll − owner comp − rent − other operating expense. D&A, interest, income taxes and non-operating items are below the line. Expenses use absolute values, so "(12,000)" and "12,000" mean the same thing.
* Adjusted earnings (SDE) = reported EBITDA + accepted adjustments. Adjusted EBITDA = SDE − market GM pay.
* Basis: TTM, the latest fiscal year, or a 1/2/3-weighted average of the last three fiscal years (latest heaviest). Pushing sets the model's revenue and reported earnings to the basis values, the add-backs to the accepted ledger items (on the same basis) and the operator salary to market GM pay. The sidebar QoE haircut still applies on top.
* Proposals are only proposals: nothing counts until you accept it. Refreshing proposals (after a remap or a new market rent) keeps your decisions and your own items.

### Net working capital peg
* Operating NWC = AR + inventory − AP − accrued liabilities. Peg = average over the periods entered. True-up = estimated closing NWC − peg (positive: the buyer pays more at close; negative: a credit). The true-up is a use of funds in sources & uses, funded with the same debt/equity mix (a lender may treat it differently).

### Structure and seller taxes (simplified; not tax advice)
* Allocation follows the residual method in order: inventory, equipment, non-compete (each capped at what is left of the price), goodwill gets the rest.
* Seller, asset sale: ordinary income = (equipment − seller's equipment basis) + non-compete; inventory is assumed to sell at cost (no gain); goodwill is a capital gain with zero basis. Stock sale: capital gain = price − stock basis (pass-through owner assumed). Ordinary rate = federal ordinary + state; capital rate = federal LTCG + state (+ 3.8% NIIT if on). California taxes capital gains as ordinary income, so the state rate applies to both.
* Seller note: the note's own schedule (standby, accrual, then level payments; it can run past the hold). Capital gain is recognized in proportion to price principal received; ordinary items are taxed at close; interest (including accrued interest) is ordinary. Consulting: ordinary income plus SE tax of 12.4% on 92.35% of earnings up to the 2026 wage base ($184,500) and 2.9% on all of it.
* Seller PV discounts each year's after-tax cash at the seller discount rate (8% default).
* Negotiation: for each combination the full buyer model reruns with that price, note, consulting and structure; the seller result uses the same terms.

### Exit and returns
* Exit enterprise value = exit multiple × exit-year EBITDA. Equity value = EV − remaining debt − exit costs + accumulated cash.
* **Search fund waterfall:** investors' credited capital = equity cash + step-up × search capital. That capital and its compounding preferred return are paid first. The residual goes to the searcher's earned share (close, time and performance tranches) and the rest is split pro rata. The performance tranche is tested on investor IRR *before* it dilutes.
* **Self-funded:** outside investors (if any) get their preferred return, then the common is split by the searcher's share.
* IRR uses bisection and returns "n/a" when the cash flows never change sign. That happens, for example, when equity is wiped out in a downside case.

### Add-ons and value creation
* Each add-on closes at the start of its year Y. Its EBITDA and revenue grow from the entry figures at its own growth rate plus the scenario delta: base × (1 + g)^(t − Y + 1). Synergies ramp linearly: synergies × min(1, years owned / phase-in years).
* Price = multiple × EBITDA; transaction costs = % of price; term debt = debt % × (price + costs), repaid with level annual payments over its term (the remaining balance is repaid at exit); the rest is new equity called in year Y.
* Consolidated EBITDA = platform + add-ons + synergies. Taxable income subtracts add-on interest and 15-year amortization of the add-on price. DSCR uses total debt service (senior, seller note, add-on loans). Senior leverage = (senior + add-on term debt) / EBITDA.
* Bridge: organic growth = entry multiple × (platform exit EBITDA − entry EBITDA); multiple = (exit − entry multiple) × platform exit EBITDA; arbitrage = Σ (exit multiple × add-on EBITDA at purchase − add-on price); add-on growth = exit multiple × (add-on exit EBITDA + synergies − EBITDA at purchase). A final floor step absorbs the zero floors on EV and equity so the bridge always ties.

### Own mode: actuals and covenants
* The plan is the model's own projection, spread evenly across months in each hold year; before close the seller's historical run rate is used. Plan cash = working capital at close + cumulative free cash flow to equity. Senior debt follows the exact monthly amortization; seller and add-on balances are interpolated within the year.
* Covenant DSCR = (LTM adj. EBITDA − seller consulting) / LTM scheduled debt service. Headroom = DSCR / minimum − 1. EBITDA cushion = LTM EBITDA − consulting − minimum × debt service. Senior leverage = (senior + add-on debt) / LTM EBITDA; entered senior-debt balances override the schedule.
* Early warning: a least-squares line through the last six months of EBITDA (needs at least three), extended 36 months; LTM tests are recomputed at each future test date and the first failure is reported.
* Runway: average monthly change over the last four cash observations; months until cash hits your minimum.
* Mark: EV = mark multiple (default: entry multiple) × LTM EBITDA; equity = EV − all debt + cash. The cap table runs the same waterfall as the model at the elapsed hold time; in search fund mode only the close and time-vested tranches count (the performance tranche vests at exit). Internal estimate, not an appraisal.

### Monte Carlo
* Each run draws four inputs around the current case (including the selected scenario). Growth: normal with a 4-point standard deviation, floored at −50%. Margin change per year: normal, 0.75 pt, correlated with growth at 0.5 by default. Exit multiple: normal, 0.75x, truncated at ±3 sd and never below 1.0x. Senior rate: a parallel shift with a 1-point standard deviation. Every spread can be changed.
* Draws stay fixed for the whole hold period. The simulation tests how wrong your assumptions can be (parameter risk), not year-to-year noise, so it understates path risk such as one bad year.
* A run with no IRR (nothing comes back) counts as a total loss (−100%) in percentiles. "Loses money" means MOIC below 1.0x. "Cash call" means cumulative free cash flow to equity turns negative.
* Draws come from a seeded PRNG (mulberry32 + Box-Muller) and are generated before any model runs, so results do not depend on how the work is split up. Tests pin a golden draw.
* The drivers chart ranks the inputs by Spearman rank correlation with IRR.

### SBA loan history (Industry data)
* **Source:** SBA's 7(a) FOIA loan-level files (FY2010–FY2019 and FY2020–present, both "as of 2026-09-30"; 949,395 rows). `scripts/build-sba-data.ts` streams the 445 MB of CSVs (about 13 s) and writes `public/data/sba-7a.json` (453 KB, 77 KB gzipped), which the app fetches only when the Industry data tab is opened.
* **Counts and loan sizes** cover approved loans excluding cancelled ones. They include every 7(a) processing method (SBA Express too), so the "all 7(a)" sizes skew small. Loan-size percentiles are nominal dollars, not inflation-adjusted.
* **Acquisition loans** are loans whose `BusinessAge` is "Change of Ownership", a value SBA has populated since FY2018 (48,902 loans). The deal's loan is placed against these when the industry has 30 or more of them, and against all acquisition loans otherwise.
* **Charge-off rate** = charged-off loans ÷ loans that are resolved (paid in full or charged off), for loans approved FY2010–FY2016. Those cohorts have had 10+ years to season, and 96% of their disbursed loans are resolved, so this is close to a lifetime rate. SBA reports still-active loans only as "EXEMPT", so charged-off ÷ disbursed is also shown as a floor, along with dollars charged off ÷ dollars lent. The acquisition rate uses the FY2018–19 cohorts and is labeled "to date": those loans are still seasoning.
* **Lenders** are ranked by loans approved FY2022–FY2026, by the lender each loan is currently assigned to, by project state (borrower state if missing).
* **Feeding the model:** the red flag grades the rate against the all-7(a) rate (7.3%). At 10% or more, or at or above average with pro forma DSCR under 1.5x, it is a medium flag. For the Monte Carlo, the rate is treated as a roughly 10-year cumulative default probability and pro-rated to the hold: P(default in hold) = 1 − (1 − rate)^(min(hold, 10) ÷ 10). Defaulting runs get a default year drawn uniformly in the hold, lose all cash flow from that year, breach the DSCR test and return nothing to equity. The overlay uses its own seeded random stream, so turning it on never changes the other draws.

#### What the data says about the four sample industries

| Sample (NAICS) | 7(a) loans FY2010–26 | Charge-off rate, FY2010–16 cohorts | $ lost ÷ $ lent | Acquisition loans FY2018+ (median, middle half) | Acquisition charge-offs to date, FY2018–19 |
|---|---|---|---|---|---|
| HVAC (238220 Plumbing, Heating & AC Contractors) | 12,692 | **6.4%** (260 of 4,038) | 4.6% | 921 ($734K; $293K–$1.55M) | 8.0% (7 of 88, small sample) |
| Dental (621210 Offices of Dentists) | 13,109 | **3.0%** (190 of 6,315) | 1.4% | 481 ($760K; $415K–$1.29M) | 0% (0 of 93) |
| Managed IT (541512 Computer Systems Design) | 3,647 | **7.4%** (122 of 1,642) | 4.8% | 109 ($875K; $350K–$1.76M) | 0% (0 of 12, small sample) |
| Laundromat (812310 Coin-Operated Laundries) | 2,708 | **4.7%** (53 of 1,139) | 1.6% | 317 ($509K; $250K–$1.04M) | 8.3% (4 of 48) |
| All 7(a) loans | 829,710 | **7.3%** (22,546 of 309,234) | 3.1% | 48,902 ($645K; $283K–$1.47M) | 7.3% (463 of 6,303) |

Sectors with the highest rates: Arts, Entertainment & Recreation (9.3%), Accommodation & Food Services (8.7%), Retail (8.6%). Lowest among large sectors: Finance & Insurance (4.0%), Real Estate (4.7%), Health Care (5.0%). The most active acquisition lenders nationally (FY2022–26 change-of-ownership loans) are Live Oak Banking Company (3,091), The Huntington National Bank (2,345), Byline Bank (671), First Internet Bank of Indiana (639) and Hanmi Bank (507).

### Compare score
* Five scored metrics: year-1 DSCR, base IRR, chance of loss, chance of a DSCR breach, and high-risk flags. For each one, the best deal gets 1 and the worst gets 0 (ties share a value, missing values rank last). The score is the average × 100. It is relative to the deals being compared, not an absolute grade.

### Scenarios
* **Upside:** +3 pts growth, +0.5 pt/yr margin, +0.5x exit multiple. **Downside:** −5 pts growth, −0.5 pt/yr margin, −1.0x exit multiple. On the high-leverage examples the downside wipes out the equity on purpose. That is the risk of 90% leverage.

## Sources

SBA rules and fees were checked against primary sources in December 2026. Copies of the PDFs are in research/.

| Rule used in the app | Source |
|---|---|
| Max 7(a) loan $5M; guaranty 85% ≤ $150k, 75% above; max guaranty $3.75M | SBA SOP 50 10 8.1 (effective Oct 1, 2026), Appendix 16 |
| Change-of-ownership loans: max 10-year term with no balloon (real estate blended up to 25 years) | SOP 50 10 8.1, Appendix 15 §B.1 |
| Minimum 10% equity injection for an initial acquisition; it cannot be reduced or waived. Full-standby seller debt (no P&I for the full 7(a) term) and investors under 20% can supply at most half of it. Investors counted toward the injection get only tax distributions until the loan is repaid | SOP 50 10 8.1, Appendix 15 |
| Debt service coverage of at least 1.25x for an initial acquisition (1.15x standard), measured on historical results: "last fiscal year-end or an average of the last two fiscal year-end statements"; the lender "may not rely on [projections] to meet the DSC requirement". The app's historical DSCR = (adj. EBITDA − year-1 consulting) ÷ year-1 debt service, and the price solver and negotiation panel use it for SBA deals | SOP 50 10 8.1, Appendix 15 §C.2.b.ii |
| Quality of earnings report required when the purchase price is $3M or more (red flag and checklist item) | SOP 50 10 8.1, Appendix 15 §C.1.iv.a.ii(a) |
| Total debt, including seller debt not on full standby, may not exceed the business valuation (checklist) | SOP 50 10 8.1, Appendix 15 §A.4 |
| Seller earnouts prohibited ("Seller earnouts are prohibited"); the buyer "may contract with the seller as a consultant for a period not to exceed 24 months (in aggregate, including any extensions)" | SOP 50 10 8.1, Appendix 15 §A.8–A.9 |
| Unlimited personal guaranty from every owner of 20% or more | SOP 50 10 8.1, Section A Ch. 5 §A.1; 13 CFR 120.160(a) |
| Max spread over Prime: +6.5% (≤ $50k), +6.0% ($50,001–$250k), +4.5% ($250,001–$350k), +3.0% (> $350k) | SOP 50 10 8.1, Appendix 18; 13 CFR 120.214 |
| FY2027 upfront fee on the guaranteed portion: 2% (≤ $150k); 3% ($150,001–$700k); 3.5% up to $1M of guaranty + 3.75% above ($700,001–$5M); 0% for loans ≤ $700k to manufacturers, food supply chain businesses or rural businesses. Annual service fee 0.55% (paid by the lender) | SBA Information Notice 5000-881797 "FY 2027 7(a) Program Fees", effective Oct 1, 2026 (title and date confirmed on sba.gov; the tiers come from NAGGL's summary because the notice PDF link returned 404); checked against the SOP fee chart and its Notes 2 and 3 ($100k loan → $1,700; $5M loan → $138,125), which are regression tests |
| Change of ownership needs an independent business valuation from a "Qualified Source" (ASA, CBA, ABV, CVA or BCA) ordered by the lender; if the price exceeds the valuation, the difference must be paid with equity (used in the LOI and checklist) | SOP 50 10 8.1, Appendix 15 §C.1.a |
| After an initial acquisition the seller may not stay as an owner, officer, director or employee, only as a consultant for up to 24 months in total (used in the LOI) | SOP 50 10 8.1, Appendix 15 §A.9 |
| SBA Form 1919 (Borrower Information) and SBA Form 413 (Personal Financial Statement) (checklist) | SOP 50 10 8.1 (form list) |
| Industry loan history: loan counts, sizes, terms, charge-offs, lenders | U.S. Small Business Administration, [7(a) & 504 FOIA](https://data.sba.gov/dataset/7a-504-foia) loan-level data: [FOIA_7a_FY2010_FY2019_asof_260930.csv](https://data.sba.gov/sites/default/files/uploaded_resources/FOIA_7a_FY2010_FY2019_asof_260930.csv) and [FOIA_7a_FY2020_Present_asof_260930.csv](https://data.sba.gov/sites/default/files/uploaded_resources/FOIA_7a_FY2020_Present_asof_260930.csv), as of Sep 30, 2026 (published Oct 30, 2026); field definitions from the [data dictionary](https://data.sba.gov/sites/default/files/uploaded_resources/7a_504_foia_data_dictionary.xlsx) |
| Prime rate default 7.25% as of Dec 10, 2026 (shown with its source next to the input) | [WSJ Prime Rate](https://www.wsj.com/market-data/bonds/moneyrates): U.S. 7.25%, effective Dec 10, 2026, after the FOMC raised the fed funds target to 4.00–4.25% on Dec 9; U.S. Bank announced the same move. The Fed's [H.15](https://www.federalreserve.gov/releases/h15/) release of Dec 11 still showed 7.00% for Dec 10 and FRED DPRIME lags, so recheck them later. Editable in the app |
| Search fund structure (step-up on search capital, often 150%; searcher equity 20–30% in three tranches; performance tranche linear between 20% and 35% investor IRR; participating preferred) | Stanford GSB, *A Primer on Search Funds* (2021) |
| Benchmarks: median purchase multiple 7.0x EBITDA; aggregate 35.1% IRR and 4.5x ROI | Stanford GSB, *2024 Search Fund Study* |

### Tax sources (IRS and state)

| Rule used in the app | Source |
|---|---|
| Asset acquisitions: residual method; asset classes IV (inventory), V (equipment), VI (§197 intangibles incl. covenant not to compete), VII (goodwill and going concern) | IRC §1060; [Instructions for Form 8594](https://www.irs.gov/instructions/i8594); [Pub. 544](https://www.irs.gov/publications/p544) |
| §197 intangibles amortized ratably over 15 years (180 months) | [Instructions for Form 4562](https://www.irs.gov/instructions/i4562) |
| 100% bonus depreciation for qualified property acquired after Jan 19, 2025 | [IRS Notice 2026-11 / IR-2026-06](https://www.irs.gov/newsroom/treasury-irs-issue-guidance-on-the-additional-first-year-depreciation-deduction-amended-as-part-of-the-one-big-beautiful-bill) (Jan 14, 2026) |
| 7-year MACRS, half-year convention: 14.29 / 24.49 / 17.49 / 12.49 / 8.93 / 8.92 / 8.93 / 4.46% | [Pub. 946, Table A-1](https://www.irs.gov/publications/p946) |
| Sale of a business: each asset treated separately; inventory gain ordinary; §1245 gain ordinary up to depreciation; §1231 otherwise | [Pub. 544](https://www.irs.gov/publications/p544) |
| Installment sale: recapture income reported in the year of sale; inventory cannot use the installment method | [Pub. 537](https://www.irs.gov/publications/p537) |
| Long-term capital gains rates 0 / 15 / 20% | [Topic 409](https://www.irs.gov/taxtopics/tc409) |
| Net investment income tax 3.8% (with trade-or-business adjustments) | [Instructions for Form 8960](https://www.irs.gov/instructions/i8960) |
| Self-employment tax: 15.3% on 92.35% of net earnings | [Topic 554](https://www.irs.gov/taxtopics/tc554) |
| 2026 Social Security wage base $184,500 | [SSA](https://www.ssa.gov/faqs/en/questions/KA-02387.html) |
| California taxes capital gains as ordinary income | [CA FTB](https://www.ftb.ca.gov/file/personal/income-types/capital-gains-and-losses.html) |
| California 13.3% = 12.3% top bracket (2025 schedule X: over $742,953 single) + 1% Behavioral Health Services Tax (formerly Mental Health Services Tax) on taxable income over $1,000,000. The app offers both a 13.3% (income over $1M) and a 12.3% preset | CA FTB 2025 tax rate schedules; 2025 Form 540 booklet, line 62 |
| Covenant-not-to-compete payments are ordinary income to the seller: "It is also well settled that the amounts paid for a non-competition agreement, or covenant not to compete should be characterized as ordinary income" (citing *Horton v. Commissioner*, 13 T.C. 143 (1949)). Field Service Advice is not precedential, but it is the IRS's stated position | IRS FSA 200130002 (TL-N-5217-00) |

Still not verified: whether NIIT applies to a given seller (it is off by default, since an owner who materially participates is often exempt); New York's 10.9% top rate (the New York preset; the tax.ny.gov pages checked did not show it); and the 2026 ordinary and capital-gains thresholds (the app takes rates as inputs and does not model brackets).

### Benchmarks and independent checks

* **Stanford *Primer on Search Funds* (2021), Structure 1 (pp. 19–22).** The primer's capitalization reproduces exactly ($3M senior, $4.5M seller note, $7.5M investor equity, $300k search capital at a 1.5x step-up). Its year-5 sales, EBITDA and enterprise value match within $1k. SearchCase's waterfall, run on the primer's own year-5 equity, reproduces the searcher and investor payouts within $1k in all three cases (optimistic, base, pessimistic), the ROI exactly (6.0x / 3.5x / 1.4x) and the IRR within 0.5 points (42.9 / 28.5 / 6.8% vs. 43.2 / 28.8 / 7.0% published). The primer does not give its debt terms; with assumed 6% / 5-year amortizing debt the full model lands within 1.3%, 0.1% and 8.4% of the primer's exit equity. One inconsistency is in the source: the base case table says 27.5% manager ownership, but its payout implies 25%. Tolerances are documented in tests/benchmarks.test.ts.
* **SBA SOP fee examples** (Notes 2 and 3) and the **IRS Pub. 537 installment-sale example** (gross profit 60%, $12k gain on the down payment) reproduce exactly.
* **numpy-financial.** scripts/npf-fixtures.py generates seeded reference values (200 PMT cases, 300 IRR cases, 100 monthly loans aggregated by year, 60 year-by-year DSCR deals) into tests/fixtures/npf-reference.json. SearchCase matches PMT to 1e-9 relative, IRR to 1e-7, yearly interest/principal to $0.0001 and DSCR to 1e-9 relative.
* **Property-based tests** (fast-check, seeded): NPV at the IRR is ~0; amortization payments are level, principal sums to the loan, the balance never rises and ends at zero; on random deals sources equal uses, the SBA loan stays at or under $5M, nothing is NaN, DSCR = (EBITDA − consulting) ÷ debt service; exit equity never falls as the exit multiple rises; seller after-tax proceeds never exceed gross.
* The Stanford *2024 Search Fund Study* gives aggregate statistics only (35.1% IRR, 4.5x ROI; 2023 median deal $14.4M at 7.0x EBITDA, 27% margin), so it is cited as a benchmark, not reproduced as a deal.

### Adversarial testing

Every input was fuzzed (NaN, ±Infinity, 1e308, negatives, wrong types, oversized arrays) through the model, red flags, checklist, LOI, structure comparison, negotiation, sensitivity, solver and Monte Carlo, both directly and through share links, plus empty, malformed and 5,000-line CSVs, corrupt JSON imports and 100-card pipelines. All inputs now pass through one normalizer (src/model/limits.ts) with a documented range for every field. tests/hardening.test.ts has one regression test per bug found, and e2e/adversarial.spec.ts opens hostile share links in a real browser and checks every tab and view for NaN, Infinity and console errors.

## Limitations

* This is a screening model, not investment, legal, tax or lending advice. Real lenders underwrite on tax returns, global cash flow and collateral.
* The SBA logic covers Standard 7(a) only. It does not model 7(a) Small, Express, 504 or real-estate loans.
* The model assumes the guaranty fee is financed into the loan (common, but optional) and treats the senior rate as fixed.
* Buyer taxes use a single blended rate on a C-corp-style basis. Structure modeling is simplified: no §338(h)(10) or F-reorg elections, no real property, no inventory step-up timing, no state conformity differences for depreciation. The seller view uses flat marginal rates, assumes a pass-through seller (no C-corp double tax), and ignores AMT, the §453A interest charge, imputed interest, the SE tax deduction and the 0.9% Additional Medicare Tax. **It is not tax advice.**
* The QoE workbench is a structured first pass, not a quality-of-earnings report. It reads what the seller gives you; it does not tie the P&L to tax returns or bank statements.
* The search fund waterfall is a simplified version of the Stanford template. Real deals vary in pref terms, vesting and step-ups.
* The Prime rate changes; update it in the Financing section.
* Add-ons are simplified: asset deals with 15-year amortization, level-payment term loans, no SBA eligibility tests for the add-on loans (flagged), no earnouts or seller notes on add-ons, and no integration costs beyond transaction costs (model them as negative synergies).
* Own mode spreads the annual plan evenly across months (no seasonality), and covenant definitions vary by loan agreement (taxes, distributions and capex are often in the numerator). The mark and cap table are internal estimates, not a valuation.
* The LOI is a starting draft generated from a template. It is not legal advice, and terms vary by state and deal. An M&A attorney should review it before it is sent.
* Checklist items are a practical starting list, not a complete diligence program or a lender's official checklist. Lenders set their own document requirements.
* **SBA data limits.** A charge-off is not the same as a failed deal: owners can lose their equity in a distressed sale that still repays the bank, and the 7(a) data mixes start-ups, expansions and acquisitions. It suffers from survivorship and selection: these are borrowers that were approved, and loans refinanced or paid off at a sale count as paid in full. It lags: the seasoned cohorts were made FY2010–16 in a low-rate era, recent loans have not had time to default, and SBA does not disclose the status of active loans. NAICS codes are self-reported at origination and change between NAICS editions. The default overlay is a base rate, not a prediction for a specific business.
* Browser storage is per device and per browser, and it is cleared if you clear site data. Use Export JSON to back up.

## Run it

```bash
npm install
npm run dev          # landing at http://localhost:5173/, modeler at http://localhost:5173/app/
npm run build        # static site in dist/ (relative paths, so it deploys to any static host or subfolder)
npm test             # 326 tests: model, case studies, owner's-guide numbers, add-ons, own mode, landing-page numbers, quick start, number formatting, Monte Carlo, workflow, document exports, SBA aggregation, QoE, NWC, structure & seller taxes,
                     # Excel reconciliation, external benchmarks, numpy-financial cross-checks, property tests, hardening, deploy config
npm run e2e          # builds, then 61 Playwright end-to-end tests against the production build (served with the production CSP)
python3 scripts/npf-fixtures.py   # optional: regenerate the numpy-financial reference values (pip install numpy-financial)
```

Rebuild the SBA dataset (optional; the JSON is checked in):

```bash
mkdir -p ../dealscout-data && cd ../dealscout-data
curl -O https://data.sba.gov/sites/default/files/uploaded_resources/FOIA_7a_FY2010_FY2019_asof_260930.csv
curl -O https://data.sba.gov/sites/default/files/uploaded_resources/FOIA_7a_FY2020_Present_asof_260930.csv
cd - && npm run data:sba   # or: node scripts/build-sba-data.ts /path/to/csvs
```

The aggregation logic (CSV parsing with quoted commas and multi-line fields, cohorts, resolved-loan charge-off rates, acquisition subset, sector roll-up and lender rankings) is unit-tested on a 12-row fixture in tests/fixtures/. A cross-check against an independent Python pass matched the HVAC and laundromat counts, medians and charge-off rates exactly.

The Excel reconciliation test needs LibreOffice (soffice) on PATH and skips itself if LibreOffice is missing. It builds 27 workbooks (every sample in base and downside, plus 19 stress cases including roll-ups with three add-ons, a search fund roll-up in the downside, an add-on after exit with negative EBITDA, self-funded deals with outside investors, QoE + NWC sheets, asset deals with bonus and MACRS depreciation, a stock deal with a 24-month consulting agreement, and an allocation larger than the price), recalculates them headlessly in LibreOffice, and checks every formula cell against the app's own model: 80,136 formula cells, 0 mismatches.

Other scripts (Playwright with a local Chrome, against npm run preview on port 4317):

```bash
npm run shots        # desktop screenshots → screenshots-review/
npm run shots:mobile # 390px-wide layout checks
npm run shots:edge   # negative EBITDA, no seller note, over the SBA cap
npm run shots:phase2 # risk, compare, pipeline (incl. JSON round trip), diligence + lender zip, LOI + .docx, learn mode, mobile
npm run shots:phase3 # Industry data panel for all four samples (+ mobile with `-- mobile`)
npm run shots:phase4 # Financials/QoE, NWC peg, Structure & seller view, negotiation (+ mobile)
npm run memo:pages   # prints the memo to PDF with and without a QoE ledger and counts pages (must be 1)
npm run a11y         # axe-core audit of the landing page, welcome, every tab, view, dialog, menu, tour and tooltip, plus dark mode
npm run demo         # records docs/searchcase-demo.mp4 + .gif with Playwright video
node scripts/loan-package-pdf.mjs   # docs/loan-package-example.pdf (invented HVAC deal; needs the preview on :4317); loan-package-shot.mjs makes docs/loan-package.png
npm run hero         # renders docs/hero-1600x900.png and public/og.png
node scripts/landing-shots.mjs  # the landing page's hero screenshots (public/landing/*.webp)
node scripts/after-shots.mjs    # Phase 7 screenshots → docs/ux/
node scripts/phase10-shots.mjs  # docs/optimizer.png, optimizer-infeasible.png, listing-import.png
node scripts/phase11-shots.mjs  # docs/compare-cases.png
node scripts/investor-onepager.mjs  # docs/investor-onepager-example.pdf + .png (fails unless it prints to one page)
node scripts/phase12-shots.mjs  # docs/pipeline.png, loi-draft.png, first-run-tour.png
node scripts/loi-example.mjs    # docs/loi-example-hvac.pdf + .docx (invented HVAC deal, names left blank)
node scripts/launch-video.mjs wide|tall  # docs/launch/searchcase-demo-1920x1080.mp4 / -1080x1350.mp4 (needs ffmpeg)
node scripts/launch-images.mjs  # docs/launch/01-model.png … 04-loan-package.png (1600x900)
node scripts/og-image.mjs       # public/og.png + docs/launch/og-image.png (1200x630), favicons
npm run perf         # load, Monte Carlo and Industry tab timings
```

e2e/phase7.spec.ts covers the landing page (content, CTA, the legacy-link redirect), the first run in under 60 seconds in Simple mode, Simple→Pro persistence, consistent validation errors, the grouped result tabs (keyboard and badge), dark mode across the app and landing page, and empty states. The suite starts in Pro mode (playwright.config.ts) so older flows reach every input. The e2e suite (e2e/flows.spec.ts) covers: loading each sample, pasting a listing, editing inputs, a share-link round trip (plus a tampered link), the Excel download (opened with ExcelJS and checked for formulas), Monte Carlo (repeatable at the same seed), compare, the pipeline (add, move, persist across reload, reopen), the LOI drafter with .docx download, the Industry data panel feeding the red flags, and a mobile no-horizontal-scroll check. e2e/phase4.spec.ts covers: CSV upload with smart mapping, remapping, accepting/rejecting/adding adjustments and pushing a TTM basis into the model; downloading both templates and uploading a filled .xlsx; paste import and its error message; the anomaly list; building an NWC peg by hand and applying the true-up to sources & uses; asset allocation with bonus vs. MACRS, the seller table reacting to the state rate, and applying a negotiation combo; the Excel QoE/NWC sheets, Asset structure and IRS sources plus the memo's QoE block; share and deep links keeping the ledger; and the new views on a phone. e2e/adversarial.spec.ts opens five hostile share links (huge, negative, wrong-type, zero and out-of-range values) and checks every results tab and view for NaN, Infinity or console errors, feeds garbage hashes, corrupt JSON and a 100-card pipeline import, and checks that the Overview, memo, Structure table and LOI show the same IRR and price. e2e/phase6.spec.ts covers: adding an add-on and checking the Value creation tab, projections, reload persistence and the Excel names; Own mode with illustrative actuals (KPIs, early warning, covenant table, a tighter covenant producing a breach, annual tests, editing a cell, reload persistence); CSV upload, a rejected file, paste import of quarters, adding a quarter, CSV export and stop tracking; the board pack (quarter picker, prompts, cap table, bridge, copying the investor update to the clipboard, print layout); a Closed pipeline card opening straight into Own; and both views on a phone. The hostile-link test also covers malformed add-ons and Own data.

## Deploy

Nothing is deployed yet. The build is a static folder (dist/) with relative paths, so any static host works. Set `SITE_URL` to the final URL when building so the link-preview image (public/og.png, 1200×630) gets an absolute URL.

* **GitHub Pages:** push to `main` with Settings → Pages → Source set to "GitHub Actions". .github/workflows/pages.yml runs the unit tests, builds with `SITE_URL=https://<owner>.github.io/<repo>` and deploys.
* **Vercel:** import the repo; vercel.json sets the build, output folder, security headers and long-lived caching for hashed assets. Add `SITE_URL` as an environment variable.
* **Netlify:** netlify.toml does the same; add `SITE_URL` in the site's environment settings.

All three use the same Content-Security-Policy (`connect-src 'self'`, no third-party origins), and `vite preview` serves it too, so the e2e suite runs under the production policy. tests/deploy.test.ts checks the configs stay in sync.

## Privacy

Everything runs in your browser: no backend, accounts, cookies or third-party scripts. Optional anonymous page and event counts (GoatCounter, no cookies, never any deal data) can be switched on at build time; see [PRIVACY.md](PRIVACY.md). Deals live in the URL hash (never sent to a server) and in localStorage; uploaded P&Ls are parsed locally. See [PRIVACY.md](PRIVACY.md).

## License

MIT, see [LICENSE](LICENSE).

## Performance

* Initial load of the modeler: about 140 KB gzipped for first paint (126 KB JS + 14 KB HTML with the CSS inlined, so no render-blocking stylesheet request) plus the 48 KB self-hosted Inter font (Latin subset); first contentful paint about 135–270 ms on a local preview build. The landing page is static HTML with 12 KB of CSS, a 1 KB script and two WebP screenshots of about 100 KB each (light and dark). ExcelJS (256 KB gzipped), the lender package and the .docx writer load only when used.
* Secondary views (Industry data, Compare, Pipeline, LOI, Memo, Financials, Structure; 2–8 KB gzipped each) preload while the browser is idle and render without a loading flash. The SBA JSON (77 KB gzipped) loads on first hover or focus of the Industry data tab. Opening the tab went from about 335 ms to about 50 ms in-browser after this pass.
* One model run takes about 0.1 ms; the 264-combination negotiation search takes 10–30 ms; a 2,000-run Monte Carlo takes about 75 ms in a web worker; NAICS search over 1,105 codes takes about 5 ms per keystroke.

## Project layout

```
src/model/      pure, framework-free logic (tested): finance, sba, model, sensitivity, flags, solver, parser, share links,
                montecarlo (+ web worker), compare, pipeline, checklist, loi, storage, industry (NAICS matching, SBA data),
                qoe (P&L parsing, mapping, adjustments, anomalies), nwc (peg), seller (seller taxes, structures, negotiation),
                addons (roll-up schedule), own (actuals, LTM, covenants, early warning, runway, mark, board pack, investor update),
                cases (the three in-app case studies and their real SBA statistics)
src/export/     Excel workbook (ExcelJS), lender package zip (fflate), LOI .docx (docx), all lazy-loaded
index.html      the landing page (src/landing/: theme toggle, legacy-link redirect, landing.css)
app/index.html  the modeler's page
src/styles/     design tokens (light + dark), the component layer (system.css) and the self-hosted font
src/ui/         React components: welcome/quick start, shared empty/loading/error states, theme, inputs, results tabs, risk, industry data, financials/QoE + NWC, structure & taxes, value creation, own mode + board pack, charts (hand-rolled SVG), memo, LOI, compare, pipeline, checklist, learn mode
public/data/    sba-7a.json, the aggregated SBA 7(a) snapshot
scripts/sba/    aggregate.ts: pure SBA FOIA aggregation (tested); scripts/build-sba-data.ts streams the CSVs
e2e/            Playwright end-to-end tests (playwright.config.ts)
tests/          vitest: model, finance, Monte Carlo, workflow (compare/pipeline/checklist/LOI), exports, SBA aggregation, QoE, NWC, structure, Excel reconciliation,
                benchmarks (Stanford primer, SOP and IRS examples, numpy-financial fixtures), properties (fast-check), hardening, deploy
scripts/        Playwright screenshot, mobile, edge-case, accessibility, demo video, hero image and perf scripts
docs/           DEV-GUIDE (.md and .pdf), ARCHITECTURE.md, README images, demo video (MP4 + GIF), the 1600x900 hero image, UX-REVIEW.md and docs/ux/ (before/after screenshots)
research/       source PDFs and text used to verify SBA and search fund facts (SOP 50 10 8.1, Stanford primer and 2024 study)
.github/        GitHub Pages workflow (vercel.json and netlify.toml at the root)
```

Built with React 19, Vite and TypeScript. No backend.
