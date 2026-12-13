# SearchCase: Owner's guide

*A plain-English guide to what SearchCase does, how every number is computed, why it was built this way, and how to answer questions about it. All worked examples use the HVAC sample deal (an invented company) unless a section says otherwise. Every number quoted here is checked against the model by an automated test (`tests/guide.test.ts`), so the guide cannot drift from the code.*

*Status of the money numbers: the sample companies are invented. SBA statistics (charge-off rates, loan sizes) are real, from SBA's public 7(a) loan data. Nothing here is tax, legal or investment advice.*

---

## Contents

1. [The one-minute version](#1-the-one-minute-version)
2. [What each feature does, and who cares](#2-what-each-feature-does-and-who-cares)
3. [The HVAC sample deal](#3-the-hvac-sample-deal)
4. [The formulas, one by one](#4-the-formulas-one-by-one)
5. [Design decisions and tradeoffs](#5-design-decisions-and-tradeoffs)
6. [Known limitations](#6-known-limitations)
7. [How it was verified](#7-how-it-was-verified)
8. [Thirty questions an interviewer might ask](#8-thirty-questions-an-interviewer-might-ask)
9. [Glossary](#9-glossary)

---

## 1. The one-minute version

A small-business acquisition (a plumbing company, a dental practice, a laundromat) is usually bought with a loan. The buyer needs to know, before making an offer: **can the business carry the debt, what does the buyer earn on their cash, and what could go wrong?**

SearchCase answers those three questions in the browser, with no server and no account:

1. **Can it carry the debt?** It sizes the loan, adds the SBA's fee, builds the sources and uses of cash, amortizes the loan and divides the business's earnings by the yearly debt payments (the **DSCR**). Lenders want at least **1.25x**.
2. **What does the buyer earn?** It projects cash flow, sells the business at a chosen multiple in year 5, repays the debts and reports **IRR** (yearly return) and **MOIC** (money multiple). For search funds it splits the proceeds between investors and the searcher.
3. **What could go wrong?** Plain-English red flags, a Monte Carlo simulation (thousands of randomized futures) and real SBA charge-off data for the industry.

Around that sit tools for the rest of the process: a quality-of-earnings workbench, asset-versus-stock tax structuring, a seller's after-tax view, a net-working-capital peg, a letter-of-intent draft, a pipeline board, side-by-side comparison, an Own mode for after the purchase, and three worked case studies.

---

## 2. What each feature does, and who cares

| Feature | What it does | Who cares and why |
|---|---|---|
| **Quick start and paste listing** | Three numbers from a listing (price, revenue, cash flow) produce a full model in a minute. Pasting listing text extracts the same numbers. | A searcher screens dozens of listings. Speed decides whether they look at a deal at all. |
| **Sources and uses** | Lists every dollar the buyer needs (price, working capital, closing costs, SBA fee) and where it comes from (bank loan, seller note, buyer cash). | The lender and the equity investor both ask "how much cash do you need at close?" first. |
| **SBA 7(a) rules check** | Applies the SBA's published rules: loan cap, fee tiers, maximum interest spread, 10-year amortization, 10% equity injection, the 1.25x DSCR minimum, the earnout ban. Each shows pass or fail with the rule's name. | A deal that breaks an SBA rule never closes. Finding out in week 1, not week 8, saves everyone time. |
| **Earnings quality (SDE, EBITDA, add-backs)** | Starts from the seller's reported earnings, adds back owner perks and one-offs, subtracts a market salary for the manager. A "haircut" slider stress-tests how many add-backs survive diligence. | Price is a multiple of earnings. If the earnings are inflated, the price is too. |
| **Financials (QoE workbench)** | Imports three years of P&L, maps each line to a category, proposes normalizing adjustments, and flags anomalies (margin swings, growth concentrated in the last year, large adjustments). | A bank or investor will commission a quality-of-earnings report. This is a self-serve version of the first pass. |
| **NWC peg** | Computes the target level of working capital that comes with the business and the price adjustment if closing differs. | Disputes over working capital are among the most common closing fights. |
| **Structure (taxes)** | Asset versus stock purchase, the purchase price allocation, the buyer's tax deductions, and the seller's after-tax proceeds for four ways of paying the same price. | The buyer wants an asset deal (tax deductions); the seller usually prefers a stock deal (lower tax). The negotiation is about who gets compensated for the difference. |
| **Negotiation panel** | Tests 264 combinations of price, seller note, consulting agreement and asset/stock, and keeps those that meet the buyer's return target and the lender's DSCR minimum, ranked by what the seller keeps after tax. | It turns "what could we offer?" into a short list of structures both sides might accept. |
| **Returns (self-funded and search fund)** | IRR and MOIC for the buyer. In search-fund mode: step-up, participating preferred, and the searcher's three-part vesting. | Investors in a search fund care about the investor IRR; the searcher cares about their share. |
| **Walk-away price** | The highest price that still passes the lender's DSCR test, and the highest that still earns a target IRR. | It gives the buyer a number to stop at before emotions take over. |
| **Red flags** | 20+ plain-English checks with a severity. | A one-page answer to "what is wrong with this deal?" |
| **Risk (Monte Carlo)** | Runs the whole model 2,000 times with random growth, margins, exit multiples and interest rates. Reports the chance of missing the lender's DSCR minimum, of losing money, and the spread of IRRs. | A single forecast is one guess. A distribution shows how fragile it is. |
| **Industry data** | Real SBA 7(a) history by NAICS industry code: loan sizes, charge-off rates, active lenders. | It replaces "I think restaurants are risky" with "10.2% of resolved restaurant loans were charged off." |
| **Value creation and add-ons** | Splits returns into EBITDA growth, multiple arbitrage and debt paydown; models up to three add-on acquisitions. | Roll-up strategies are the core of many search-fund and private-equity theses. |
| **Own mode and board pack** | After closing: enter monthly actuals, test the bank's covenants, see headroom and an early warning of when a breach would land. Generates a quarterly board pack. | Lenders and boards ask the same quarterly questions. Headroom tells you how much room you have before they call. |
| **Investor one-pager** | A one-page deal summary for search-fund investors: the searcher's thesis (never written for them), sources and uses, returns, DSCR, risks from the model and the optimizer's pick (section 4.17). | It is the document that raises the equity. |
| **Structure optimizer** | Searches cash in, seller-note size and standby for structures a lender can approve, ranks them by IRR or least cash, charts the frontier, explains each failure, and applies one with a click (section 4.15). | This is where a buyer decides how to fund the deal, and where a lender's rules decide what is possible. |
| **Broker listing import** | Reads pasted listing text with fixed rules (no AI, no network), shows each field with a confidence level for review, then creates the deal. | Typing a listing in by hand is the slowest part of screening ten deals. |
| **SBA loan package** | A printable lender-facing summary: sources & uses, DSCR by year, global cash flow and a personal guaranty summary (section 4.14). | The bank is underwriting the person as well as the business; this is the page that answers it. |
| **Memo, LOI, lender package, Excel** | One-page memo, draft letter of intent, a lender package, and an Excel model with live formulas. | These are the documents the process requires. |
| **Compare and Pipeline** | Side-by-side ranking of up to four deals (saved deals, the case studies, the examples) with SBA pass/fail, payback, the industry charge-off rate and a plain-English verdict (section 4.16); a board from "sourced" to "closed". | Searchers look at many deals. Comparing them on one risk-adjusted score keeps decisions consistent. |
| **Case studies** | Three teardowns of invented businesses, one good, one that looks good but fails, one saved by restructuring, each opening in the model. | They show the method on real SBA industry statistics. |

---

## 3. The HVAC sample deal

Invented company: a residential HVAC service business in a Sun Belt metro. These are its inputs, used throughout section 4.

| Input | Value |
|---|---|
| Seller's asking price | $2,100,000 |
| Offer (purchase price) | $1,950,000 |
| Annual revenue | $3,200,000 |
| Seller's reported earnings | $420,000 |
| Add-backs: owner salary and payroll tax | $150,000 |
| Add-backs: owner's personal truck and fuel | $18,000 |
| Add-backs: one-time legal settlement | $12,000 |
| Market salary for a hired general manager | $120,000 |
| Working capital to leave in the business | $150,000 |
| Closing costs (legal, QoE) | $70,000 |
| Financing | SBA 7(a), 10% buyer equity, 10% seller note |
| Prime rate / lender spread | 7.25% / 2.75% |
| Growth / margin drift / capex | 5% a year / +0.25 pt a year / 2% of revenue |
| Hold period / exit multiple / exit costs | 5 years / 4.0x EBITDA / 4% |

---

## 4. The formulas, one by one

### 4.1 SDE versus EBITDA

**What they are.** Both measure what the business earns before the owner's choices about pay, perks and financing.

- **SDE (seller's discretionary earnings)** = reported earnings + owner's compensation + owner perks + one-time items. It is what one working owner takes home in total. Small-business listings quote prices as a multiple of SDE.
- **Adjusted EBITDA** = SDE - the market salary of a manager who would replace the owner. It is what the business earns if the buyer does not work in it. Lenders, investors and search funds look at EBITDA, because the buyer must pay someone to run the business.

**HVAC example.**

- Reported earnings $420,000 + add-backs ($150,000 + $18,000 + $12,000 = $180,000) = **SDE $600,000**.
- SDE $600,000 - manager salary $120,000 = **adjusted EBITDA $480,000**.
- Price multiples: $1,950,000 / $600,000 = **3.25x SDE**; $1,950,000 / $480,000 = **4.06x EBITDA**. The same price looks cheaper on SDE, which is why listings use it.

**Why it matters.** The add-backs ($180,000) are 30% of SDE. Every dollar of add-back that does not survive diligence is a dollar of earnings the buyer paid roughly 4x for and does not get. The "QoE haircut" slider and the "addbacks are x% of SDE" red flag exist for this.

### 4.2 Sources and uses

**What it is.** A two-column budget. **Uses** is everything the buyer must pay at closing. **Sources** is where that cash comes from. They must balance to the dollar.

**HVAC example.**

| Uses | | Sources | |
|---|---|---|---|
| Purchase price | $1,950,000 | SBA 7(a) loan | $1,806,302 |
| Working capital | $150,000 | Seller note (10% of price) | $195,000 |
| Closing costs | $70,000 | Buyer cash (10% of project cost) | $217,000 |
| SBA guaranty fee | $48,302 | | |
| **Total** | **$2,218,302** | **Total** | **$2,218,302** |

The project cost before the fee is $1,950,000 + $150,000 + $70,000 = $2,170,000. Buyer equity is 10% of that: **$217,000**. The seller note is 10% of the price: $195,000. The loan is the rest, plus the fee.

### 4.3 The SBA fee and its gross-up

**What it is.** The SBA charges an upfront **guaranty fee** on the part of the loan it guarantees. For loans above $150,000 SBA guarantees 75%, and for loans above $700,000 the fee is **3.5%** of the first $1,000,000 guaranteed plus **3.75%** of the guaranteed amount above that (SBA's FY2027 schedule). Many buyers **finance** the fee, which means the fee is added to the loan. But a bigger loan means a bigger fee, so the fee depends on itself. SearchCase solves this by repeating the calculation (a "fixed-point" iteration), three passes, which converges to well under a dollar.

**HVAC example.**

- Loan before the fee: $2,170,000 - $217,000 (equity) - $195,000 (seller note) = **$1,758,000**.
- Pass 0: the fee on $1,758,000 is 3.5% x $1,000,000 + 3.75% x ($1,318,500 - $1,000,000) = **$46,944**.
- Pass 1: the loan is now $1,804,944, so the fee is **$48,264**.
- Pass 2: the loan is $1,806,264, so the fee is **$48,301**.
- Pass 3: the loan is $1,806,301, so the fee is **$48,302**. Stop.
- Final loan **$1,806,302**. Check: guaranteed portion 75% x $1,806,302 = $1,354,727. Fee = $35,000 + 3.75% x $354,727 = **$48,302**. The Excel export performs the same three passes, which is why the two agree.

### 4.4 Loan amortization

**What it is.** An SBA 7(a) loan to buy a business amortizes over at most 10 years (no balloon). The payment is the same every month; early payments are mostly interest, later ones mostly principal.

Monthly payment = loan x r / (1 - (1 + r)^-n), where r is the monthly rate and n the number of months.

**HVAC example.**

- Rate = Prime 7.25% + spread 2.75% = **10.00%**, so r = 0.10 / 12 = 0.8333%. n = 120.
- Monthly payment = **$23,870.42**. Yearly debt service = 12 x that = **$286,445**.
- Month 1: interest = $1,806,302 x 0.8333% = **$15,052.52**; principal = $23,870.42 - $15,052.52 = **$8,817.90**.
- Over year 1, interest is $175,643 and principal is $110,802. The balance after year 1 is **$1,695,500**; after year 5, **$1,123,470**.

SearchCase amortizes monthly (as real loans do) and rolls the months up into years. The seller note is handled separately (section 4.9 explains why).

### 4.5 DSCR (debt service coverage ratio)

**What it is.** DSCR = earnings available for debt / yearly debt payments. A DSCR of 1.0x means earnings exactly cover the payments. SBA requires at least **1.25x** for an initial acquisition. The buffer exists because earnings are uncertain.

**HVAC example.**

- Year-1 projected EBITDA: revenue $3,200,000 x 1.05 = $3,360,000, at a margin of 15.25% (the base 15.00% plus 0.25 pt) = **$512,400**.
- Year-1 DSCR = $512,400 / $286,445 = **1.79x**.
- On *historical* earnings (the $480,000 adjusted EBITDA the seller can document today): $480,000 / $286,445 = **1.68x**. Lenders also run this version.
- **Cushion:** the DSCR stays at or above 1.25x as long as year-1 EBITDA is at least 1.25 x $286,445 = $358,056, so EBITDA could fall by $154,344 (30%) before the test fails.

SearchCase also computes a stricter **cash DSCR** that subtracts capex and taxes first. For year 1 it is **1.42x**.

### 4.6 IRR and MOIC

**What they are.** **MOIC** (multiple on invested capital) = money out / money in. **IRR** (internal rate of return) is the single yearly rate that makes the value of the cash in equal to the cash out; with one deposit and one withdrawal, IRR = MOIC^(1/years) - 1. SearchCase computes IRR for any cash-flow pattern by bracketing a root and bisecting, the same convention as Excel's IRR.

**HVAC example (exit at the end of year 5).**

| Line | Amount |
|---|---|
| Year-5 EBITDA | $663,666 |
| x exit multiple 4.0x = enterprise value | $2,654,666 |
| - exit costs (4%) | -$106,187 |
| - senior loan balance | -$1,123,470 |
| - seller note balance (with accrued interest) | -$260,954 |
| + cash the business generated and kept (5 years) | +$731,226 |
| **= equity value at exit** | **$1,895,281** |

- MOIC = $1,895,281 / $217,000 = **8.73x**.
- IRR = 8.73^(1/5) - 1 = **54.3%**.

**Read it with care.** The return is huge because the buyer put in only 10% of the price. Leverage multiplies returns in good outcomes and losses in bad ones. That is why SearchCase pairs IRR with DSCR, the downside case, and the simulation.

### 4.7 Search-fund waterfall: step-up, participating preferred, vesting

**What it is.** In a traditional search fund, outside **investors** fund the search and the purchase. The **searcher** (the person who finds and runs the company) usually puts in little or no cash and is paid in equity that vests. SearchCase models the common structure from the Stanford search fund primer:

1. **Search capital step-up.** Investors fund the search (salary and costs) and, in return, their money counts **1.5x** (the "step-up") when the deal closes.
2. **Participating preferred.** At exit, investors first get their credited capital back plus a **7% compounding** preferred return, and then they also share in the remaining proceeds ("participating").
3. **Searcher common.** The searcher receives up to **25%** of the remaining proceeds, earned in three equal parts of 8.33%: one at closing, one that **vests with time** (linearly over 4 years), and one that vests with **performance** (scaled from 0% at a 20% investor IRR to 100% at 35%).

**Worked example: the B2B software search-fund sample** (HVAC is self-funded, so it has no waterfall; this uses the other sample).

- Investors put in $5,107,500 at closing and $450,000 of search capital earlier. The credited capital is $5,107,500 + 1.5 x $450,000 = **$5,782,500**.
- Hold 6 years; exit equity value **$27,729,696**.
- Preferred owed = $5,782,500 x 1.07^6 = **$8,677,973**.
- Remaining after the preferred: $27,729,696 - $8,677,973 = **$19,051,723**.
- Searcher's time-based share after 6 years (fully vested, past the 4-year schedule): 8.33% + 8.33% = **16.67%**. With that share, investors' IRR is 27.07%.
- Performance part: (27.07% - 20%) / (35% - 20%) = 47.1% of the 8.33% tranche = **+3.93 pts**, so the searcher's share is **20.59%**.
- Searcher gets 20.59% x $19,051,723 = **$3,923,086**. Investors get $8,677,973 + (1 - 20.59%) x $19,051,723 = **$23,806,610**.
- Investor MOIC = $23,806,610 / $5,557,500 = **4.28x**; investor IRR (counting that search money went in two years earlier) = **26.4%**.

### 4.8 Monte Carlo

**What it is.** One forecast says "IRR 54%". Monte Carlo asks "what if growth, margins, the exit multiple and interest rates are a bit different?" It repeats the entire model many times, each with randomly drawn assumptions, and reports how the results are distributed.

**How SearchCase does it.**

- **2,000 runs** by default. A **seed** (20270101) makes the random numbers reproducible: same inputs, same answer.
- Each run draws four things from bell curves centered on your inputs: revenue growth (standard deviation 4 pts), yearly margin change (0.75 pt), exit multiple (0.75x, cut off at three standard deviations and never below 1.0x), and an interest-rate shift (1 pt).
- Growth and margin are **correlated (0.5)**, because in real life revenue and margin tend to fall together.
- **Industry default overlay.** SBA charge-off data gives a lifetime default rate for the industry. For a 5-year hold, the chance of default is scaled as 1 - (1 - rate)^(hold / 10). Runs that default return nothing to equity. This uses its own random-number stream, so switching it on or off never changes the other draws.
- Reported: chance DSCR falls below the lender minimum in any year, chance of losing money, IRR percentiles (P10, P50, P90), and which inputs drive the outcome (rank correlation).

**HVAC result.** 9.6% of runs breach 1.25x DSCR; 11.35% lose money; IRR P10 / P50 / P90 = **-17.9% / 53.7% / 79.5%**. The default overlay is 1 - (1 - 6.44%)^0.5 = **3.27%**. The base case (54.3%) is close to the middle (P50), but the left tail shows the downside.

### 4.9 The charge-off method

**What it is.** A **charge-off** means the lender gave up collecting and wrote the loan off. The charge-off rate answers "of loans in this industry that finished, how many ended in a loss?"

**Method.**

> charge-off rate = charged-off loans / resolved loans, where resolved = paid in full + charged off.

- **Only resolved loans** go in the denominator. Loans still active could go either way, so counting them as successes would understate risk.
- **Approval years FY2010-FY2016**, so most loans have had time to resolve.
- Change-of-ownership (acquisition) loans were only labeled separately starting in FY2018, and are too young to have a reliable rate. SearchCase uses the industry-wide rate and shows acquisition loan sizes separately.

**HVAC example** (NAICS 238220, Plumbing, Heating and Air-Conditioning Contractors): 260 charged off of 4,038 resolved = **6.44%**, against **7.29%** for all 7(a) loans. 4,179 loans were disbursed; the other 141 were still active.

### 4.10 Purchase price allocation, §1060 and §197

**What it is.** In an **asset purchase**, the buyer pays for a list of assets, and the IRS requires the price to be split across seven asset classes (IRC §1060). SearchCase models the ones that matter for a small business:

- **Inventory** (Class IV) and **equipment** (Class V): equipment can be deducted fast, through **100% bonus depreciation** or **7-year MACRS**.
- **Non-compete** (Class VI) and **goodwill** (Class VII, the leftover): amortized over **15 years** (§197). Goodwill is the price minus everything else.
- In a **stock purchase** the buyer takes over the company's tax history and gets no step-up: nothing new to deduct.

**HVAC example** (assume $350,000 of the price is equipment, none is inventory).

- Goodwill and §197 intangibles = $1,950,000 - $350,000 = $1,600,000. Amortization = $1,600,000 / 15 = **$106,667 a year**.
- Equipment with 100% bonus depreciation: **$350,000 deducted in year 1**.
- Year-1 taxes at 25%: asset purchase **$0** (deductions wipe out taxable income); stock purchase **$64,464**. The same deal with the simple default (80% of the price amortized over 15 years, no equipment) pays $38,464.
- Buyer IRR: asset **55.7%** vs stock **52.1%**.

**The seller's side.** In an asset sale the seller owes ordinary-income tax (not the lower capital-gains rate) on the equipment gain (recapture, here $350,000). At the same price, with a 10% seller note, the seller nets **$1,350,248** after tax in an asset deal (tax is 37.8% of total proceeds) versus **$1,409,748** (35.0%) in a stock deal. Both figures are nominal and include the note's interest. The gap, **$59,500**, is what a seller might ask the buyer to make up. SearchCase flags all of this as **simplified, not tax advice**.

### 4.11 Net working capital (NWC) peg

**What it is.** The business needs working capital (money tied up in customers' unpaid bills and inventory, less what it owes suppliers) to operate. The buyer expects a normal amount to come with the business. The **peg** is that agreed normal level. If the business is delivered with less at closing, the price falls by the shortfall; with more, it rises.

NWC = accounts receivable + inventory - accounts payable - accrued liabilities (cash-free, debt-free). The peg is the **trailing 12-month average** of monthly NWC, so seasonal swings do not distort it.

**HVAC example.** In October 2025, NWC = $278,700 + $157,000 - $114,000 - $38,400 = $283,300. Averaging the 12 monthly figures gives the peg: **$293,667** (range $248,900 to $353,900). If the estimated closing NWC is $272,500, the true-up is $272,500 - $293,667 = **-$21,167**: the price drops by that amount. The model puts a "NWC true-up" line into sources and uses.

### 4.12 Covenant headroom (Own mode)

**What it is.** A lender's **covenant** is a promise the borrower makes, such as "DSCR at least 1.25x" and "debt no more than 4.5x EBITDA". **Headroom** is how far the business is from breaking it.

- DSCR headroom = DSCR / minimum - 1.
- EBITDA cushion = how much trailing-12-month EBITDA could fall before the test fails.
- **Early warning:** fit a straight line to the last six months of trailing EBITDA, extend it forward, and report the first quarter in which a covenant would fail.

**HVAC example** (illustrative actuals loaded with the example). At March 2028, DSCR is **1.58x** against a 1.25x minimum: headroom = 1.576 / 1.25 - 1 = **26.1%**, and EBITDA could fall **$93,516** before the test fails. Leverage is 3.69x against a 4.5x maximum (headroom 18.0%). But trailing EBITDA has been falling about **$1,271 a month**, and at that pace the DSCR covenant is breached in **Q3 2028** (1.18x). Today looks fine; the trend does not.

### 4.13 Multiple arbitrage

**What it is.** Small businesses sell for lower multiples than larger ones. If a platform company is valued at 4.0x and the owner buys a smaller competitor at 3.5x, the purchased earnings are instantly worth more inside the platform. That gap is **multiple arbitrage**.

Arbitrage = platform exit multiple x add-on EBITDA - add-on price.

**Example** (the default add-on in the model). EBITDA $250,000 bought at 3.5x = **$875,000**. At the platform's 4.0x exit multiple that earnings stream is worth $1,000,000. Arbitrage = **$125,000**, before integration costs (5% = $43,750 here) and before any synergies. SearchCase shows it as its own bar in the value-creation bridge, next to EBITDA growth and debt paydown.

**HVAC value bridge (no add-ons)**, which explains where the $1,895,281 of exit equity came from:

| Step | Amount |
|---|---|
| Equity invested at close | $217,000 |
| Fees, closing costs and working capital | -$268,302 |
| EBITDA growth (valued at the entry multiple) | +$746,145 |
| Multiple contraction (4.06x in, 4.0x out) | -$41,479 |
| Debt paydown | +$616,878 |
| Cash generated and kept | +$731,226 |
| Exit costs | -$106,187 |
| **Equity value at exit** | **$1,895,281** |

### 4.14 Global cash flow and the personal guaranty

**What it is.** A bank lending to a small-business buyer lends to a *person* as much as to a company, because every owner of 20% or more signs an **unlimited personal guaranty**. **Global cash flow** adds the owner's household to the picture: what the business can send up, what the household earns, what it spends, and every debt payment on both sides. The **global DSCR** is global cash flow divided by business debt service plus personal debt payments.

- Business cash = year-1 EBITDA - seller consulting fees - business income tax.
- Personal income = the operator salary the business pays (already deducted inside EBITDA, so it is not double counted) + other household income. Personal tax is a flat rate on that income.
- Global cash flow = business cash + personal income - personal tax - household living expenses.
- Global DSCR = global cash flow / (business debt service + personal debt payments).

**HVAC example** (the personal figures are **invented**, typed in only to show the arithmetic: $45,000 other household income, a 20% personal tax rate, $84,000 of living expenses, $28,000 of personal debt payments). Business cash is **$473,936**. Personal income is the $120,000 operator salary plus $45,000, taxed at 20% (**$33,000**). Global cash flow = 473,936 + 165,000 - 33,000 - 84,000 = **$521,936**. Debt service is $286,445 for the business plus $28,000 personal = **$314,445**. Global DSCR = **1.66x**.

**The guaranty summary.** The guaranty covers the *whole* loan ($1,806,302), not only the SBA-guaranteed share ($1,354,727, which protects the lender, not the borrower). With $260,000 of liquid assets and $217,000 going into the deal, **$43,000** is left, about **4.6 months** of household expenses and personal debt payments. Net worth as entered ($260,000 + $540,000 - $310,000 = **$490,000**) is **0.27x** the loan.

**What it deliberately does not do.** Banks each have their own global-cash-flow worksheet and treat items such as depreciation add-backs, rental income and K-1 distributions differently. This is a simplified, transparent version meant for screening. Nothing personal is assumed: empty fields print as "not provided", and the one default, a 20% personal tax rate, is labeled as a placeholder.

### 4.15 The structure optimizer

**What it is.** Price and earnings are what they are. What a buyer can still negotiate is the **mix of money**: how much cash goes in, how big the seller note is, and whether the seller waits for payment (a **standby**). The optimizer tests a grid of mixes and keeps only those a lender can approve, so the choice is among legal structures instead of a guess.

**The hard constraints** (each tested on the model's own numbers):

1. **Equity injection.** At least 10% of total project cost, which includes the financed guaranty fee (SOP 50 10 8.1, Appendix 15). A seller note counts toward it only on **full standby**, no payments for the whole 10-year loan term, and standby debt can cover at most **half** of the required injection, so at least half is the buyer's cash.
2. **Loan cap.** The 7(a) loan cannot exceed $5,000,000. If a mix would need more, the model pushes the excess into cash; the optimizer treats that as a failure of the mix as specified.
3. **DSCR at least 1.25x**, on the lender's basis, on the historical test and in **every** projected year. A seller note that is not on full standby adds its payments to debt service.
4. **No earnout.** SBA 7(a) does not allow seller earnouts (Appendix 15, A.8), so every mix is tested with the earnout removed.
5. **The user's seller-note limits**: a maximum size as a share of price, and which standby lengths the seller will accept.

**The search.** Cash equity from 5% to 40% of project cost in 1-point steps; seller note from 0% up to the user's limit (30% by default) in 2.5-point steps; each allowed standby length (none, 2 years, full). That is **1,332** structures for the HVAC example. The **efficient frontier** is the best feasible IRR at each level of cash in.

**HVAC example.** **1,167** of the 1,332 structures pass; the other **165** all fail the same way, the equity injection. The top pick by IRR is **6% cash, a 30% seller note on full standby**: cash in **$130,200**, SBA loan **$1,494,328**, seller note **$585,000**. The injection works because $130,200 of cash plus **$110,476** of standby credit reaches the **$220,953** required. Buyer IRR is **69.4%** against **54.3%** for the structure the example ships with ($217,000 in), and the lowest DSCR is **2.03x** against 1.68x. Ranking by least cash picks the same structure.

**Why it can be a trap.** The most levered structure has the highest IRR and also the thinnest margin for error. SearchCase shows the downside-scenario DSCR next to the pick: **1.86x** for the top pick against 1.54x for the current structure, both comfortably above 1.25x here, but check it on your own deal.

**How a structure fails, in the example.** The same 6% cash and 30% note with only a 2-year standby is **$90,753** short of the injection, because the note earns no credit. 5% cash and no note is **$114,209** short. With no seller note at all, the cheapest passing structure is **11% cash** ($238,700) at **51.5%** IRR: the 10% minimum is measured on a base that includes the financed fee, so exactly 10% is not enough.

**The frontier.** **35** points, from $130,200 in at 69.4% to **$868,000** in at **27.1%**. Each extra dollar of cash costs return and buys cushion.

**When nothing passes.** At a **$9,000,000** price (18.75x EBITDA) all 1,332 structures fail DSCR. The best any reaches is **1.04x**, and 984 of them also break the loan cap. The optimizer says so, names DSCR as the binding constraint, and solves for the highest price at which some structure passes: **$7,412,000** (15.44x EBITDA), where the best structure returns no IRR at all. Passing the lender's tests is not the same as being a good deal.

**What it deliberately does not do.** It does not search price, the note's interest rate or term, or the loan's rate; those come from the model. It uses a grid, not a continuous solver, so the true optimum can sit between grid points. It tests the SOP rules as the model implements them and cannot know a particular lender's overlays.

### 4.16 Comparing deals side by side

**What it is.** Compare runs the full model and a 1,000-run simulation for 2 to 4 deals and lines them up in columns: price and multiple, cash to close, senior loan, historical, year-1 and lowest DSCR, buyer IRR and MOIC, the payback year, the industry's SBA charge-off rate, the simulated risks, red-flag counts, and a pass or fail on the SBA constraints (the same tests the optimizer uses, applied to each deal as structured, plus the earnout ban). Green marks the best value in each row; a row with no direction (price, loan size) or a tie has no green.

**Payback year** is the first projected year in which cumulative cash flow to equity (after debt service, capex, working capital and taxes) reaches the cash put in at closing. It ignores the exit, so a deal that only pays back when it is sold shows "Not in hold".

**The verdict** is built only from the computed numbers. The strongest deal is the one with the highest risk-adjusted score among the deals that pass every SBA test (among all deals if none passes). The sentence lists up to four rows where it is best, and adds a line for every deal that fails the SBA tests and, when another deal has a higher IRR, why that deal is not the pick.

**Worked example: the three case studies with the HVAC example** (each case study in its final form: the pest-control deal as structured, the grill after its quality-of-earnings review, the collision shop restructured):

| | Pest control | HVAC | Collision (restructured) | Grill (after QoE) |
|---|---|---|---|---|
| Price / adj. EBITDA | **3.77x** | 4.06x | 5.33x | 6.29x |
| Historical DSCR | **1.82x** | 1.68x | 1.47x | 1.09x |
| Buyer IRR | **57.5%** | 54.3% | 21.9% | none (equity lost) |
| Payback year | 2 | 2 | 5 | Not in hold |
| Industry charge-off rate | **3.1%** | 6.4% | 5.3% | 10.2% |
| Chance of losing money | **6%** | 11% | 39% | 65% |
| SBA constraints | Pass | Pass | Pass | Fail |
| Risk-adjusted score | **97** | 70 | 33 | 0 |

The verdict reads: pest control "is the strongest of these 4 deals on the computed numbers: it passes every SBA test and has the best historical DSCR (1.82x), buyer IRR (57.5%), chance of losing money (6%) and purchase multiple (3.77x)", and the grill "fails the SBA tests: Historical DSCR is 1.09x, below the 1.25x the lender needs every year." Pest control and HVAC tie on payback (year 2), so that row has no green.

**Limits.** The score ranks only the deals on screen against each other. The verdict is a screen, not advice: it cannot see anything that is not in the inputs.

### 4.17 The investor one-pager

**What it is.** *Documents → Investor one-pager (PDF)*: the one page a searcher sends to search-fund investors, printed to exactly one Letter page. The **thesis** (investment thesis, why it is for sale, value-creation plan, who runs it, the ask, and who prepared it) is the searcher's own words, saved in the browser. A blank field prints as "To be written by the searcher." SearchCase never writes thesis text.

**From the model:** headline numbers, sources and uses, returns (investor and searcher in search-fund mode, the buyer's otherwise), DSCR for the historical test and each projected year, and key risks:

1. **Debt coverage.** The lower of the historical and lowest projected DSCR, and how far EBITDA could fall before it hits 1.25x (1 - 1.25 / DSCR). Below 1.25x is high risk; below 1.5x is flagged as thin.
2. **Industry charge-off rate** against the 7(a) average of 7.29%, or a note that it is not set.
3. **Customer concentration** as entered: 20% or more is a watch item, 30% or more high risk.
4. Up to two other high-severity red flags.

**The optimizer's pick** appears only if the optimizer has been run on this exact deal in this session (or from the button on the page). It says whether the pick is applied.

**HVAC example** (`docs/investor-onepager-example.pdf`, thesis left blank on purpose): sources = uses = **$2,218,302**; buyer IRR **54.3%**, MOIC **8.73x**; exit value **$2,654,666** and equity at exit **$1,895,281** in year 5. DSCR is 1.68x historical, then 1.79x, 1.91x, 2.04x, 2.17x and **2.32x** in years 1 to 5. Risks: "Debt coverage: lowest DSCR 1.68x" (EBITDA could fall **25%** before 1.25x), "Industry SBA charge-off rate 6.4%, below the 7(a) average", "Top customer 4% of revenue". Optimizer's pick: 6% cash, 30% seller note on full standby, cash in $130,200, IRR 69.4%, not applied.

### 4.18 The deal pipeline

**What it is.** A board from first look to close: **Sourced → NDA → CIM review → IOI → LOI → Diligence → Closed**, plus **Passed** for deals you walk away from (hidden unless "Show passed deals" is on). Each card shows the name, industry, asking price and multiple, and a **quick screen**: does the business pass the lender's 1.25x DSCR at the *asking* price, using the historical test (adjusted EBITDA less any seller consulting, over the first full year of debt service on the deal's financing). The "As modeled" line shows the price, IRR and DSCR you have actually modeled, which can differ from the asking price. Each card also holds notes, the broker, a next step with a date (flagged overdue, today or this week) and, for passed deals, the reason. **Open model** loads the deal; everything is saved in the browser.

**Moving cards.** Drag and drop, the ← → buttons, or focus a card and press the left or right arrow key (Enter edits it). A screen-reader announcement says where the card went, for example "Moved Example: Residential HVAC service to Diligence."

**Seeded examples.** A first visit starts with the four example deals, each named "Example: …" with an EXAMPLE badge and no notes, broker or dates, so nothing about a real listing is implied. "Remove the 4 example cards" clears them.

| Example card | Stage | Asking | Multiple | Quick screen at asking | As modeled |
|---|---|---|---|---|---|
| Residential HVAC service | LOI | $2.10M | 4.4x | Passes, **1.57x** | $1.95M, IRR 54.3%, DSCR 1.79x |
| General dental practice | CIM review | $1.40M | 4.4x | Passes, **1.49x** | $1.35M, IRR 48.8%, DSCR 1.58x |
| B2B managed IT services (search fund) | IOI | $11.0M | 5.3x | Passes, **2.04x** | $10.5M, IRR 26.4%, DSCR 2.39x |
| Laundromat | Sourced | $650K | 4.5x | Passes, **1.59x** | $600K, IRR 35.4%, DSCR 1.75x |

The screen is a first filter, not the SBA test: it ignores the $5M loan cap (the B2B deal is over it) and the equity injection, which the model and the optimizer check.

### 4.19 The LOI draft

**What it is.** *Documents → LOI draft*: a non-binding letter of intent written from the deal's structure, editable in the form beside it, printable to PDF and downloadable as .docx. It opens with **"A TEMPLATE FOR DISCUSSION, NOT LEGAL ADVICE; HAVE AN ATTORNEY REVIEW IT."** Party names and the date are never filled in for you: until you type them they print as [Date], [Seller name], [Company legal name] and [Buyer name or acquisition entity].

**Sections:** purchase price and consideration (cash at closing and the seller note with its rate, term and standby), working capital (a peg from the NWC workbench, or "[$ amount to be set in due diligence]"), financing (the SBA 7(a) loan, its 10-year term at Prime plus a spread, the equity injection and the SBA seller rules), **conditions to closing** (SBA and lender approval, diligence including quality of earnings, a definitive agreement, the lease and key contracts, no material adverse change), due diligence, definitive agreement and closing, transition, non-competition, and the binding sections: exclusivity, confidentiality, expenses, the **non-binding** clause and governing law.

**HVAC example** (`docs/loi-example-hvac.pdf` and `.docx`): purchase price **$1,950,000**; cash at closing **$1,755,000**; seller note **$195,000** (10% of the price) at 6% over 5 years on **full standby** for the life of the SBA loan; SBA 7(a) loan of about **$1,806,302**; equity of at least **$217,000**; **sixty (60) days** of diligence and of exclusivity; closing targeted within **ninety (90) days**.

### 4.20 Share links

**Copy share link** puts the whole deal in the URL after the `#` (compressed with LZ-String), so the link works without a server and the deal never reaches one: browsers do not send the part after `#`. The HVAC example's link is **1,634** characters of hash. Opening a link keeps only the model's own input fields plus the financials, NWC and Own data, after range checks. **Personal guarantor figures** (assets, liabilities, living expenses, personal tax rate) are stored separately in the browser and are never written into a link; a test fills them and checks the link's contents.

### 4.21 The first-run tour

The first time someone opens the app without a link, a five-step tour (model, optimizer, compare, loan package, pipeline) switches to each view and explains it in two sentences. It is a small non-modal panel: Back, Next, Skip, Escape to close, focus moves into it. Once skipped or finished it does not come back. Share links and example links never start it.

---

## 5. Design decisions and tradeoffs

| Decision | Why | What it costs |
|---|---|---|
| **Everything runs in the browser.** No server, no account, no analytics. The deal lives in the URL. | Deal data is sensitive; users keep it. Hosting is a static site, so nothing to maintain or breach. | No sync across devices, no shared workspaces. Saved deals live in one browser unless exported. |
| **One pure function, runModel(inputs), is the engine.** Same inputs always return the same result; the UI, the simulation, the solver, the Excel export and the tests all call it. | One source of truth. A bug fix lands everywhere. Testing is easy. | Simulations that call it thousands of times must be fast; it runs in a web worker. |
| **Monthly debt, annual operations.** Loans amortize monthly; revenue, margin and tax are yearly. | Debt service is where monthly precision matters; yearly operating models match how searchers underwrite. | Seasonality and intra-year cash dips are not modeled. |
| **Seeded Monte Carlo.** | Reproducible: the same inputs always show the same percentages. | A fixed seed can hide how much the answer would move with other seeds (at 2,000 runs the sampling error is small but real). |
| **Excel export with live formulas.** | Lenders and investors audit in Excel. A model they can change is trusted; a PDF of values is not. | Every calculation exists twice (TypeScript and Excel formulas). A reconciliation test guards that (section 7). |
| **Simple tax model.** Federal and state marginal rates, a few asset classes, NOL carryforward. | Enough to compare structures. Complete tax modeling would be a different product. | Not tax advice; edge cases (state apportionment, AMT, partial-year rules) are out. |
| **Industry data baked into the build.** 949,395 SBA loans aggregated by NAICS code at build time and shipped as one JSON file. | Fast, offline, no data service. | The data goes stale until rebuilt. Acquisition loans were only tagged from FY2018. |
| **Red flags as rules, not scores.** Each is a plain-English statement with a severity. | A user can see exactly why something fired and argue with it. | No single "deal score" to rank deals at a glance (the Compare view does rank, by a risk-adjusted score built from the simulation). |
| **Case-study numbers are computed live.** The narrative text reads values from the model rather than quoting them. | The write-ups cannot go out of date when the model changes. | Narrative is more code than static copy. |

---

## 6. Known limitations

Be direct about these. An interviewer who sees you name a limitation before they find it will trust the rest.

1. **Illustrative data.** The sample deals and case studies are invented. Only the SBA statistics are real.
2. **SBA rules snapshot.** The rules and fees are SOP 50 10 8.1 (effective Oct 1, 2026) and the FY2027 fee schedule. Prime is set to 7.25% (as of Dec 10, 2026) and is editable; rules and rates change.
3. **Not tax, legal or investment advice.** The tax module uses simplified rates and a limited set of asset classes.
4. **Charge-off rates are industry-wide and backward-looking.** Cohorts are FY2010-16 approvals. Acquisition loans were tagged only since FY2018 and are unseasoned. Small industries (like pest control, 451 resolved loans) have noisy rates.
5. **A resolved-loans rate is not a probability for one deal.** SearchCase converts it to a hold-period default chance, which assumes defaults are spread evenly over the 10-year term.
6. **Monte Carlo draws are bell curves.** Real small-business outcomes have fatter tails (a lost customer, a key employee leaving). The default overlay is the model's way to represent that, but it is a simplification.
7. **Annual projections.** No seasonality, no revolving line of credit, no owner-draw timing.
8. **Add-ons are stylized.** Fixed price, financing split and synergy phase-in; integration risk is a cost percentage, not a model.
9. **Quality-of-earnings is a first pass.** The heuristics propose adjustments; they do not replace an accountant reviewing the general ledger and tax returns.
10. **Own mode uses straight-line extrapolation** for the early warning. It cannot see a known upcoming event such as a contract expiry.
11. **The seller note is modeled as a single note** with standby, accrual and amortization options. Real notes carry subordination and default terms the model does not simulate.
12. **Lender policy overlays are not modeled.** Individual lenders set their own rules on top of SBA's (a higher DSCR, required guarantors, collateral) that SearchCase does not know.

---

## 7. How it was verified

A financial model is only worth trusting if you can show how it was checked. There are five layers:

1. **Published worked examples.**
   - The **Stanford search fund primer (2021)**, Structure 1: SearchCase's capitalization matches the primer exactly; the waterfall reproduces the primer's payouts within $1,000; the full model lands within 10% of exit equity and 2 points of investor IRR (debt terms are assumed, so some difference is expected and documented).
   - **SBA SOP 50 10 8.1** fee-chart examples: a $100,000 loan with an 85% guarantee pays $1,700; a $5,000,000 loan with a 75% guarantee pays $138,125.
   - **IRS Publication 537** installment-sale example (the gross profit percentage): 60% of every principal dollar is gain.
2. **Independent math libraries.** 660 seeded random cases (loan payments, IRR on random cash-flow streams, monthly amortization rolled up by year, DSCR) were generated with Python's numpy-financial and stored as fixtures. The model matches to 1e-9 (payments, DSCR) and 1e-7 (IRR).
3. **Excel reconciliation.** The exported workbooks are recalculated by LibreOffice and compared to the app's numbers. 27 workbooks, 80,136 formula cells, **0 mismatches**. If the formulas and the code ever disagree, the test fails.
4. **Property tests.** Randomized inputs checked against rules that must always hold (sources equal uses, the fee gross-up converges, balances never go negative, DSCR times debt service equals EBITDA, and so on).
5. **Application tests.** Unit tests, browser end-to-end tests of every view, and an accessibility audit.

What this does **not** prove: that the sample assumptions are realistic, that SBA's rules are unchanged since the snapshot, or that any forecast will happen.

---

## 8. Thirty questions an interviewer might ask

Answers describe the finance and the app. Where the honest answer is "it depends" or "the app does not model that", it says so.

### Finance concepts

**1. What is the difference between SDE and EBITDA, and why does the app show both?**
SDE is what a single owner-operator takes out of the business (profit + their pay + perks + one-offs). EBITDA is the profit after paying someone a market salary to run the business. Small-business listings quote price as a multiple of SDE; lenders and investors underwrite EBITDA, because the buyer will not work for free. In the HVAC example: SDE $600,000, EBITDA $480,000, so the same $1,950,000 price is 3.25x SDE but 4.06x EBITDA.

**2. What is DSCR, and why does 1.25x matter?**
Debt service coverage ratio = earnings available for debt service / debt payments for the year. At 1.0x the business just pays its bank. The SBA requires at least 1.25x for an acquisition so that earnings can fall about 20% before payments are missed. In HVAC year 1: $512,400 / $286,445 = 1.79x. The app also shows the cash version after capex and taxes (1.42x) and a historical version (1.68x) using today's documented earnings.

**3. Why does the SBA fee need a "gross-up"?**
The fee is charged on the loan, and the loan includes the financed fee. A bigger loan has a bigger fee, which makes the loan bigger. The app repeats the calculation three times until it settles: $46,944, $48,264, $48,301, $48,302. The result is a loan of $1,806,302 whose fee is $48,302.

**4. What is the equity injection, and how can a seller note count toward it?**
SBA requires the buyer to put in at least 10% of the project cost in cash or equivalents. A seller note that is on **full standby** (no payments for the whole loan term) may count for part of that, up to half of the required injection. The app checks this and shows the rule. The case study "Metro Auto Collision" shows the other benefit: a standby note is not debt service, so it improves DSCR.

**5. Why is IRR 54% on the HVAC deal, and should anyone believe it?**
The buyer put in $217,000 and gets back $1,895,281 in five years (8.73x). The high number comes from using only 10% equity. It is believable as arithmetic and fragile as a prediction: a small drop in EBITDA hits the equity first. That is why the app pairs IRR with DSCR, a downside scenario, and a simulation in which 11.35% of runs lose money.

**6. IRR versus MOIC: when do they tell different stories?**
MOIC ignores time; IRR rewards speed. 2.0x in two years is a 41% IRR; 2.0x in ten years is 7%. For a given MOIC, a longer hold means a lower IRR. In the search-fund waterfall the two diverge further because investors put in search capital two years before closing, so the IRR (26.4%) is lower than the MOIC alone would suggest.

**7. How does a search fund pay the searcher?**
Investors fund the search and the purchase. They get their money back with a 7% compounding preferred return (their search capital counts at a 1.5x step-up), then share the remaining proceeds. The searcher earns up to 25% of that remainder in three parts: a third at closing, a third that vests over time (4 years), and a third that vests with performance (0% at 20% investor IRR, 100% at 35%). In the B2B sample the searcher ends at 20.59%, worth $3.9 million of $27.7 million.

**8. Why do investors get a "participating" preferred, and what does the step-up do?**
Participating means the investor takes the preference *and* shares in what is left; a non-participating preferred would take only the greater of the two. It rewards investors for funding the risky search period. The step-up gives search-capital dollars credit at 1.5x, so the people who funded the search before there was a company get paid for that risk.

**9. What is multiple arbitrage? Is it free money?**
Buying earnings at a lower multiple than the platform will be valued at. $250,000 of EBITDA bought at 3.5x costs $875,000 and is worth $1,000,000 at a 4.0x platform multiple: $125,000. It is not free: integration costs (5% in the example), the risk the add-on's earnings fall after the sale, and the possibility that the platform does not get the higher multiple.

**10. What is a quality-of-earnings review, and what does the app's version do?**
A QoE is an accountant's check that the earnings a seller reports are real and repeatable. The app's Financials view maps the P&L into categories, proposes normalizing adjustments (owner pay, one-time costs, related-party rent), tracks each as accepted or rejected, and flags anomalies like margin swings or growth concentrated in the last year. It is a first pass, not a substitute: an accountant checks the ledger against bank statements and tax returns.

**11. What is a net working capital peg, and what does a true-up do?**
The peg is the normal level of working capital the business should be delivered with, set as the trailing 12-month average of receivables plus inventory minus payables and accrued liabilities ($293,667 in the example). At closing, estimated NWC of $272,500 is $21,167 below the peg, so the price is reduced by that amount. Without a peg the seller could collect receivables and run down the business before closing.

**12. Why prefer an asset purchase, and why does the seller usually prefer stock?**
In an asset purchase the buyer gets a stepped-up tax basis: equipment can be deducted quickly and goodwill amortized over 15 years. In the example that makes year-1 taxes $0 instead of $64,464 and lifts IRR from 52.1% to 55.7%. The seller, though, pays ordinary-income rates on recaptured depreciation in an asset sale; in the example the seller nets $1,350,248 versus $1,409,748 in a stock sale. The negotiation is who pays the $59,500 difference.

**13. What are §1060 and §197?**
§1060 requires buyer and seller to allocate the price of an asset purchase across asset classes using the same numbers. §197 says that most acquired intangibles (goodwill, non-compete agreements) are amortized straight-line over 15 years. In the example, $1,600,000 of goodwill gives $106,667 a year of deductions.

**14. Why does the SBA prohibit earnouts, and what does the app do about it?**
An earnout makes part of the price depend on future results, so the actual debt burden is unknown when the loan is made. SOP 50 10 8.1 prohibits it in an SBA acquisition. If a user enters one with an SBA loan the app fires a rule-breach flag. In a conventional loan it models the payment as a cash outflow in the year the target is met.

**15. What is covenant headroom?**
How far the business is from breaking a promise to the bank. DSCR headroom = DSCR / minimum - 1; in the example 1.576 / 1.25 - 1 = 26.1%. The cushion in dollars is how far EBITDA can fall before the test fails ($93,516). The early warning projects the trend forward to name the quarter when the breach would land.

**16. What is a standby seller note, and why would a seller agree?**
A note with no payments for years. The bank treats it like equity; the seller waits. Sellers accept it to close a deal they could not otherwise close, to get a higher price, or for the interest (6% accruing in the example; $195,000 grows to $260,954 over five years). It is the lever in the "saved by structure" case study.

**17. Should a buyer pay the walk-away price?**
No. The walk-away price is where the lender's DSCR test just passes: $2,696,000 for HVAC, 5.6x EBITDA. It tells the buyer the ceiling set by the bank, not what the business is worth. Paying it would leave the buyer with a deal that passes on day one and has almost no cushion. It is a limit to stop at, not a target.

### Monte Carlo and data

**18. How does the Monte Carlo work, and what does "9.6%" mean?**
The app reruns the full model 2,000 times with random growth, margin, exit multiple and interest-rate draws (correlated growth and margin). In 9.6% of those runs DSCR fell below 1.25x in at least one year. It is a statement about the assumptions, not about the world: change the input volatility and the percentage changes.

**19. Why use a seeded random generator?**
So that results are reproducible. Same inputs, same seed, same percentages, every time. It also lets tests check exact outputs. The seed can be changed to see how stable the answer is.

**20. Where does the charge-off rate come from, and what are its limits?**
SBA's public 7(a) loan data. The rate is charged-off loans divided by resolved loans (paid in full plus charged off) for approvals in FY2010-16. For HVAC, 260 / 4,038 = 6.44% against 7.29% for all 7(a). Limits: it is industry-wide, not specific to acquisitions (those were tagged from FY2018 and are unseasoned); small industries have few loans; and past performance of a program is not a forecast.

**21. How does the charge-off rate feed the risk analysis?**
It sets a default overlay in the simulation: chance of default within the hold = 1 - (1 - rate)^(hold/10). For HVAC and a 5-year hold, that is 3.27%. Runs that default lose all equity. It is on its own random stream, so enabling it does not change the other draws.

**22. What would make you doubt a deal that passes the DSCR test?**
Add-backs that are a large share of SDE (the grill case study: 52%); a high charge-off rate industry (restaurants: 10.2%); high total leverage even with fine coverage (the collision case study: 5.3x EBITDA at closing); owner dependence; and a downside-case DSCR below 1.0x.

### The app and the engineering

**23. How is the app structured?**
A pure TypeScript engine (runModel) takes a deal's inputs and returns every number. A React interface calls it; a web worker runs the Monte Carlo; an exporter writes the Excel model; tests call the same engine. Data (SBA loans) is a JSON file built ahead of time. There is no server. See docs/ARCHITECTURE.md for the diagram.

**24. Why is the whole thing client-side? What does that cost?**
Privacy (a deal never leaves the browser), simplicity (a static site) and cost. The cost is no cross-device sync or team sharing; share links and JSON export are the workaround.

**25. How do you know the Excel export agrees with the app?**
A test builds workbooks for 27 deal configurations, recalculates them in LibreOffice and compares every output cell to the app. 80,136 formula cells, 0 mismatches. A failure means the formulas and the code have drifted.

**26. How was the model validated against something outside itself?**
Three published sources (the Stanford search fund primer, SBA's own fee examples, IRS Publication 537) and 660 seeded cases from numpy-financial. See section 7.

**27. What happens if the SBA changes a rule or the prime rate moves?**
Prime is an editable input (default 7.25% as of Dec 10, 2026), so rate changes are immediate. Rules and fees are constants in one file (sba.ts) with the source cited next to each, so a change is a one-file edit, and the benchmark tests that hard-code the published examples will flag affected numbers.

**28. What would you build next?**
Items that follow from the limitations: monthly operating projections with seasonality, a revolving line of credit, lender-specific overlays, and data refreshes from SBA on a schedule. Also tracking acquisition-only loan outcomes as the FY2018+ cohorts season.

**29. What are the three biggest weaknesses?**
(1) Inputs drive everything; the app cannot tell if a seller's numbers are true. (2) The Monte Carlo uses bell-curve assumptions and cannot capture a sudden loss of a key customer or employee except through the default overlay. (3) The tax and SBA modules are simplified snapshots, not advice.

**30. Walk me through how a buyer should use it on a new listing.**
Enter price, revenue and cash flow. Read the first line (year-1 DSCR against 1.25x and the IRR). Check the red flags. Open Financials and replace the seller's numbers with the documented ones. Check the downside case and the simulation. Compare structures to see what a seller note or consulting agreement does. Find the walk-away price, and stop there. Export the memo or the Excel model for the lender.

---

## 9. Glossary

- **7(a)**: SBA's main small-business loan program; the SBA guarantees 75% of loans over $150,000.
- **Add-back**: an expense the seller says is not a true business cost and should be added to earnings.
- **Amortization**: paying a loan down in regular payments of principal plus interest.
- **Charge-off**: a loan the lender has written off as a loss.
- **Covenant**: a condition of the loan the borrower must keep meeting.
- **DSCR**: debt service coverage ratio.
- **EBITDA**: earnings before interest, taxes, depreciation and amortization.
- **Equity injection**: the buyer's own money in the deal (SBA minimum 10%).
- **IRR / MOIC**: yearly return rate / money multiple.
- **NAICS**: the code that classifies each industry; SBA data is grouped by it.
- **NWC peg**: the agreed normal level of working capital.
- **QoE**: quality of earnings review.
- **SDE**: seller's discretionary earnings.
- **Search fund**: an investor-backed vehicle that funds one person to find, buy and run a small company.
- **Standby**: a seller note that makes no payments for a stated period.
- **Step-up**: a multiplier giving search-capital dollars extra credit at closing.
