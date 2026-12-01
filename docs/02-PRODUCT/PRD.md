---
doc: prd
status: filled
last_updated: 2026-12-01
source: docs/02-PRODUCT/PRD-SOURCE.md (v1.1, technology-neutral)
---
# CareFlow PRD (build view)

> Distilled from `PRD-SOURCE.md` v1.1 `[CONFIRMED]`. The source stays the authority; this file adds IDs, acceptance criteria and the test hook for each requirement. Anything not in the source is labelled `[ASSUMED]` and listed in `04-DELIVERY/OPEN-QUESTIONS.md`.

## 0. What CareFlow is
AI-assisted hospital **discharge coordination** (PRD §1, §20). Shared view of each discharge case: what's done, what's pending, who owns it, what blocks checkout. **Not** a hospital management system; it **never** makes clinical or financial decisions (§6.3, §13). Prototype, synthetic data only (§11, §13.5).

**Users** (§5): Hospital administrator · Doctor · Nursing staff · Billing personnel · Patient / authorized attendant. Other roles (records, pharmacy, insurance, discharge coordinator) are an open decision → Q-15.

**Three states that must never blur** (§7 principles): *discharge requested* ≠ *ready for checkout* ≠ *discharged*.

## 1. Hard boundaries (apply to every requirement)
| ID | Rule | Source |
|---|---|---|
| B-01 | AI never decides medical fitness, diagnoses, prescribes, or invents diagnoses/results/doses/dates/charges | §6.3, §9.1, §13.1 |
| B-02 | AI never approves, signs, clears, confirms payment, or confirms discharge | §9.1–9.5, §13 |
| B-03 | AI output is never proof that an activity happened and never the sole basis for checkout | §7, §9.6, §10.3 #11 |
| B-04 | AI content is visibly marked as generated / assisted and stays `draft` until a human with the right role approves | §9.6, FR-05 |
| B-05 | Essential coordination works with AI switched off | §9.6, §12 Reliability, Scenario E |
| B-06 | A failed operation is never shown as success | §12 Reliability, §15 |
| B-07 | Status is never conveyed by colour alone | §12 Usability |
| B-08 | Synthetic data only; no sensitive data to an external AI service without hospital approval | §9.6, §11, §13.5 |

## 2. Functional requirements
Acceptance criteria tagged **Sc-X** come from PRD §16 Scenarios A–H `[CONFIRMED]`. Criteria tagged **AC** are derived directly from the FR's own bullets (the source gives no scenario for them) and are testable restatements, not new rules.

### FR-01 User identity and permissions
Users are identifiable; actions limited to approved role; sensitive data only to authorized users; access withdrawable; permission events traceable.
- **Sc-D:** A user without the required authority cannot approve a clinical item (discharge doc, clinical decision) or a financial item (payment verification, financial clearance). The attempt is refused, nothing changes, and the refusal is shown plainly.
- AC-01.1 Every action records an identifiable actor.
- AC-01.2 A deactivated user can no longer sign in or act.
- AC-01.3 Role grant/revoke events appear in the audit history.
- Role → action matrix: `[ASSUMED]` default in Q-05.

### FR-02 Patient and admission information
- AC-02.1 Patient and admission are separate records; one patient can have many admissions.
- AC-02.2 A discharge case links to exactly one admission (and through it, one patient).
- AC-02.3 Possible duplicate patients (same name + DOB) and incomplete records are flagged, not merged silently.
- AC-02.4 Edits to important patient/admission fields are traceable (FR-12).

### FR-03 Discharge request
- **Sc-A (part):** Given a valid admission, an authorized doctor initiates a request.
- AC-03.1 Each request has a unique case ID (format `CF-…`), linked to patient + admission.
- AC-03.2 Initiator and timestamp are recorded.
- AC-03.3 The clinical discharge decision is recorded by an authorized doctor (Q-02).
- AC-03.4 Creating a request **does not** set the case to Discharged; case starts at `Requested`.
- AC-03.5 A request against an invalid admission is refused (Q-01).

### FR-04 Departmental activities and tasks
- **Sc-G:** When a task is reassigned, completed, or changed, the product preserves who did it and when.
- AC-04.1 Every required activity for the case is listed with its responsible person or department (Q-03, Q-04).
- AC-04.2 Activity statuses: Not started · Assigned · In progress · Blocked · Completed · Rejected · Not applicable (§10.2).
- AC-04.3 Blocked, Rejected and Not applicable require a reason; save without one is refused (Q-06).
- AC-04.4 Users can only update activities inside their responsibility (FR-01).

### FR-05 Doctor documentation
- **Sc-F:** An AI-assisted discharge document remains a `draft` until an authorized doctor reviews and approves it.
- AC-05.1 Doctors can write a document manually, or request an AI draft built only from information they can access.
- AC-05.2 AI-drafted text is visibly marked and distinguishable from verified source data.
- AC-05.3 Doctors can edit, reject, or approve; every revision and approval is versioned and traceable.
- AC-05.4 Only an approved document is shown as official (to staff and patient).
- AC-05.5 Missing facts appear as explicit "missing: …" gaps, never invented values (B-01).

