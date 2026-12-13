# Architecture

SearchCase is a static site. There is no server, database or account. A deal is a plain object (`DealInputs`) that lives in the URL; one pure function turns it into every number on screen.

## The big picture

```mermaid
flowchart LR
  subgraph Browser
    URL["URL hash<br/>#d=compressed deal"] <--> App
    LS[("localStorage<br/>saved deals, pipeline,<br/>checklists, LOI")] <--> App
    App["App.tsx<br/>state + navigation"] --> Views["ui/ views<br/>Results, Financials, Structure,<br/>Own, Compare, Pipeline, Cases, Memo, LOI"]
    Views --> Engine
    Engine["model/ engine<br/>runModel(inputs)"]
    Views --> Worker["mc.worker.ts<br/>Monte Carlo (web worker)"]
    Worker --> Engine
    Views --> Export["export/<br/>xlsx, memo, LOI .docx, lender package"]
    Export --> Engine
  end
  Data[("public/data/sba-7a.json<br/>built from SBA FOIA CSVs")] --> Views
  Build["scripts/build-sba-data.ts<br/>(offline)"] --> Data
```

Everything inside the "Browser" box ships as static files. The only network request the app makes is to fetch its own JSON data file; the Content-Security-Policy (`connect-src 'self'`) forbids anything else. The one optional exception is `src/analytics.ts`, an image request to GoatCounter with a page path or a fixed event name (never a deal), off unless a build sets `VITE_GOATCOUNTER_CODE`.

## Layers

| Layer | Folder | Rule |
|---|---|---|
| **Engine** | `src/model/` | Pure TypeScript. No React, no DOM, no clocks, no randomness unless seeded. Same inputs, same outputs. |
| **Views** | `src/ui/` | React components. They call the engine and format results. They hold no business logic beyond layout and wiring. |
| **App shell** | `src/App.tsx` | Owns the current deal, the view, the hash, saved deals and the pipeline. Passes data down; passes callbacks to views. |
| **Exports** | `src/export/` | Builds the Excel workbook (live formulas), the memo, the .docx LOI and the lender package from a `ModelResult`. |
| **Landing page** | `src/landing/`, `index.html` | A separate page at `/` with its own CSS. The modeler is at `/app/`. |
| **Data** | `public/data/sba-7a.json` | Aggregated offline by `scripts/build-sba-data.ts` from SBA's public loan files. Loaded lazily by the Industry tab. |

## The engine, step by step

```mermaid
flowchart TD
  I["DealInputs"] --> N["normalizeInputs()<br/>limits.ts: clamp every field"]
  N --> E["earnings()<br/>SDE, adjusted EBITDA"]
  N --> S["sizeDeal()<br/>sources and uses, SBA fee gross-up"]
  S --> A["seniorSchedule()<br/>monthly amortization to years"]
  S --> SN["sellerSchedule()<br/>standby, accrual, payoff"]
  N --> T["taxSchedule()<br/>§197, MACRS or bonus, consulting"]
  E --> L
  A --> L
  SN --> L
  T --> L
  L["year loop<br/>revenue, EBITDA, taxes with NOL,<br/>debt service, DSCR, free cash flow"] --> X["exit<br/>EV - costs - debts + cash"]
  X --> W["waterfall()<br/>preferred, vesting, split"]
  W --> R["ModelResult<br/>returns, bridge, SBA checks"]
  L --> R
  R --> F["flags.ts<br/>red flags"]
  R --> MC["montecarlo.ts<br/>2,000 reruns with random draws"]
  R --> SOL["solver.ts<br/>walk-away price by bisection"]
```

`runModel` is documented step by step at the top of `src/model/model.ts`.

### Other engine modules

| Module | Job |
|---|---|
| `finance.ts` | PMT, amortization, NPV, IRR (bisection, Excel convention) |
| `sba.ts` | SBA constants and the fee tiers, each with its rule citation |
| `montecarlo.ts`, `mc.worker.ts` | Seeded simulation, default overlay, driver ranking; the worker keeps the UI responsive |
| `solver.ts` | Highest price that meets a DSCR or IRR target |
| `qoe.ts` | P&L mapping, adjustment ledger, anomaly flags |
| `nwc.ts` | Working-capital peg and true-up |
| `seller.ts` | Seller after-tax proceeds, structure comparison, negotiation search |
| `addons.ts` | Roll-up acquisitions and synergies |
| `own.ts` | Post-close actuals, LTM, covenant tests, early warning, board pack |
| `industry.ts` | Loads and queries the SBA data file |
| `flags.ts` | Red-flag rules |
| `cases.ts` | The three case-study deals and their real SBA statistics |
| `share.ts`, `storage.ts` | URL encoding (lz-string) and localStorage |

## Where state lives

| What | Where | Notes |
|---|---|---|
| The current deal | React state, mirrored to the URL hash | Reloading or sharing the link restores it exactly. Hash keys: `d` (the deal), `view`, `example`, `case`. |
| Saved deals, pipeline, checklists, LOI terms | `localStorage` (keys in `storage.ts`) | JSON export and import move them between browsers. |
| Monte Carlo result | Component state | Recomputed on demand in the worker; deterministic for a given seed. |

## Testing map

| Test suite | Guards |
|---|---|
| `tests/model.test.ts`, `finance.test.ts`, `properties.test.ts` | Engine rules, invariants, random-input properties |
| `tests/benchmarks.test.ts` | Stanford primer, SBA fee examples, IRS Pub. 537, numpy-financial fixtures |
| `tests/xlsx.test.ts` | Excel formulas against the app (LibreOffice recalculation) |
| `tests/guide.test.ts`, `tests/cases.test.ts` | Every number in `docs/DEV-GUIDE.md`; the case studies and their SBA statistics |
| `tests/hardening.test.ts`, `e2e/adversarial.spec.ts` | Hostile and malformed inputs, links and files |
| `e2e/*.spec.ts` | Real-browser flows against the production build |
| `scripts/a11y.mjs` | axe-core accessibility audit of every view |

## Why it is built this way

See "Design decisions and tradeoffs" in [DEV-GUIDE.md](DEV-GUIDE.md#5-design-decisions-and-tradeoffs).
