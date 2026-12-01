---
doc: changelog
last_updated: 2026-12-01
---
# Changelog

User-visible changes only. Newest first.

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