### FR-06 Nursing activities and clearance
- **Sc-B:** If nursing clearance is mandatory but missing, final checkout is prevented and the missing clearance is named.
- AC-06.1 Nurses see the case's checklist; items come from a hospital-approved template (Q-16).
- AC-06.2 Each item can be Completed, Not applicable (with reason), or flagged Cannot complete (with reason).
- AC-06.3 Nursing clearance can only be submitted by an authorized nurse; submitter + time recorded.
- AC-06.4 Corrections keep the earlier value in history.

### FR-07 Billing and payment status
- **Sc-C:** If financial clearance is mandatory but missing, the case is not presented as ready for checkout.
- **Sc-H:** If payment cannot be verified, the product does not show it as received and does not grant clearance on that basis.
- **Sc-D (part):** Non-billing users cannot verify payment or grant financial clearance.
- AC-07.1 Itemized charges visible; outstanding vs paid shown separately.
- AC-07.2 Payments carry a verification status; only `verified` payments count toward paid totals.
- AC-07.3 Insurance processing status is a separate field from settlement/payment.
- AC-07.4 Financial clearance recorded by an authorized billing user; adjustments and corrections traceable (Q-07).

### FR-08 Discharge coordination
- **Sc-B, Sc-C:** Readiness evaluation names each missing mandatory requirement.
- **Sc-E:** With AI unavailable, staff can still complete every essential manual activity and the workflow.
- AC-08.1 One combined case view shows all activities, owners, statuses.
- AC-08.2 Incomplete, blocked and overdue activities are highlighted (text + icon, not colour alone).
- AC-08.3 "Why not ready" lists each unmet requirement and its owner.
- AC-08.4 Readiness is computed only by the deterministic workflow engine (`src/lib/workflow`), never by AI (B-03).

### FR-09 Patient-facing information
- AC-09.1 Patient/attendant sees only permitted progress, approved documents and approved instructions.
- AC-09.2 Explanations use plain language.
- AC-09.3 Patient view is read-only: no path to change records or clearances.
- AC-09.4 Patient sees only their own case (no cross-patient leakage; §9.4).
- AC-09.5 Identity/authorization method is a prerequisite (Q-14); prototype uses a synthetic access link `[ASSUMED]`.

### FR-10 Notifications
- AC-10.1 Assignee is notified when an activity is assigned or needs attention.
- AC-10.2 Important case changes notify the relevant roles.
- AC-10.3 Notification text names the action and case ID without unnecessary clinical detail.
- AC-10.4 Duplicate notifications for the same event are suppressed.
- Channel: in-app only in prototype `[ASSUMED]` (Q-17).

### FR-11 Final checkout
- **Sc-A:** When all required activities and clearances are complete and an authorized person confirms checkout, the case shows `Discharged`.
- **Sc-B, Sc-C:** Checkout is blocked while a mandatory requirement is missing, with the reason visible.
- AC-11.1 Only an authorized role can confirm final discharge (Q-09); confirmer + time recorded.
- AC-11.2 A discharged case is locked; any correction/reopen needs authorization + reason and is logged (Q-12).

### FR-12 Activity history
- **Sc-G** (as FR-04).
- AC-12.1 Events logged: request created, task assigned/reassigned, task status change, document created/revised/approved, nursing clearance, bill change, payment recorded/verified, financial clearance, final checkout, admin changes.
- AC-12.2 Each entry: actor, action, affected item, timestamp. Append-only.
- AC-12.3 Users can read history relevant to their role.

### FR-13 Operational overview
- AC-13.1 Authorized users see counts and lists of: active cases, cases awaiting action, overdue activities, ready for checkout, completed.
- AC-13.2 Where due times exist, show where delays occur (by activity type / department).
- Due-time targets: `[ASSUMED]` defaults (Q-18).

## 3. Scenario → requirement trace
| Scenario | Short name | FRs | Test file (planned) |
|---|---|---|---|
| A | Successful discharge | FR-03, FR-04, FR-11 | `e2e/sc-a-successful-discharge.spec.ts` |
| B | Nursing clearance missing | FR-06, FR-08, FR-11 | `src/lib/workflow/*.test.ts` + e2e |
| C | Financial clearance missing | FR-07, FR-08, FR-11 | engine test + e2e |
| D | Unauthorized approval | FR-01, FR-05, FR-07 | permission tests + e2e |
| E | AI unavailable | FR-08, B-05 | e2e with `LLM_MODE=off` |
| F | AI-assisted doc review | FR-05 | unit + e2e |
| G | Activity history | FR-04, FR-12 | unit + e2e |
| H | Unverified payment | FR-07 | engine test + e2e |

## 4. Statuses (suggested in §10, validate with users → Q-19)
- **Case:** Draft → Requested → In progress ⇄ On hold → Ready for checkout → Discharged; Cancelled (with reason) from any pre-discharge state.
- **Activity:** Not started · Assigned · In progress · Blocked · Completed · Rejected · Not applicable.

## 5. Out of scope for first release (§6.2, §6.3, §19)
Patient mobile app · extra channels (SMS/WhatsApp/email) · online payment · HIS/EMR integration · pharmacy/inventory · insurance claims · multilingual · multi-site · extra roles.

## 6. Success measures (§4.3)
Discharge duration · task completion duration · pending / delayed activities · clearance completion · blocked checkout attempts · document prep duration · patient update status. No improvement claims without a baseline.

When a requirement changes, update this file, `03-SYSTEM/SYSTEM-ARCHITECTURE.md §2`, and `06-HANDOFF/CHANGELOG.md`.
