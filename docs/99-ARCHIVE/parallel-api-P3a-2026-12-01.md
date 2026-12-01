---
doc: parallel-session-notes
session: api (worktree careflow-api, branch feat/api)
date: 2026-12-01
phase: P3a (server side of BUILD-PLAN 4.1–4.3, 3.3 reassignment, 5.4 notifications)
---
# P3a API session notes

> Written here instead of the notebook on purpose: this session was told not to edit `state.json`, `00-START-HERE.md` or `SESSION-LOG.md`, and to touch only `src/server` and `src/lib/**`. The **Proposed notebook updates** section below is for whoever merges.

## Asked
"Phase P3a only: doctor document draft/approve, nursing checklist + clearance, billing/payment/financial clearance, reassignment, notifications. Touch only src/server and src/lib/**. Do NOT edit state.json, 00-START-HERE.md or SESSION-LOG.md. Write your notes to docs/05-SESSIONS/parallel/api.md."

## ⚠ Setup caveat (read before merging)
- The repo has **no commits at all**: `main` is unborn and the whole project is untracked in the main checkout. This worktree started empty.
- I copied the untracked project into this worktree as a read-only baseline, without `node_modules`, `.git`, `data/careflow.db`, `*.tsbuildinfo` or `.claude/settings.local.json`. `node_modules` is a directory junction to the main checkout's. **Nothing was committed.**
- `git status` here will show everything as untracked. The only files this session authored are listed below. I diffed against a snapshot of the baseline `src/` and no baseline file changed.
- **Before `feat/api` and `feat/ui` can merge, the owner needs a baseline commit on `main`.** Until then, merge by copying `src/server/`, `src/lib/notify/`, `src/lib/nursing/` and this file into the main checkout.

## Files authored (all new)
| File | What |
|---|---|
| `src/server/result.ts` | `ActionResult<T>`, `ActionFailure`, input validators (`assertAmount`, `hasText`) |
| `src/server/run.ts` | `runCaseAction` (actor → permission → one audited tx: load snapshot → engine → persist → reconcile), `runRead`, `runAudited`, `unwrap`; refusals logged as `permission.denied` |
| `src/server/case-store.ts` | `loadCase` (DB → `CaseSnapshot`), `persistSnapshot` (activity/clearance/case diff, completedBy/At, decidedBy/At) |
| `src/server/activity-sync.ts` | `drive()`: moves a mirror activity along legal engine transitions (D-21 follow-up) |
| `src/server/documents.ts` | FR-05 save draft / approve / reject / list |
| `src/server/nursing.ts` | FR-06 checklist item update, nursing clearance submit/revoke, read |
| `src/server/billing.ts` | FR-07 charge, adjustment, payment, verify/reject, insurance, bill prepared, financial clearance grant/revoke, read |
| `src/server/assignment.ts` | FR-04 assign/reassign (admin) |
| `src/server/notifications.ts` | FR-10 feed + mark read |
| `src/server/actions.ts` | `"use server"` wrappers: session user → core function. **The UI imports from here.** |
| `src/lib/nursing/checklist.ts` | Q-16 demo checklist template (data) + pure state folding |
| `src/lib/notify/rules.ts` | Pure audit-row → notification rules, resolution, dedupe |
| `src/server/__tests__/{helpers, fr-04-reassign, fr-05-documents, fr-06-nursing, fr-07-billing, sc-a-server}.test.ts` | DB tests (fresh seeded DB per test) |
| `src/lib/notify/__tests__/fr-10-rules.test.ts` | Pure rule tests |

