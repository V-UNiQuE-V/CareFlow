---
doc: current-state
status: filled
last_updated: 2026-12-01
---
# Current state (1 Dec 2026, end of P1)

## Summary
**P1 Foundation built.** Data layer, permissions and seed exist and are tested (34 Vitest tests pass, `tsc --noEmit` clean) `[OBSERVED]`. **No screens yet**: no page routes, no visible role switcher, no workflow engine.

## What exists
| Thing | State |
|---|---|
| Next.js 16 + TS app shell (`package.json`, `tsconfig.json`, `next.config.ts`, `src/app/layout.tsx`) | Real; bare layout only. `next build`/`next dev` **not run yet** |
| DB schema + 2 migrations (`src/db`) | Real. SQLite file at `data/careflow.db` via libsql (D-12) |
| `audited()` (`src/db/audit.ts`) | Real: change + audit rows in one transaction; mutation with no event refused; inactive actor refused |
| Append-only audit | Real: DB triggers reject UPDATE/DELETE on `audit_log` |
| Permissions `can()/decide()/assertCan()` (`src/lib/auth/permissions.ts`) | Real; matrix = Q-05 **[ASSUMED]** default |
| Admin user changes (`changeRole`, `setActive`) | Real, audited, reason required |
| Session (`src/lib/auth/session.ts`) | Cookie-based demo sign-in (D-04). **Not real authentication.** Not covered by tests (needs Next request context) |
| Seed (`pnpm db:reset`) | Real; **all synthetic**: 8 staff, 1 patient login, 6 patients, 5 admissions, case CF-DEMO-001 (8 activities, 2 pending clearances, 3 charges, 1 **unverified** payment) |
| Tailwind v4, Playwright, axe | Installed only; not configured (P3/P6) |

## P2 workflow engine (1 Dec 2026) `[OBSERVED]`
| Thing | State |
|---|---|
| `src/lib/workflow` (pure TS) | Real: case + activity + clearance state machines (transition tables), `checkoutEligibility`, `reconcileCaseStatus`, `confirmDischarge`, `reopenCase`, `cancelCase`, payment balance + financial-clearance rule |
| Policy (`policy.ts`) | Data, all `[ASSUMED]`: 8-activity template (Q-03), N/A authority (Q-06), 7 requirements (Q-08) |
| Tests | 57 engine tests: `sc-a`…`sc-h`, `machines`, `review`, `prd-rules`; full suite 91 pass, `tsc` clean |
| PRD-derived rules (D-25) | Ready→Cancelled; N/A from Not started; activity N/A satisfies instructions / nursing-clearance requirement; financial clearance invalid while balance outstanding |
| Persistence | Engine is **not wired to the DB** except one `sc-g` test that commits a reassignment via `audited()`. Server actions come in P3 |
| Not engine-enforced | Role authority (that's `can()`), document approval itself (P4), concurrent edits (Q-25), activity/record sync (D-21) |
| Opus review (2.6, 1 Dec) | Done. Fixed: rejected item could leave a case Ready for checkout (D-23); invalid money amounts not caught (D-24). Known, accepted: activity rows that mirror a record (documents, clearances) can disagree with it until P4 keeps them in sync; the engine judges the record and fails closed (D-21, Q-31) |

## Known problems / drift
- `data/careflow.db` is **not gitignored** (`.gitignore` is outside P1's paths). Add `data/*.db*` before the first commit.
- `vitest.config.ts` was added outside P1's listed paths. It limits tests to `src/`, because `.claude/skills/hallmark` contains `*.test.mjs` files that broke the run.
- `.env.example` could not be read (permission deny rule), so `DATABASE_URL` (default `file:data/careflow.db`) is unverified there `[UNKNOWN]`.
- `pnpm` is not on PATH on this machine; commands ran via `npx pnpm@9`.
- Audit helper lives in `src/db/audit.ts`, not the planned `src/lib/audit` (P1 path ownership). P2 may re-export it from there.
- `DESIGN-SYSTEM.md` is still NiryatIQ's (Q-24); `01-BUSINESS/*` still not created.

## Real vs mocked
- Real: schema, constraints, audit transaction, permission checks, seed.
- Demo-only: identity (role switcher cookie, patient access token). No passwords, no real auth.
- Hard-coded: activity template, permission matrix, demo charges: all `[ASSUMED]` per Q-03, Q-05, Q-21.
- Not built: every UI, server actions that call the engine, AI, notifications. Engine built (P2).
