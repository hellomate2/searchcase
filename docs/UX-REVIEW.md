# Phase 7 UX review (Dec 12, 2026)

A heuristic review done as two first-time users:

* **Maya, a self-funded searcher** who has a broker listing open and wants to know in a few minutes whether the deal can carry SBA debt.
* **Jordan, a Berkeley sophomore** who has heard of "search funds" and wants to understand how a leveraged small-business buyout works.

Before screenshots are in docs/ux/before-*.png (and screenshots-review/before/). After screenshots are in docs/ux/after-*.png. docs/ux/before-after-model.png puts the two side by side.

## Top friction points found and what changed

| # | Friction (before) | Who it hurt | Fix (after) |
|---|---|---|---|
| 1 | **No onboarding.** A first visit opened a fully populated HVAC example with 40+ inputs. Neither user knew which three numbers mattered or how to start their own deal. | Both | A **welcome screen** on first visit only: three fields (asking price, revenue, cash flow/SDE, plus an optional industry and an SBA checkbox) → "Build my model". It accepts "1.5m", "450k" and "1,500,000", and pasting a listing or opening an example are one click away. A "Your first read" banner then explains the result in one sentence (DSCR vs. the 1.25x lender minimum, and the IRR) with the next step. An e2e test times it from page load to a result and requires under 60 s; the scripted run takes a few seconds. |
| 2 | **10 result tabs** overflowed the row (Diligence was clipped at 1440 px), and related views (Projections/Debt, Returns/Value creation/Sensitivity, Red flags/Risk/Industry data) were scattered. | Both | **Five groups**: Overview · Cash flow · Returns · Risk · Diligence, with a sub-tab pill row inside each group. The Risk group shows the red-flag count badge, each group remembers its last sub-tab, and arrow, Home and End keys work on both rows. |
| 3 | **The topbar mixed 7 navigation items with 6 deal actions** (deal picker, Save, Paste, Share, Documents, Export), so it was hard to tell "where am I" from "what can I do". | Both | The topbar now holds only navigation, split into **This deal** (Model, Financials, Structure, Own) and **All deals** (Pipeline, Compare), plus Learn and the theme toggle. Deal actions moved into the **deal header** next to the deal name. |
| 4 | **Every input was visible at once**: guaranty-fee toggles, standby terms, accrual, earnouts, tax rates, exit costs, intangible %, add-ons, vesting and diligence inputs. | Jordan | **Simple / Pro** input detail switch. Simple, the default for new visitors, keeps the inputs that move the answer most. Pro shows everything and is remembered. Simple mode ends with a "Show all inputs" prompt so nothing is hidden by surprise. |
| 5 | **Empty, loading and error states were all different** (plain paragraphs, ad-hoc boxes, bare "Loading…" text). | Both | One **EmptyState / Loading / ErrorNote** component set (icon, title, explanation, next action), used in Pipeline, Compare, Financials, Industry data, Own, Board pack, Value creation, Risk and the app shell. Errors are role=alert and look the same everywhere. |
| 6 | **The dark topbar and light body read like a template**, colors were dozens of hard-coded hex values, and there was no dark mode. | Both | **A token-based design system** (src/styles/tokens.css): a type scale, 4-px spacing, radii, motion, neutrals, brand and semantic colors, chart colors and shadows. A light translucent topbar, Inter Variable bundled with the app (no third-party font request), and a **dark mode** that follows the OS and has a toggle and is remembered. Print always stays light. |
| 7 | **Charts**: the DSCR axis showed ticks like 1.88x and 0.63x that sat between gridlines, colors were hard-coded, and there was no hover detail. | Maya | The right axis now shares the left axis's gridlines with round steps (0.75x, 1.5x, 2.25x…). Bars are rounded, chart colors are tokens (so they work in dark mode), and every bar and point has a hover tooltip with the exact value. |
| 8 | **Number edge cases**: $999,600 rendered as "$1000K", and "IRR is Total loss" read oddly in a sentence. | Both | Compact money rounds across unit boundaries ($1.00M), and a unit test pins the formatting rules. The first-read sentence says "you lose the equity" instead. |
| 9 | **No landing page**: a shared link dropped people straight into a dense tool with no context. | Both | **A landing page at /** with the modeler at **/app/**. It has a hero with the product screenshot (light and dark), a 3-feature strip, a "built on real SBA data and the current SOP" section whose numbers a unit test checks against the bundled data and model defaults, an FAQ, a privacy section, and a footer reading "Built by Dev Lakhani · UC Berkeley". Old share links (#d=…, #example=…, #view=…) at the root redirect to /app/. |
| 10 | **Mobile**: the action buttons wrapped unevenly and the navigation took three rows. | Both | One scrollable navigation row, a two-column action grid with full-width primary actions, and a full-width deal picker. The page never scrolls sideways (e2e check at 390 px). |

## Micro-interactions

* Buttons press down 1 px, and focus rings use the brand color.
* Segmented controls and sub-tabs slide to a raised "on" pill.
* KPI cards carry a colored edge for good, watch and bad.
* Result panels fade in.
* Menus pop in, and toasts slide up.
* Landing feature cards lift on hover.
* Landing charge-off bars grow in.
* Every animation is turned off under `prefers-reduced-motion`.

## Checks

* axe-core (WCAG 2.1 A/AA): **0 violations** across the landing page (light and dark), welcome (including its validation error), Simple and Pro model views, every tab, dialog, menu, memo, LOI, compare, pipeline, financials, structure, Own, board pack, and dark-mode model screens. Run with `npm run a11y`.
* e2e (`e2e/phase7.spec.ts`): landing content and CTA, the legacy-hash redirect, first run under 60 s in Simple mode, Simple→Pro persistence, consistent validation errors, grouped tabs with keyboard navigation and badge, dark mode persistence across the app and landing, and empty states with a next action.
