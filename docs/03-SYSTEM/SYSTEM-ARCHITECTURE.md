---
doc: system-architecture (prototype)
status: partly built (P1)
last_updated: 2026-12-01
---
# CareFlow system architecture

> **Exists today (1 Dec, P1)** `[OBSERVED]`: Next.js 16 shell, `src/db` (schema, migrations, `audited()`), `src/lib/auth` (permissions, users, session), `data/seed`. **Not yet:** `src/lib/workflow`, `lib/llm`, `lib/notify`, any page. Stack accepted (Q-13); see DECISIONS D-01…D-16.

## 1. Shape
```mermaid
flowchart TB
    subgraph Browser
        S["Staff UI<br/>(doctor · nurse · billing · admin)"]
        PV["Patient view<br/>(read-only link)"]
    end
    subgraph App["Next.js app (one deploy)"]
        SA["Server actions / API routes<br/>every call: auth → permission → engine"]
        AUTH["src/lib/auth<br/>roles + can()"]
        WF["src/lib/workflow<br/>DETERMINISTIC ENGINE<br/>state machines · checkoutEligibility (built)"]
        AUD["src/db/audit.ts audited()<br/>append-only log (built)"]
        LLM["src/lib/llm<br/>draft-only assist<br/>LLM_MODE fixture|record|live|off"]
        NOT["src/lib/notify<br/>in-app, deduped"]
    end
    DB[("SQLite via Drizzle<br/>synthetic data")]
    EXT["Anthropic API<br/>(live/record only)"]

    S --> SA
    PV --> SA
    SA --> AUTH
    SA --> WF
    WF --> AUD
    WF --> DB
    AUD --> DB
    SA --> LLM
    LLM -. "drafts only, never status" .-> DB
    LLM -.-> EXT
    WF --> NOT --> DB
```

**Trust boundary:** `src/lib/llm` may read case facts the caller is allowed to see and write only `document`/`message` rows with `source='ai', status='draft'`. It has no import path to engine mutations (B-02, B-03, Q-11). Planned enforcement: an ESLint import restriction and a unit test (part of D-06, proposed).

## 2. Requirement → module → test (PR table)
| Req | Module(s) | Test (planned) | Exists |
|---|---|---|---|
| FR-01 | `lib/auth` | `src/lib/auth/__tests__/fr-01-permissions.test.ts`, `fr-01-users.test.ts`; `e2e/sc-d` planned | Partial: matrix, deactivation, audited role change. No UI |
| FR-02 | `db/schema`, `db/queries/patients.ts`, staff lookup page | `src/db/__tests__/fr-02-patient-admission.test.ts` | Partial: data + flags. Lookup page in P3 |
| FR-03 | `lib/workflow/case-machine.ts`, `activity-machine.ts` (`instantiateActivities`) | `src/lib/workflow/__tests__/sc-a.test.ts`, `machines.test.ts`; e2e planned | Partial: engine. No UI/server action |
| FR-04 | `lib/workflow/activity-machine.ts` | `sc-g.test.ts`, `sc-d.test.ts`, `machines.test.ts` | Partial: engine + N/A authority. No UI |
| FR-05 | `lib/documents`, `lib/llm/draft.ts` | `sc-f`, `sc-d` | No |
| FR-06 | nursing page, `lib/workflow/clearance.ts` | `sc-b.test.ts` | Partial: engine. Page in P4 |
| FR-07 | `lib/billing`, `lib/workflow/money.ts`, `clearance.ts` | `sc-c.test.ts`, `sc-h.test.ts` | Partial: balance + clearance rules. Recording/verify UI in P4 |
| FR-08 | `lib/workflow/eligibility.ts` + `policy.ts` | `machines.test.ts`, `sc-b/c/e/f.test.ts` | Partial: engine done. Display in P3 |
| FR-09 | `app/(patient)` | `patient-view.spec.ts` | No |
| FR-10 | `lib/notify` | `notify.test.ts` | No |
| FR-11 | checkout page, `confirmDischarge` | `sc-a`, `sc-b`, `sc-c` | Partial: engine (re-checks eligibility, no override). Page in P4 |
| FR-12 | `db/audit.ts` + engine events | `fr-12-audit.test.ts`, `sc-g.test.ts` (engine events committed via `audited()`) | Partial: no server actions yet (P3) |
| FR-13 | overview page | `overview.spec.ts` | No |

## 3. Auth and permissions
**Built:** `permissions.ts` (`decide/can/assertCan`, pure, Q-05 matrix; patients restricted to their own `patientId`; inactive and system users denied); `users.ts` (`changeRole`, `setActive`: admin-only, reason required, audited); `session.ts` (httpOnly cookie `cf_uid`, re-validated against the DB on every request; `signInAs`, `signInWithPatientLink`, `signOut`). **Planned:** role switcher in the header (P3), D-04. Every server action calls `can(user, action, resource)` before touching the engine; UI hiding is cosmetic only. Refusals return a typed error shown as plain text and are written to the audit log (WF-07 E8).

## 4. Data flow of a state change
**Engine (built, P2):** `src/lib/workflow` is pure: every operation takes a `CaseSnapshot` and returns `{ok, snapshot, events}` or `{ok:false, code, message, reasons?}`. After every change it runs `reconcileCaseStatus`, so `on_hold` / `ready_for_checkout` are set only by the engine, one table-checked step at a time, each with an audit event. Hospital rules (activity template, N/A authority, mandatory requirements) are data in `policy.ts`; `checkoutEligibility(case, policy?)` interprets them, plus two invariants no policy can remove: evaluable case status, and no blocked/rejected activity (D-23). Money amounts are validated, failing closed (D-24). Role authority stays in `can()`; the engine adds state rules and the Q-06 N/A authority. The engine imports DB modules for types only (enforced by `sc-e.test.ts`).
Built piece: `audited(db, actorId, fn)` opens a transaction, loads the actor (role from the DB), runs `fn`, inserts its audit event(s), and commits. No event, unknown actor or inactive actor → rollback.
UI → server action → `can()` → engine transition (pure) → DB transaction {entity update + audit row + notifications} → return real result. On any error the transaction rolls back and the UI shows failure (B-06).

## 5. AI modes
| `LLM_MODE` | Behaviour |
|---|---|
| `fixture` (default dev/test) | Reads recorded responses from `fixtures/llm/` |
| `record` | Live call, saves fixture (owner-approved step) |
| `live` | Live call; on error falls back to `off` behaviour |
| `off` | Assist buttons show "unavailable"; manual path only (Sc-E) |

## 6. Deployment and security
Not decided. Local only: SQLite file `data/careflow.db` (`DATABASE_URL`, default `file:data/careflow.db`); `pnpm db:reset` recreates and seeds it. No real patient data anywhere (B-08). Secrets only in `.env`.
