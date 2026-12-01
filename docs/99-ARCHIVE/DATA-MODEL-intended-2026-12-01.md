---
doc: data-model
status: intended
last_updated: 2026-12-01
---
# Data model (intended)

> No schema exists yet. Entities follow PRD §11 information categories `[CONFIRMED]`; fields and relations are our design `[ASSUMED]` for the proposed SQLite/Drizzle stack (D-02). All data is synthetic.

```mermaid
erDiagram
    USER ||--o{ ROLE_GRANT : has
    DEPARTMENT ||--o{ USER : employs
    PATIENT ||--o{ ADMISSION : has
    ADMISSION ||--o| DISCHARGE_CASE : "at most one open"
    USER ||--o{ ADMISSION : "attending doctor"
    DISCHARGE_CASE ||--|{ ACTIVITY : requires
    DEPARTMENT ||--o{ ACTIVITY : owns
    USER ||--o{ ACTIVITY : "assigned to"
    DISCHARGE_CASE ||--o{ CHECKLIST_ITEM : nursing
    DISCHARGE_CASE ||--o{ DOCUMENT : has
    DOCUMENT ||--|{ DOCUMENT_VERSION : versions
    DISCHARGE_CASE ||--o| BILL : has
    BILL ||--o{ CHARGE : itemizes
    BILL ||--o{ ADJUSTMENT : adjusts
    BILL ||--o{ PAYMENT : receives
    DISCHARGE_CASE ||--o{ CLEARANCE : records
    DISCHARGE_CASE ||--o{ NOTIFICATION : triggers
    DISCHARGE_CASE ||--o{ AUDIT_EVENT : history
    DISCHARGE_CASE ||--o| PATIENT_ACCESS : "patient link"
```

## Entities
| Entity | Key fields | Notes |
|---|---|---|
| `user` | id, name, department_id, active, created_at | `active=false` revokes access (AC-01.2) |
| `role_grant` | user_id, role (`admin`,`doctor`,`nurse`,`billing`), granted_by, granted_at, revoked_at | Grants/revokes audited |
| `department` | id, name, kind (`clinical`,`nursing`,`billing`,`admin`) | |
| `patient` | id, mrn (synthetic), name, dob, sex, phone, possible_duplicate_of | Duplicate flag, never auto-merge (AC-02.3) |
| `admission` | id, patient_id, admitted_at, ward, department_id, attending_doctor_id, status (`admitted`,`discharged`,`cancelled`) | Patient ≠ admission (FR-02) |
| `discharge_case` | id (`CF-…`), admission_id, status (§10.1), requested_by, requested_at, clinical_decision_by, clinical_decision_at, discharged_by, discharged_at, cancel_reason, locked | Unique open case per admission (Q-01) |
| `activity` | id, case_id, type (template key), department_id, assignee_id, status (§10.2), reason, due_at, mandatory, updated_by, updated_at | Reason required for Blocked/Rejected/N/A |
| `checklist_item` | id, case_id, template_key, label, status (`pending`,`done`,`na`,`cannot`), reason, done_by, done_at | Template = Q-16 |
| `document` | id, case_id, kind (`discharge_summary`,`patient_instructions`), status (`draft`,`approved`,`rejected`), current_version, approved_by, approved_at | Only `approved` is official (AC-05.4) |
| `document_version` | id, document_id, n, body, source (`human`,`ai`,`mixed`), missing_fields[], author_id, created_at | AI provenance kept per version |
| `bill` | id, case_id, status, insurance_status (separate, AC-07.3) | |
| `charge` | id, bill_id, description, qty, unit_amount, created_by | Synthetic amounts only |
| `adjustment` | id, bill_id, amount, reason, recorded_by | Q-21 |
| `payment` | id, bill_id, amount, method, reference, verification (`unverified`,`verified`,`rejected`), verified_by, verified_at | Only `verified` counts (Sc-H) |
| `clearance` | id, case_id, type (`nursing`,`financial`), status, submitted_by, submitted_at, reason | Human submitter only (B-02) |
| `notification` | id, recipient_id, case_id, event_key, text, read_at, created_at | Unique (recipient_id, event_key) for dedupe |
| `audit_event` | id, case_id?, actor_id, action, entity, entity_id, before, after, reason, at | Append-only; no update/delete (FR-12, Q-10) |
| `patient_access` | case_id, token, created_by, expires_at | Synthetic access link (Q-14) |

## Derived values (computed by engine, never stored as truth)
- `outstanding = Σcharges − Σadjustments − Σverified payments`
- `readiness = evaluateReadiness(case)` → `{ready, unmet[]}`
- `overdue = activity.status ∉ {Completed, N/A} ∧ now > due_at`

## Retention
Prototype: keep everything; no delete paths (Q-10). Real retention policy is a hospital decision (§11, §12 Privacy).
