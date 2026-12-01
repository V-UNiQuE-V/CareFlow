---
doc: system-architecture (prototype)
status: partly built (P3)
last_updated: 2026-12-01
---
# CareFlow system architecture

> **Exists today (1 Dec, P3)** `[OBSERVED]`:
> - Next.js 16 app on the NiryatIQ UI stack (D-30).
> - `src/db` (schema, migrations, `audited()`), `src/lib/auth` (permissions, users, session), `data/seed`.
> - `src/lib/workflow` (engine), `src/lib/nursing`, `src/lib/notify` (pure rules).
> - `src/server` (server actions + core functions, D-26…D-29, D-32).
> - Staff pages `/` (dashboard) and `/case/[id]`.
>
> **Not yet:** `lib/llm`, the patient view, and the department / checkout pages.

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
| FR-01 | `lib/auth`, `server/run.ts`, `server/views.ts`, `app/(staff)/layout.tsx` | `fr-01-permissions.test.ts`, `fr-01-users.test.ts`, `src/server/__tests__/p3b-views.test.ts`, `e2e/discharge.spec.ts` (Sc-D) | Partial: matrix, deactivation, audited role change, refusals audited (D-27), deny-by-default sign-in screen (D-32). No user-admin UI |
| FR-02 | `db/schema`, `db/queries/patients.ts`, `server/requests.ts` (`searchPatients`), `app/(staff)/patients` | `src/db/__tests__/fr-02-patient-admission.test.ts`, `src/server/__tests__/p3-leftovers.test.ts`, `e2e/p3-flows.spec.ts` | Yes: lookup by name / MRN / admission no., duplicate + incomplete flags, open case shown (P3 3.1) |
| FR-03 | `lib/workflow` (`instantiateActivities`), `server/requests.ts` (`createDischargeRequest`), `server/checkout.ts` (`recordClinicalDecision`), `app/(staff)/patients/new-request.tsx`, documents page | `sc-a.test.ts`, `machines.test.ts`, `p3-leftovers.test.ts`, `fr-11-checkout.test.ts`, `e2e/p3-flows.spec.ts`, `e2e/discharge.spec.ts` | Yes: doctor starts a request from the lookup (Q-01 checks, D-37); clinical decision on Documents |
| FR-04 | `lib/workflow/activity-machine.ts`, `server/activities.ts` (`updateActivity`), `server/assignment.ts`, `components/case/activity-{controls,options}` | `sc-g.test.ts`, `sc-d.test.ts`, `machines.test.ts`, `fr-04-reassign.test.ts`, `p3-leftovers.test.ts`, `p3-activity-options.test.ts`, `e2e/p3-flows.spec.ts` | Yes: start / block / unblock / reject / rework / N/A with reasons, admin assign + reassign with reason, on the case overview (P3 3.3, D-38) |
| FR-05 | `server/documents.ts`; `app/(staff)/case/[id]/documents/*`; `lib/llm/draft.ts` planned | `src/server/__tests__/fr-05-documents.test.ts`, `e2e/discharge.spec.ts` (Sc-A, Sc-D) | Partial: manual write, versions, approve/reject UI done (P4). AI in P5 |
| FR-06 | `lib/nursing/checklist.ts`, `server/nursing.ts`, `lib/workflow/clearance.ts`; `app/(staff)/case/[id]/nursing/*`, `components/case/clearance-block.tsx` | `sc-b.test.ts`, `fr-06-nursing.test.ts`, `e2e/discharge.spec.ts` (Sc-B) | Yes: checklist + clearance page (P4) |
| FR-07 | `server/billing.ts`, `lib/workflow/money.ts`, `clearance.ts`, `lib/billing/amount.ts`; `app/(staff)/case/[id]/billing/*` | `sc-c.test.ts`, `sc-h.test.ts`, `fr-07-billing.test.ts`, `src/lib/billing/__tests__/fr-07-amount.test.ts`, `e2e/discharge.spec.ts` (Sc-C, Sc-H) | Yes: charges, adjustments, payments (verify/reject), insurance, bill prepared, financial clearance (P4) |
| FR-08 | `lib/workflow/eligibility.ts` + `policy.ts`; `server/views.ts`; `app/(staff)/case/[id]`, `components/case/sign-off*` | `machines.test.ts`, `sc-b/c/e/f.test.ts`, `p3b-views.test.ts`, `p3b-ui-model.test.ts`, `p3b-render.test.ts` | Yes: case view with sign-off sheet on real data |
| FR-09 | `app/(patient)` | `patient-view.spec.ts` | No |
| FR-10 | `lib/notify/rules.ts`, `server/notifications.ts` | `src/lib/notify/__tests__/fr-10-rules.test.ts` | Partial: derived from audit log (D-28). Bell UI pending |
| FR-11 | `server/checkout.ts` (`confirmCheckout`, `reopenDischargedCase`) on engine `confirmDischarge`/`reopenCase`; `app/(staff)/case/[id]/checkout/*` | `sc-a/b/c` engine, `src/server/__tests__/fr-11-checkout.test.ts`, `e2e/discharge.spec.ts` | Yes: blocked-reasons list, two-step confirm (admin), lock, reopen with reason (P4) |
| FR-12 | `db/audit.ts` + engine events + `server/run.ts`; `server/history.ts`; `app/(staff)/case/[id]/history` | `fr-12-audit.test.ts`, `sc-g.test.ts`, `sc-a-server.test.ts`, `p3-leftovers.test.ts`, `e2e/p3-flows.spec.ts` | Yes: every mutation audited; History tab in plain words, filter by area, staff only (P3 3.4) |
| FR-13 | `server/view-model.ts` (`buildDashboard`), `server/views.ts`, `app/(staff)/page.tsx` | `p3b-views.test.ts`, `p3b-ui-model.test.ts` | Yes: role dashboard on real data |

