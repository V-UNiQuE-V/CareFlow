---
doc: handoff
status: filled
last_updated: 2026-12-03
---
# Handoff

## Executive summary `[OBSERVED]`
CareFlow is an AI-assisted hospital discharge coordination **prototype** (synthetic data only, not clinically validated). One discharge case shows every task, its owner and what blocks it. A deterministic workflow engine (`src/lib/workflow`) alone decides "ready for checkout". AI only drafts text and never approves, clears, signs or discharges. Built P1–P6 in the lean-kit process; P6.5 is this handoff.

## What the owner wanted `[CONFIRMED]`
Source of truth: `docs/02-PRODUCT/PRD-SOURCE.md` (FR-01..13, Scenarios A–H). A student project for a hackathon-style pitch: working prototype, deck (`docs/AVISHKAR.pdf`), pitch and demo videos, README.

## What was built `[OBSERVED]`
Staff screens (dashboard, patients, case overview, documents, nursing, billing, checkout, history), role permissions (deny by default), append-only audit log, notification bell, read-only patient page `/p/<token>`, guarded AI layer (`src/lib/llm`: Anthropic, Groq, OpenRouter; modes off/fixture/record/live), 254 unit/server tests, Playwright scenarios A–H, axe accessibility, two videos (`docs/pitch`, `docs/demo`).

## Real vs mocked vs broken
- **Real:** engine, server actions, audit, permissions, UI on real DB reads, patient view.
- **Mocked / assumed:** sign-in is a demo role switcher (`cf_uid` cookie), **not authentication**. No hospital, billing, insurance or messaging integration. Hospital rules (activity list, permission matrix, checklist, payment rules) are `[ASSUMED]` defaults (Q-01..Q-44).
- **AI:** 4 of 5 fixtures are recorded model output (Groq `gpt-oss-20b`, OpenRouter Nemotron); `coordination_summary` is hand-written because no model passed the blocker-count guard. Claim guard is a phrase list (Q-40).
- **Not verified:** a clean full Playwright run on the production build (dev server ran out of memory in long runs; e2e now uses `next build` + `next start`).
- **Known UI notes:** phone tab strip clips "Checkout"/"History"; seed due times are fixed placeholders (Q-18).

## How to run
```bash
npx pnpm@9.15.9 install     # or pnpm install
npx pnpm@9.15.9 db:reset    # creates and seeds data/careflow.db, prints patient token
npx pnpm@9.15.9 dev         # http://localhost:3000
```
Optional AI: create `.env` from `.env.example`; set `LLM_MODE=fixture` for recorded answers (no key). Tests: `pnpm typecheck`, `pnpm test` (254), `pnpm e2e`, `pnpm e2e:ai-off`.

## Architecture in one page
Screens → server actions (role check first) → workflow engine + audit (one transaction) → SQLite (Drizzle). AI layer sits beside, no DB access, output is a draft, guards reject claims. Detail: `docs/03-SYSTEM/ARCHITECTURE-AND-FLOW.md` and `SYSTEM-ARCHITECTURE.md`.

## Data and accounts
All data is synthetic, defined in code: `data/seed/seed-data.ts`, written by `data/seed/seed.ts`. AI fixtures in `fixtures/llm/` (`_provenance.json` says how each was made). Keys live only in `.env` (never committed). Accounts: demo sign-in only.

## Demo script
`CF-DEMO-001` through the 12 steps in the README ("Try it in 10 minutes"); same flow in `docs/demo/careflow-live-demo.mp4`.

## Scenario evidence
A, B, C, D, H: `e2e/discharge.spec.ts` · E: `e2e/sc-e-ai-off.spec.ts` · F: `e2e/00-sc-f-ai-review.spec.ts` · G: `e2e/p3-flows.spec.ts`. Unit: 254 passing (36 files), re-verified 2026-12-03.

## Known bugs and risks
- Deployed hosting with a SQLite file needs a persistent disk; serverless hosts have a read-only or ephemeral filesystem (see D-46 if deployed).
- `next dev`/`next build` rewrite `tsconfig.json` and `AGENTS.md`; revert or commit deliberately.
- No concurrency control beyond simple checks; one demo case.
- Voice in videos is Windows text-to-speech.

## Open questions and assumptions
All in `docs/04-DELIVERY/OPEN-QUESTIONS.md`. First to answer: **Q-34** (may the person who recorded a payment also verify it?), then Q-41..Q-43.

## What the owner wants next
Deploy a demo, fix deck typos (owner's file), human voice-over, clinician review of rules.

## How the owner works
Plain-language answers, small steps; `context-interview` before new features; notebook updated after each change; owner approves anything that sends data to an outside service.

## First two weeks for the next person
1. Answer Q-34 and Q-41..43 with the owner; update rules and tests.
2. Run `pnpm e2e` on a machine with enough memory and confirm a clean pass.
3. Replace demo sign-in with real authentication; move off SQLite file if deploying publicly.
4. Get a hospital or clinician to confirm the assumed rules.

## Handoff checklist
- [x] CURRENT-STATE honest (updated 2026-12-03)
- [x] README, architecture doc, videos present
- [ ] `.env.example` present (owner must create it; assistant was blocked from that path)
- [ ] Clean full e2e on production build
- [ ] Owner answered blocking questions
