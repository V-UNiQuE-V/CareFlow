---
doc: data-model
status: built (P1)
last_updated: 2026-12-01
---
# Data model

> **Built in P1** `[OBSERVED 1 Dec]`: `src/db/schema.ts`, migrations `src/db/migrations/0000_init.sql` + `0001_audit_append_only.sql`. SQLite through libsql + Drizzle (D-02, D-12). All data is synthetic. The P0 intended model is in `99-ARCHIVE/DATA-MODEL-intended-2026-12-01.md`; deviations from it are D-13…D-15.

```mermaid
erDiagram
    PATIENT ||--o{ ADMISSION : has
    PATIENT ||--o| USER : "patient login (role=patient)"
    USER ||--o{ ADMISSION : "attending doctor"
    ADMISSION ||--o{ DISCHARGE_CASE : "one open at a time (P2 rule)"
    DISCHARGE_CASE ||--|{ ACTIVITY : requires
    USER ||--o{ ACTIVITY : "assigned to"
    DISCHARGE_CASE ||--o{ CLEARANCE : "nursing, financial"
    DISCHARGE_CASE ||--o{ DOCUMENT : has
    DOCUMENT ||--|{ DOCUMENT_VERSION : versions
    DISCHARGE_CASE ||--o{ CHARGE : itemizes
    DISCHARGE_CASE ||--o{ ADJUSTMENT : adjusts
    DISCHARGE_CASE ||--o{ PAYMENT : receives
    DISCHARGE_CASE ||--o| INSURANCE_STATUS : "separate from payment"
    USER ||--o{ AUDIT_LOG : "actor"
    DISCHARGE_CASE ||--o{ AUDIT_LOG : history
```

## Tables (exist)
| Table | Key fields | Rules |
|---|---|---|
| `users` | id, name, role (`doctor`,`nurse`,`billing`,`admin`,`patient`), department, patient_id, active, is_system | One role per user (D-13). `active=false` → no sign-in, no action (AC-01.2). `is_system` = seed actor, never signs in |
| `patients` | id, mrn (unique, synthetic), full_name, date_of_birth?, sex?, phone? | DOB/sex nullable so incomplete records can exist and be flagged (AC-02.3). Never auto-merged |
| `admissions` | id, patient_id, admission_no (unique), admitted_at, ward, bed, attending_doctor_id, status (`active`,`discharged`,`cancelled`) | Patient ≠ admission (AC-02.1) |
| `discharge_cases` | id (`CF-…`), admission_id, status (§10.1), status_reason, requested_by_id, requested_at, expected_discharge_at, discharged_by_id, discharged_at, patient_access_token (unique) | Starts `requested` (AC-03.4). Access token lives on the case (D-14). Readiness is not stored |
| `activities` | id, case_id, kind (8-item template, Q-03), title, owner_department, assignee_id?, status (§10.2), status_reason, mandatory, sort_order, due_at, completed_by_id/at | Unique (case, kind). Reason-required rule enforced in P2 engine |
| `clearances` | id, case_id, kind (`nursing`,`financial`), status (`pending`,`granted`,`revoked`,`not_applicable`), reason, decided_by_id/at | Unique (case, kind) |
| `documents` | id, case_id, kind (`discharge_summary`,`patient_instructions`), approved_version_id | Only the approved version is official (AC-05.4) |
| `document_versions` | id, document_id, version, body, source (`manual`,`ai`), status (`draft`,`approved`,`rejected`,`superseded`), missing_fields (JSON string[], `[]` unless `source=ai`; migration 0002), author_id, reviewed_by_id/at, review_note | Content immutable (DB trigger); a revision is a new row (AC-05.3) |
| `charges` | id, case_id, description, amount_minor, recorded_by_id | Money as integer paise. No `bill` table (D-15) |
| `payments` | id, case_id, amount_minor, method, reference, verification_status (`unverified`,`verified`,`rejected`), recorded_by_id, verified_by_id/at | Only `verified` counts (AC-07.2, Sc-H) |
| `adjustments` | id, case_id, amount_minor, reason, recorded_by_id | Q-21 |
| `insurance_status` | case_id (PK), status (`none`,`pending`,`approved`,`denied`), payer, note | Never counts as payment (AC-07.3) |
| `audit_log` | seq, at, actor_id, actor_role, action, entity_type, entity_id, case_id?, details (JSON: from/to/reason) | **Append-only**: UPDATE/DELETE blocked by triggers. Written only via `audited()` in the same transaction as the change (D-05) |

## Not built yet (planned)
| Entity | Phase |
|---|---|
| `checklist_item` (nursing checklist, Q-16) | P4. **Until then (D-28):** item state = latest `checklist_item` audit event per item (`src/server/nursing.ts`) |
| `notification` (unique recipient + event key) | P5 |

## Derived values (computed by the engine, never stored)
- `outstanding = Σcharges − Σadjustments − Σverified payments` (P2/P4)
- `readiness = checkoutEligibility(case)` → `{ready, reasons[]}` (built P2, `src/lib/workflow/eligibility.ts`)
- `outstanding` built in `src/lib/workflow/money.ts` (`balance()`)
- `overdue = activity.status ∉ {completed, not_applicable} ∧ now > due_at`
- patient flags `possible_duplicate` / `incomplete`: `src/db/queries/patients.ts`

## Retention
Prototype: keep everything; no delete paths (Q-10). The real retention policy is the hospital's decision.

> **1 Dec (P3a, D-28):** notifications are derived from committed `audit_log` rows (`src/lib/notify/rules.ts`, `src/server/notifications.ts`). "Read" is a `notification.read` audit event. There is no `notification` table yet. Proposed tables if wanted: `checklist_item(id, case_id, key, status, reason, updated_by_id, updated_at, unique(case_id,key))` and `notification(id, recipient_id, case_id, key, kind, text, created_at, read_at, unique(recipient_id,key))`.
