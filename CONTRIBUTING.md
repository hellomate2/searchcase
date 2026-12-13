# Contributing

Thanks for looking. SearchCase is a small codebase with one rule: **numbers must be right and checkable.** Please read this before opening a pull request.

## Setup

```bash
npm install
npm run dev          # http://localhost:5173 (landing at /, modeler at /app/)
```

Requirements: Node 22+. The browser tests use Google Chrome (set `CHROME=/path/to/chrome` if it is not at `/usr/bin/google-chrome`). The Excel reconciliation test needs LibreOffice (`soffice`) and is skipped when it is missing.

## Commands

| Command | What it does |
|---|---|
| `npm test` | Unit, property, benchmark and Excel-reconciliation tests (vitest) |
| `npm run typecheck` | `tsc -b` (strict, `noUnusedLocals`, `erasableSyntaxOnly`) |
| `npm run lint` | oxlint |
| `npm run e2e` | Builds, then runs the Playwright tests against the production build |
| `npm run a11y` | axe-core audit of every view (needs `npx vite preview --port 4317` running) |
| `npm run memo:pages` | Checks the memo prints to exactly one page |
| `node scripts/guide-pdf.mjs` | Rebuilds `docs/DEV-GUIDE.pdf` from the markdown |

Before you push: `npm run typecheck && npm run lint && npm test && npm run e2e`.

## Ground rules

1. **The engine stays pure.** Nothing in `src/model/` may touch the DOM, the clock, `localStorage` or an unseeded random number. If a function needs "today", pass it in.
2. **Every rule and constant is cited.** SBA and IRS numbers sit next to the source in `sba.ts`, `seller.ts` or the README's Methodology table. Add the citation in the same change as the number.
3. **A number change needs a test.** If you change a formula, a benchmark, or a default, expect to update `tests/` and, when the number appears in `docs/DEV-GUIDE.md`, the guide. `tests/guide.test.ts` fails when they disagree; that is the point.
4. **Keep the Excel export in sync.** If `runModel` changes, change `src/export/xlsx.ts` and run `tests/xlsx.test.ts`. The goal is 0 mismatches.
5. **No outside network calls or accounts.** The one exception is the optional GoatCounter image beacon in `src/analytics.ts` (page path and fixed event names only, never deal data). The CSP allows nothing else and `tests/deploy.test.ts` and `tests/analytics.test.ts` check it.
6. **Examples are labeled.** Sample deals and case studies are invented. They must say so in the UI, the memo and the export (`isExample`).
7. **No tax or legal advice.** Tax features keep their "Simplified. Not tax advice." label.

## Adding things

**A new input.** Add it to `DealInputs` in `types.ts`, a default in `defaults.ts`, a range in `limits.ts` (every field must have one), a field in `InputsPanel.tsx`, and a test. Share links keep working because missing fields fall back to defaults.

**A new red flag.** Add a rule to `flags.ts` that returns a severity and a plain-English sentence with the numbers in it. Add a test for the threshold.

**A new case study.** Add the deal inputs and variants to `src/model/cases.ts` and the narrative to `Story` in `src/ui/Cases.tsx`, reading values from the model rather than typing them. Real SBA statistics go in `stats` and `tests/cases.test.ts` checks them against `public/data/sba-7a.json`.

**A new view.** Add it to `View` and `VIEWS` in `App.tsx`, load it lazily in `ui/prefetch.tsx`, and add it to `scripts/a11y.mjs`.

## Style

- TypeScript strict. No `any`; no non-null assertions on data from outside.
- Money is whole dollars, rates are decimals (0.10 = 10%).
- Comments explain *why* (the rule, the source, the trap), not what the line does.
- UI copy is plain English, short sentences, no jargon without a glossary term.
- Lint: oxlint with the React hooks rules as errors. The "only export components" rule is off because several files deliberately export a component together with its helpers; the cost is a full reload (instead of hot reload) when those files change in dev.

## Reporting a numbers bug

Open an issue with the inputs (use **Share link**), the number you got, and the number you expected with its source. A failing test is the best bug report.