## Result
- `npx vitest run --reporter=dot`: **21 files, 133 passed** (91 baseline + 42 new). `npx tsc --noEmit`: clean. (`pnpm` isn't on PATH in this shell, so I used `npx`.)
- `next build` **not run**: the `"use server"` file is typechecked but not built.
- No LLM code. No engine (`src/lib/workflow`), `src/db` or auth files changed.

## API for the UI session (import from `src/server/actions.ts`)
Every action returns `ActionResult<T>` = `{ok:true,data}` | `{ok:false, code, message, reasons?}`.
- `code` is one of: `forbidden`, `not_found`, `invalid_input`, `reason_required`, `invalid_transition`, `not_allowed`, `case_locked`, `assignee_required`, `not_ready`, `conflict`, `error`.
- On `ok:false`, show `message` as plain text, list `reasons[]` if present, and keep the user's input (B-06).
- Case mutations return `data = { value, case: { id, status, statusReason, eligibility: {ready, reasons[]} } }`. Eligibility is freshly computed by the engine, so the UI can re-render "why not ready" without another call.

| Action | Input | `value` |
|---|---|---|
| `saveDocumentDraftAction` | `{caseId, kind: "discharge_summary"\|"patient_instructions", body, source?: "manual"\|"ai"}` | new version row |
| `approveDocumentAction` | `{caseId, versionId, note?}` | approved version |
| `rejectDocumentAction` | `{caseId, versionId, reason}` | rejected version |
| `listCaseDocumentsAction` | `caseId` | `[{kind, documentId, approvedVersionId, versions[] (newest first)}]` (staff only) |
| `updateChecklistItemAction` | `{caseId, key, status: "completed"\|"not_applicable"\|"cannot_complete", reason?}` | `{label, items[], summary}` |
| `submitNursingClearanceAction` / `revokeNursingClearanceAction` | `{caseId}` / `{caseId, reason}` | `{clearance, status}` |
| `getNursingChecklistAction` | `caseId` | `{label, items[{key,title,status,reason,updatedById,updatedAt}], summary}` |
| `recordChargeAction` | `{caseId, description, amountMinor}` | charge row |
| `recordAdjustmentAction` | `{caseId, amountMinor, reason}` | adjustment row (reduces the bill) |
| `recordPaymentAction` | `{caseId, amountMinor, method, reference?}` | payment row (`unverified`) |
| `verifyPaymentAction` | `{caseId, paymentId, verdict: "verified"\|"rejected", reason?}` | payment row |
| `updateInsuranceAction` | `{caseId, status: none\|pending\|approved\|denied, payer?, note?}` | insurance row |
| `markBillPreparedAction` | `{caseId}` | `{activity, status}` |
| `grantFinancialClearanceAction` / `revokeFinancialClearanceAction` | `{caseId}` / `{caseId, reason}` | `{clearance, status}`; refusal carries `reasons[]` |
| `getBillingAction` | `caseId` | `{charges, adjustments, payments, insurance, balance{chargesMinor, adjustmentsMinor, verifiedPaidMinor, unverifiedMinor, outstandingMinor}, clearanceCheck{allowed, reasons}}` |
| `assignActivityAction` | `{caseId, activityId, assigneeId, reason?}` (reason required when replacing someone) | `{activityId, assigneeId, assigneeName}` |
| `listNotificationsAction` | `{unreadOnly?, limit?}` | `{unread, items[{key, kind, caseId, text, at, read}]}` |
| `markNotificationsReadAction` | `keys: string[]` | `{marked: string[]}` |

- Money is integer paise in and out. Format it with `formatInr` from `src/lib/workflow`.
- Actions do not call `revalidatePath`, because the routes belong to the UI. Call it, or `router.refresh()`, after a successful action.

## How it works (non-obvious choices → proposed DECISIONS)
- **D-26 (proposed): one server path.** `runCaseAction` does `can()` → `audited()` tx → `loadCase` (inside the tx, so the engine never judges stale data) → change → `reconcileCaseStatus` → `persistSnapshot` + audit rows. Readiness is recomputed after every change, including money and document changes, so readiness is never stale.
- **D-27 (proposed): refusals are audited.**
  - A `forbidden` result also writes `permission.denied` (`{attempted, reason}`) in its own transaction, because the refused one rolls back (WF-07 E8).
  - Refusals by deactivated or unknown actors can't be audited, because `audited()` refuses them. They are still returned.
- **D-28 (proposed): checklist items and notifications are event-sourced from `audit_log`.** I did this because `checklist_item` and `notification` tables are "planned" in DATA-MODEL and `src/db` was out of bounds for this session.
  - Checklist item state is the latest `checklist_item` event per item. AC-06.4 correction history comes free.
  - Notifications are derived from committed audit rows, so a rolled-back change can never notify.
  - Read state is a `notification.read` audit event by the reader. Notification text never includes reasons, document text or amounts (AC-10.3).
  - **Follow-up for whoever owns `src/db`**, if real tables are wanted:
    - `checklist_item(id, case_id, key, status, reason, updated_by_id, updated_at, unique(case_id,key))`
    - `notification(id, recipient_id, case_id, key, kind, text, created_at, read_at, unique(recipient_id,key))`
  - The pure modules (`src/lib/nursing`, `src/lib/notify`) would not change. Only the two server read functions would.
- **D-29 (proposed): mirror activities follow their records** (closes the D-21 gap) via `drive()`, which only uses legal engine transitions:
  - A doc draft starts `discharge_document`/`patient_instructions`, and approval completes it.
  - Checklist items drive `nursing_checklist`: any cannot-complete → `blocked` (case on hold), all closed → `completed`.
  - Nursing clearance completes `nursing_clearance`.
  - `markBillPrepared` completes `bill_preparation`.
  - Financial clearance completes `payment_reconciliation`.
  - Revoking a clearance reopens its activity with the reason.
  - A record change never overrules an owner's `rejected`/N/A status.
- **Nursing clearance needs the checklist closed.** This follows from PRD-SOURCE §13.2: clearance "must reflect activities actually performed and recorded". While clearance stands the checklist is frozen, and changing it means revoking first, with a reason.
- **Documents:** versions are immutable and each save is a new version. Older open drafts become `superseded`. Approving a newer version supersedes the old official one, which stays official until then (AC-05.4). Document text is never copied into the audit log.
- **Money:** amounts must be positive safe-integer paise, checked at input. No row is ever edited or deleted. A payment verdict (`verified`/`rejected`) is final, and mistakes are corrected with adjustments or new payments.

## Assumptions (→ OPEN-QUESTIONS, all `[ASSUMED]`)
1. Correcting a checklist item that's already recorded needs a reason (AC-06.4 says only "traceable").
2. A reassignment that replaces a named assignee needs a reason. A first assignment from the queue doesn't.
3. The assignee must be an active staff member of the department that owns the activity.
4. `markBillPrepared` needs at least one charge and the `activity.update_own` permission on the billing activity (billing role).
5. Granting financial clearance completes `payment_reconciliation`.
6. Any billing user may verify a payment, including the one who recorded it. There is no four-eyes rule because the PRD doesn't set one. **Worth asking the hospital.**
7. Revoking nursing or financial clearance is done by the same role that grants it (nurse / billing), with a reason.
8. Patients get no notification feed in v1 (Q-17 channels out of scope; patient view is P5).
9. Notification recipients:
   - Assigned → the assignee.
   - Blocked/rejected → admins + the assignee.
   - Ready for checkout → admins.
   - On hold → admins + the requesting doctor.
   - Draft saved → the requesting doctor.
   - Draft rejected → its author.
   - Clearance recorded/withdrawn → admins.
   - Unverified payment → billing.
   - Discharged → the requesting doctor.
   - Never yourself.
10. AC-05.5: approval is **not** blocked when a draft still contains "missing: …" gaps, because the P5 marker format isn't defined yet. Revisit in P5.

## Proposed notebook updates (for the merging session)
- **BUILD-PLAN**
  - 4.1 server side, 4.2 server side, 4.3 server side and 3.3 reassignment server side can be marked "server done, UI pending". Don't tick them, since each box also needs its screen.
  - 5.4 notification logic is done. The bell UI is pending.
- **CURRENT-STATE:**
  - Real: P3a server functions, tested against a real SQLite DB.
  - Not built: UI, generic activity status updates (P3 3.3), checkout confirm/reopen (4.4), AI drafting (P5), `next build` check.
- **SYSTEM-ARCHITECTURE §2:**
  - FR-05/06/07/10 → `src/server/{documents,nursing,billing,notifications}.ts` with the tests above.
  - FR-04 reassignment → `src/server/assignment.ts`.
  - §3 data flow now exists as `src/server/run.ts`.
- **DATA-MODEL:** note D-28 (checklist + notifications derived from `audit_log` until real tables land).
- **DECISIONS:** D-26…D-29 above. **OPEN-QUESTIONS:** assumptions 1–10.
- **CHANGELOG:** none yet (no user-visible change until the UI wires it).

## Not done / next
- Generic activity transitions (start/block/complete/N/A by owner) and the clinical decision action. In tests, `recordClinicalDecision` drives it through the same `runCaseAction` path. It's a two-line action for P3.
- Checkout confirm/reopen (4.4): `confirmDischarge` and `reopenCase` exist in the engine; they need the same `runCaseAction` wrapper plus `dischargedById/At`.
- Running `next build` once the UI exists.