## 3. Auth and permissions
**Built:** `permissions.ts` (`decide/can/assertCan`, pure, Q-05 matrix; patients restricted to their own `patientId`; inactive and system users denied); `users.ts` (`changeRole`, `setActive`: admin-only, reason required, audited); `session.ts` (httpOnly cookie `cf_uid`, re-validated against the DB on every request; `signInAs`, `signInWithPatientLink`, `signOut`). **Built (P3):** the staff layout calls `getCurrentUser()`. With no user, or a patient/system/inactive one, it shows only a "Who is signing in?" staff list (form → `signInAsAction`). Reads check identity before loading the case (D-32). Every server action calls `can(user, action, resource)` before touching the engine; UI hiding is cosmetic only. Refusals return a typed error shown as plain text and are written to the audit log (WF-07 E8).

## 4. Data flow of a state change
**Engine (built, P2):** `src/lib/workflow` is pure: every operation takes a `CaseSnapshot` and returns `{ok, snapshot, events}` or `{ok:false, code, message, reasons?}`. After every change it runs `reconcileCaseStatus`, so `on_hold` / `ready_for_checkout` are set only by the engine, one table-checked step at a time, each with an audit event. Hospital rules (activity template, N/A authority, mandatory requirements) are data in `policy.ts`; `checkoutEligibility(case, policy?)` interprets them, plus two invariants no policy can remove: evaluable case status, and no blocked/rejected activity (D-23). Money amounts are validated, failing closed (D-24). Role authority stays in `can()`; the engine adds state rules and the Q-06 N/A authority. The engine imports DB modules for types only (enforced by `sc-e.test.ts`).
Built piece: `audited(db, actorId, fn)` opens a transaction, loads the actor (role from the DB), runs `fn`, inserts its audit event(s), and commits. No event, unknown actor or inactive actor → rollback.
**Built (P3a, D-26):** UI → `src/server/actions.ts` (session user only, never a client id) → core function → `runCaseAction`: `can()` → `audited()` tx {`loadCase` → change → `drive()` mirror activities (D-29) → `reconcileCaseStatus` → `persistSnapshot` + audit rows} → returns `ActionResult` with fresh `eligibility`. Notifications are derived from committed audit rows (D-28). Reads use `runRead` (no tx, no audit). On any error the transaction rolls back and the UI shows the failure (B-06).

## 5. AI modes
| `LLM_MODE` | Behaviour |
|---|---|
| `fixture` (default dev/test) | Reads recorded responses from `fixtures/llm/` |
| `record` | Live call, saves fixture (owner-approved step) |
| `live` | Live call; on error falls back to `off` behaviour |
| `off` | Assist buttons show "unavailable"; manual path only (Sc-E) |

## 6. Deployment and security
Not decided. Local only: SQLite file `data/careflow.db` (`DATABASE_URL`, default `file:data/careflow.db`); `pnpm db:reset` recreates and seeds it. No real patient data anywhere (B-08). Secrets only in `.env`.
