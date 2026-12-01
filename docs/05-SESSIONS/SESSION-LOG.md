---
doc: session-log
last_updated: 2026-12-01
---
# Session log

## 2026-12-01 (P2 follow-up: questions from PRD)
- **Asked:** "whatever needs to be done is already mentioned in docs-PRODUCTPRD-SOURCE.md" (reply to the Q-27…Q-31 / Q-24 asks).
- **Did:** answered Q-27…Q-31 from PRD §10.1, §10.3 #6, §10.4, §12; three defaults changed (D-25). New check options `orActivityNotApplicable`, `requireSettledBalance`; `prd-rules.test.ts`. 91/91 tests, `tsc` clean.
- **Not answerable from PRD:** Q-24 design system (PRD only gives §12 usability rules, e.g. status not by colour alone).
- **Next:** Q-24, then P3.

## 2026-12-01 (P2.6: Opus engine review)
- **Asked:** "proceed" (after switching to Opus), i.e. BUILD-PLAN 2.6.
- **Found + fixed (failing test first, `review.test.ts`):** (1) a rejected activity whose record was already approved left the case `ready_for_checkout` and dischargeable, because the default policy only checked *blocked*. "No blocked/rejected activity" is now an engine invariant (D-23). (2) Negative, fractional or NaN money amounts were not caught; now fail closed (D-24).
- **Accepted, not changed:** activity rows that mirror records can disagree until P4 syncs them; the engine judges the record (D-21). New Q-31 (N/A instructions vs required approval).
- **State:** 84/84 tests, `tsc` clean. P2 complete. Next: Q-24 design system, then P3.

## 2026-12-01 (P2: workflow engine)
- **Asked:** "Phase P2 only. Pure TypeScript module `src/lib/workflow`: case and activity state machines, and one `checkoutEligibility(case)` function that returns {ready, reasons[]}. Mandatory requirements are data, not hardcoded. Unit tests for Scenarios A-H. No LLM code here. Then doc-sync."
- **Changed:** `src/lib/workflow/` (types, policy, eligibility, money, case-machine, activity-machine, clearance, index) + 9 test files (`sc-a`…`sc-h`, `machines`, fixtures). 79/79 tests pass, `tsc` clean. No files outside P2 paths except `docs/`.
- **Decisions:** D-17 pure snapshot→snapshot+events; D-18 `checkoutEligibility` naming; D-19 policy as data; D-20 engine-only statuses; D-21 records over mirror activities; D-22 reassign in any open status.
- **Assumptions / questions:** Q-27…Q-30 added (cancel when ready, reopen behaviour, post-clearance charges, N/A before assignment).
- **Real vs mocked:** engine real and tested; not yet called by any server action (P3). 2.6 Opus review still open.
- **Next:** Opus review of the engine, owner skims Q-27…Q-30, then P3.

## 2026-12-01 (P1: Foundation)
- **Asked:** "Phase P1 only. Scaffold per DECISIONS.md, then build: DB schema (patient vs admission, case, activity, clearance, document versions, payment, audit), auth + roles (doctor, nurse, billing, admin, patient), append-only audit log written in the same transaction as every mutation, seed script with synthetic users and case CF-DEMO-001. Touch only the paths P1 owns. Tests cite FR ids." The first attempt stopped because the notebook was missing. After "try again", P1 was built.
- **Changed:** package.json + lock, tsconfig, next.config.ts, drizzle.config.ts, src/app/layout.tsx, src/db/{schema,client,audit,migrate}.ts, src/db/queries/patients.ts, migrations 0000 and 0001, src/lib/auth/{permissions,users,session}.ts, data/seed/{seed-data,seed}.ts, 4 test files. Outside the listed paths: vitest.config.ts (to keep .claude skill tests out of the run).
- **Result:** `pnpm vitest run --reporter=dot` → 4 files, **34 passed**; `tsc --noEmit` clean; `db:reset` seeds CF-DEMO-001. `next build` not run.
- **Decisions:** Q-13 answered → D-01…D-09 ACCEPTED; D-12 libsql, D-13 single role per user, D-14 token on case, D-15 no bill table, D-16 audited() in src/db.
- **Assumptions:** Q-26 (required patient fields). Q-03/Q-05/Q-21 defaults are hard-coded.
- **Real vs mocked:** data layer real; identity is demo-only; no UI or engine. 1.4 is partial: the switcher UI moves to P3.
- **Next:** P2 engine. The owner should gitignore `data/*.db*`.

## 2026-12-01 (P0: notebook from PRD-SOURCE)
- **Asked:** "Read docs/02-PRODUCT/PRD-SOURCE.md fully… Create CareFlow's notebook… Put every PRD §10.3 policy gap in OPEN-QUESTIONS as [ASSUMED] with a default. Propose a stack in DECISIONS.md; do not install anything. Then run the doc-sync skill." The first attempt stopped because PRD-SOURCE.md was missing. The owner added it and said "try again".
- **Changed:** created PRD, WORKFLOWS (7 Mermaid flows), SYSTEM-ARCHITECTURE, DATA-MODEL, INTEGRATIONS, BUILD-PLAN (P0 + P1–P6 with paths owned), CURRENT-STATE, DECISIONS, OPEN-QUESTIONS, SCENARIOS, CHANGELOG, HANDOFF, 00-START-HERE. niryatiq/docs used for format only.
- **Decisions:** D-01…D-09 stack **proposed** (Next.js + TS, SQLite/Drizzle, pure-TS engine, demo auth, append-only audit, Anthropic behind LLM_MODE, Vitest + Playwright, Tailwind/shadcn, in-app notifications). D-10 build to §10.3 defaults; D-11 engine before UI.
- **Assumptions:** Q-01…Q-12 (§10.3 rules) + Q-14…Q-25, each with a default.
- **Real vs mocked:** nothing built. Drift: DESIGN-SYSTEM.md is NiryatIQ's (Q-24).
- **Next:** owner approves stack (Q-13), skims Q-01…Q-12, then P1.
- **Doc-sync:** no code, so architecture/data/integrations stay "intended". Not created: `01-BUSINESS/*` (not requested; `tools/check-docs.mjs` expects 3 files there). `.env.example` not checked, because reading it was blocked by permissions. Prompting notes are in PROMPTING-PATTERNS.md.
