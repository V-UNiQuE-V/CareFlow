---
doc: decisions
last_updated: 2026-12-01
---
# Decisions

> **1 Dec 2026:** the owner approved the stack by asking for P1 to be scaffolded "per DECISIONS.md" (Q-13). Rows D-01…D-09 are now `ACCEPTED`. D-06 and D-09 are accepted but not built yet (P5).

## Proposed stack
| ID | Date | Decision | Why | Alternatives | Status |
|---|---|---|---|---|---|
| D-01 | 1 Dec | **Next.js (App Router) + TypeScript**, one app for UI and server actions/API routes, pnpm | One deploy; same kit/tools as the team's previous build (`tools/shoot*.mjs`, Playwright); typed end to end | Vite SPA + Express; FastAPI + React | ACCEPTED 1 Dec |
| D-02 | 1 Dec | **SQLite via Drizzle ORM** (file DB, migrations in git), synthetic seed script | Audit history, roles and relations need a real DB (unlike JSON); zero infra; can move to Postgres by changing the driver | Postgres (Neon/Supabase); JSON files | ACCEPTED 1 Dec |
| D-03 | 1 Dec | **Deterministic workflow engine as pure TS** in `src/lib/workflow` (state machines + `checkoutEligibility(case)`, see D-18), no I/O, 100% unit-tested | CLAUDE.md: checkout readiness decided only there; PRD §9.5/§10.3 #11 | Rules in DB; LLM reasoning (rejected: B-03) | ACCEPTED 1 Dec |
| D-04 | 1 Dec | **Auth = seeded demo users + role switcher** with server-side permission checks on every action (`src/lib/auth/permissions.ts`); patient view via unguessable link | Prototype, synthetic data; still proves Scenario D server-side | Auth.js / Clerk with real accounts | ACCEPTED 1 Dec |
| D-05 | 1 Dec | **Append-only audit table** written in the same DB transaction as every state change | FR-12, Scenario G; a change without its log entry cannot exist | Separate event store; app logs | ACCEPTED 1 Dec |
| D-06 | 1 Dec | **AI = Anthropic SDK** (`claude-haiku-5-5` for summaries/patient explanations, `claude-sonnet-5-5` for discharge-summary drafts) behind `src/lib/llm` with `LLM_MODE=fixture|record|live|off`; output is draft-only, no write access to workflow tables | B-01…B-05; tests never call live; `off` proves Scenario E | Groq / OpenAI; no AI | ACCEPTED 1 Dec |
| D-07 | 1 Dec | **Tests: Vitest** (engine, permissions) + **Playwright + axe** (Scenarios A–H as e2e, one spec per scenario) | Every feature cites FR/Scenario id (AGENTS.md "Never") | Jest; Cypress | ACCEPTED 1 Dec |
| D-08 | 1 Dec | **UI: Tailwind v4 + shadcn primitives restyled to our tokens** | CLAUDE.md: shadcn MCP present, never stock look | Plain CSS; MUI | ACCEPTED 1 Dec |
| D-09 | 1 Dec | **Notifications in-app only** (table + bell), deduped per (recipient, event) | FR-10; channels out of scope (Q-17) | Email / SMS | ACCEPTED 1 Dec |

## Implementation decisions (P1, 1 Dec)
| ID | Date | Decision | Why | Alternatives | Status |
|---|---|---|---|---|---|
| D-12 | 1 Dec | SQLite driver = **@libsql/client** (`drizzle-orm/libsql`) | Node 26 on Windows: libsql ships N-API prebuilt binaries, so no native build. better-sqlite3 would need a compile for a new Node ABI | better-sqlite3; node:sqlite | ACCEPTED |
| D-13 | 1 Dec | **One role per user** (`users.role`), changed only via audited `changeRole()`; no `role_grant` table | 5 fixed roles; the audit log already gives grant/revoke history (AC-01.3) | role_grant table (P0 draft) | ACCEPTED |
| D-14 | 1 Dec | Patient access token stored on `discharge_cases` (unique), not a `patient_access` table; patient view signs in as a `role=patient` user linked to the patient | Simplest unguessable link (Q-14 default) | separate table with expiry | ACCEPTED |
| D-15 | 1 Dec | Charges/payments/adjustments hang off the case; no `bill` table. Money as integer paise | One bill per case in the prototype; integers avoid float errors | bill table | ACCEPTED |
| D-16 | 1 Dec | Audit helper `audited()` lives in `src/db/audit.ts` (P1-owned path), not `src/lib/audit`; append-only enforced by DB triggers | Owner asked for the audit log in P1; `src/lib/audit` is P2's path | app-level guard only | ACCEPTED |

