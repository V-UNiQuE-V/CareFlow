---
doc: changelog
last_updated: 2026-12-02
---
# Changelog

## 2026-12-06
- Voice typing: "Speak instead of typing" button on the document editor, AI notes and reason boxes (browser speech recognition; fills the box only).
- Faster pages on Vercel: functions in Mumbai, case and history reads in parallel.
- Automation video and a live-site tour script.

## 2026-12-03 (README)
- README: banner, clickable pitch poster, chapter timestamps for both videos, animated demo clips, pipeline diagram.

## 2026-12-03
- README rewritten (problem, features, walkthrough, measured vs not verified, pending items, run instructions).
- Added pitch and demo videos (`docs/pitch/careflow-pitch.mp4`, `docs/demo/careflow-demo.mp4`) and the tools that build them (`tools/video`).
- Added architecture and flow document and slide text for the presentation.

User-visible changes only. Newest first.

## 2026-12-02 (P5: AI assist, notification bell, patient page)
- **Draft with AI (doctors, Documents):** a doctor can add notes and ask for an AI draft of the discharge summary. It is saved as a new draft version marked "AI draft, not approved", and the facts it could not fill in are listed beside the Approve button. A doctor still has to approve it. Editing it saves your own version.
- **Summaries (Overview, Nursing, Billing):** a "Summarise with AI" button writes a short summary. It is labelled, saved nowhere, and changes nothing. If its text disagrees with the record (wrong amounts, wrong list of open items) it is refused and the page says to continue manually.
- **Notification bell** in the top bar: shows how many are new, lists them, opens the case, and "Mark all read".
- **Patient page** (`/p/<link>`): the patient or attendant sees six plain steps ("Done / Not yet"), the approved discharge summary and instructions with who approved them, and an optional plain-words explanation. Read-only; drafts and money are never shown.
- **AI off:** every AI button says it is switched off and the whole discharge still completes.
- In this prototype the AI text is a prepared sample for the demo case (no real AI service is called).

## 2026-12-01 (P3 completed: lookup, new request, task controls, history)
- **Patients** (sidebar): find a patient by name, MRN or admission number. Each patient shows:
  - possible-duplicate and incomplete-record flags;
  - each admission;
  - any open discharge case.
- **Start a discharge request** (doctors): from a current admission, with an optional expected leaving time. It opens the new case at Requested. A second request on the same admission is refused, and the lookup links to the open case instead.
- **Task controls** on the case overview:
  - Your department can start, block (with a reason), unblock, reject (with a reason), rework, or mark a task not applicable where policy allows.
  - Tasks completed on another page link to that page.
  - Administrators assign tasks, and reassign them with a reason.
- **History tab:** every change to the case in plain words, with who, when and the reason, newest first. It can be filtered by case, tasks, documents, nursing, billing or refused attempts.

## 2026-12-01 (P4: department screens and checkout)
- **Case sections:** every case now has tabs: Overview, Documents, Nursing, Billing, Checkout.
- **Documents (doctors):** record the clinical discharge decision. Write the discharge summary and patient instructions by hand. Every save is a new version. Approve a version to make it official, or reject it with a reason. Other roles can read but not change.
- **Nursing (nurses):** mark each checklist item done, not applicable or cannot complete (with a reason). Correct an item with a reason. Submit nursing clearance once nothing is open, or revoke it with a reason.
- **Billing (billing staff):** record charges, adjustments (with a reason) and payments. Verify or reject each payment; only verified money counts. Set insurance claim status (never counted as payment). Mark the final bill prepared. Grant financial clearance once verified payments settle the bill. Amounts accept "12,000", "₹ 3,450" or "1,20,000.50".
- **Checkout (discharge desk):** shows what still blocks discharge and which department each item waits on. When everything is signed off, the desk confirms discharge in two steps. The case then locks. An administrator can reopen it with a reason.
- Every form says plainly whether it saved. If it didn't, it shows why and keeps what you typed.

## 2026-12-01 (P3: first screens)
- **Sign-in:** staff pick who they are on a "Who is signing in?" screen. Nothing about any patient shows until someone signs in, and patient logins cannot open staff pages.
- **Dashboard per department** (Clinical work, Nursing work, Billing work, Discharge desk):
  - your department's open tasks, overdue first;
  - today's discharges with filter tabs (active, waiting on you, overdue, ready, discharged);
  - where tasks are late, by department.
- **Case page:**
  - every task grouped by department, with status as icon plus words;
  - a discharge sign-off sheet listing what is signed (who and when) and what is still missing (the reason and which department it is waiting on);
  - documents with an "AI draft" label, and the bill with unverified payments shown but not counted.
- **Look:** the NiryatIQ framework and style, with light and dark modes.
- **Behind the scenes (no screens yet):** doctors' documents, the nursing checklist and clearance, billing and payments, reassignment, and notifications all work on the server and are tested.

## 2026-12-01 (P2)
- No screens yet. The discharge rules engine now exists: it decides whether a case is ready for checkout and lists every missing item with its owning department (e.g. "Nursing clearance missing — owner: Nursing").
- Unverified payments and insurance approval never count as paid; financial clearance is refused until the verified balance is zero.
- Blocked or rejected items put a case on hold and always stop checkout; a discharged case is locked until an admin reopens it with a reason.
- Invalid billing amounts (negative, fractional) stop financial clearance instead of being counted.
- Per the PRD: a ready case can be cancelled with a reason; items can be marked not applicable before assignment; a valid N/A counts toward checkout; a charge added after financial clearance stops checkout until billing settles it.

## 2026-12-01 (P1)
- Project scaffolded (Next.js + SQLite). No screens yet.
- `pnpm db:reset` creates a demo database with synthetic staff, patients and case CF-DEMO-001, and prints the patient access token.
- Every data change is now recorded with who and when in an append-only history.

## 2026-12-01 (P0)
- No app yet. Planning notebook created from PRD v1.1: requirements FR-01…13, Scenarios A–H, workflows, proposed stack, build phases P1–P6.
