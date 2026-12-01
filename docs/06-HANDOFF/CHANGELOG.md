---
doc: changelog
last_updated: 2026-12-01
---
# Changelog

User-visible changes only. Newest first.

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