## Implementation decisions (P2, 1 Dec)
| ID | Date | Decision | Why | Alternatives | Status |
|---|---|---|---|---|---|
| D-17 | 1 Dec | Engine = pure functions over a `CaseSnapshot`, returning the new snapshot + `AuditEvent[]`. Callers persist both inside `audited()`. No `src/lib/audit` module | Owner asked for a pure TS module; P1 already built `audited()` (D-16); pure functions are trivially testable | Engine writes to the DB itself | ACCEPTED |
| D-18 | 1 Dec | Readiness function is `checkoutEligibility(case)` → `{ready, reasons[]}`; each reason has `requirementId, message, owner` (+ `activityId`) | Owner named it in the P2 prompt; supersedes planned `evaluateReadiness`/`unmet[]` | — | ACCEPTED |
| D-19 | 1 Dec | Mandatory requirements, activity template and N/A authority are **data** (`policy.ts`, `WorkflowPolicy`); the engine interprets 6 check types | Owner: "mandatory requirements are data, not hardcoded"; hospital will change Q-03/Q-06/Q-08 | Hardcoded if-chain | ACCEPTED |
| D-20 | 1 Dec | `in_progress ↔ on_hold ↔ ready_for_checkout` are engine-only; users can't request them. `confirmDischarge` re-runs eligibility, so a stale "ready" can never discharge | Hard rule 2 (readiness decided only by the engine) | Status set by caller | ACCEPTED |
| D-21 | 1 Dec | Records are truth over their mirror activities: documents (approved version), clearances (status) and the clinical decision activity have their own requirement; the "mandatory activities closed" check skips those kinds. Keeping the activity row in sync is P4's job `[ASSUMED]` | Avoids double-reporting and two sources of truth | Judge activity rows only | ACCEPTED (working) |
| D-22 | 1 Dec | Reassignment is allowed in any open activity status (not only Assigned), status unchanged, logged | WF-07 E6: staff unavailable while an item is in progress/blocked | Only from Assigned (WF-03 literal) | ACCEPTED (working) |
| D-23 | 1 Dec | "No blocked or **rejected** activity" is an engine invariant inside `checkoutEligibility`, not a policy row; the case machine uses the same `HOLD_STATUSES` set | Opus review found a rejected mirror activity left the case `ready_for_checkout` and dischargeable (default policy checked only blocked). Ready and On hold must never both be true; Q-12 says no rule bypass | Keep as policy data (a policy edit could re-open the hole) | ACCEPTED |
| D-24 | 1 Dec | Money amounts must be non-negative safe integers (paise); otherwise financial clearance and `balance_settled` fail closed with a "invalid billing amounts" reason | Opus review: negative/fractional/NaN amounts silently changed or passed the balance check (`NaN > 0` is false) | Trust the recording layer | ACCEPTED |
| D-25 | 1 Dec | Owner: "whatever needs to be done is already mentioned in PRD-SOURCE.md" → resolve engine questions from the PRD before asking. Applied: Ready→Cancelled allowed (§10.1); N/A from Not started (§10.3 #6); valid activity N/A satisfies its requirement (§10.4, new `orActivityNotApplicable`); financial clearance must stay consistent with the balance (§12, new `requireSettledBalance`) | PRD text answers them; supersedes the P2 defaults in Q-27, Q-29, Q-30, Q-31 | Keep assumed defaults | ACCEPTED |

## Implementation decisions (P3a server + P3b UI, 1 Dec)
| ID | Date | Decision | Why | Alternatives | Status |
|---|---|---|---|---|---|
| D-26 | 1 Dec | **One server path.** `runCaseAction` (`src/server/run.ts`) does: actor → `can()` → one `audited()` transaction (load snapshot inside the tx → change → `reconcileCaseStatus` → persist + audit). Reads use `runRead` | The engine never judges stale data; readiness is recomputed after every change, including money and documents | Per-module transactions | ACCEPTED |
| D-27 | 1 Dec | **Refusals are audited.** A `forbidden` result writes `permission.denied` in its own transaction (WF-07 E8). Unknown or deactivated actors can't be audited, but are still refused | The refused transaction rolls back, so the record would otherwise be lost | Log to console only | ACCEPTED |
| D-28 | 1 Dec | **Checklist items and notifications are derived from `audit_log`** until real `checklist_item` / `notification` tables land. Read state is a `notification.read` event | `src/db` was outside P3a's paths. A rolled-back change can never notify, and correction history comes free | Add tables now | ACCEPTED (working) |
| D-29 | 1 Dec | **Mirror activities follow their records** via `drive()`, using only legal engine transitions: doc draft/approve, checklist, clearances, bill prepared. A record change never overrules an owner's rejected/N/A | Closes the D-21 gap | Manual sync by staff | ACCEPTED |
| D-30 | 1 Dec | **UI stack and look = NiryatIQ's app pages:** shadcn base-nova on `@base-ui/react`, Tailwind 4, lucide, next-themes, sonner; Allo + Instrument Serif + IBM Plex Mono; zinc tokens. Supersedes the first P3b direction (Atkinson, sage/ballpoint) | Owner: "I want UI like this… the exact frontend framework" (answers Q-24) | Own direction | ACCEPTED |
| D-31 | 1 Dec | **"Why not ready" is a sign-off sheet** grouped by policy requirement. Grouping is display only: a line is unmet ⇔ the engine gave a reason. Signers are shown only from real record stamps | Answers the primary job at a glance; keeps readiness in the engine (AC-08.3, AC-08.4) | Flat reason list | ACCEPTED |
| D-32 | 1 Dec | **Staff reads `getCaseView` / `getDashboard` live in `src/server/views.ts`**, added by the UI session (feat/api had none). They are staff only, deny by default, and check identity before the case exists (signed out, `CF-NOPE` → `forbidden`). Shared pure logic is in `view-model.ts`, shapes in `view-types.ts`. "Now" is the server clock | Verifier bug 1: demo identity failed open to admin. Probing case ids while signed out leaks existence | Keep the mock; check after load | ACCEPTED |

## Implementation decisions (P4, 1 Dec)
| ID | Date | Decision | Why | Alternatives | Status |
|---|---|---|---|---|---|
| D-33 | 1 Dec | **Department screens offer controls by role, and the server still decides.** `load.ts` hides actions the signed-in role can never take (via `decide()`) and every control on a locked case except reopen. Every mutation goes through `useCaseAction` (`components/case/action-ui.tsx`): success only on `ok: true`, then `router.refresh()`; on failure the server message and engine reasons are shown and the form keeps its input | Hick: don't offer what will be refused. B-06: never fake success | Show every button and let the server refuse | ACCEPTED |
| D-34 | 1 Dec | **Checkout lives in `src/server/checkout.ts`.** `confirmCheckout` (admin, `checkout.confirm`) unwraps `confirmDischarge`, then stamps `discharged_by/at` on the case and sets the admission to `discharged`. `reopenDischargedCase` (admin, `case.reopen`, reason required) clears that stamp and sets the admission back to `active` `[ASSUMED]` (Q-39). The audit log keeps the earlier discharge | `persistSnapshot` writes status only, so the stamp had nowhere to come from | Stamp in `persistSnapshot` | ACCEPTED |
| D-35 | 1 Dec | **`recordClinicalDecisionAction` added in P4** (doctor only, `clinical_decision.record`), shown on the Documents page. Sc-A cannot be completed through the UI without it; the generic activity-update action (3.3) is still not built | Smallest path to an end-to-end Sc-A | Wait for 3.3 | ACCEPTED |
| D-36 | 1 Dec | **e2e runs on its own DB** (`data/e2e.db`, reset + seeded by Playwright's `webServer`), port 3100, `channel: "chromium"` (headless shell not installed). The one seeded case is walked in story order: Sc-D → Sc-H → Sc-C/Sc-B → Sc-A, serially | The demo DB is never touched; one case is enough to cover all five scenarios in order | Reset endpoint per test | ACCEPTED |
| D-37 | 1 Dec | **New request = `server/requests.ts` `createDischargeRequest`** (doctor, `case.create`). It refuses unknown or non-active admissions and a second open case on the same admission (Q-01). Id `CF-<year>-<nnnn>`. Rows are written like the seed: case `requested`, 8 tasks due in 4 h (Q-18), clinical decision assigned to the attending doctor (Q-04), both clearances pending, insurance none. It does not reconcile, so the case stays `requested` until the first task moves (AC-03.4) | One shape for seeded and new cases | Engine `requestCase` from `draft` (no draft UI exists) | ACCEPTED |
| D-38 | 1 Dec | **Generic task update (`server/activities.ts`) never sets `completed`.** Tasks that mirror a record complete on their own page (D-29); the overview links there. A blocked nursing checklist is unblocked only by correcting its item. Admin N/A on nursing clearance also marks the clearance record N/A in the same transaction, so they never disagree | Keeps records and tasks in step; no hand-completion that the engine would ignore | Allow manual complete | ACCEPTED |

## Product decisions taken this session
| ID | Date | Decision | Why | Status |
|---|---|---|---|---|
| D-10 | 1 Dec | Build to the `[ASSUMED]` defaults in OPEN-QUESTIONS Q-01…Q-12 until a stakeholder answers | PRD §10.3 leaves them to the hospital; we need something testable | ACCEPTED (working default) |
| D-11 | 1 Dec | Build phases P1–P6 follow PRD §17 stages 2–5 but put the deterministic engine before any UI | Readiness logic is the core risk; UI depends on it | ACCEPTED (planning) |
