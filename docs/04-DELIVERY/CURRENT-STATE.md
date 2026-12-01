---
doc: current-state
status: filled
last_updated: 2026-12-01
---
# Current state (1 Dec 2026, end of P3a + P3b)

## Summary `[OBSERVED]`
- Engine, server actions and two staff screens are real and tested.
- **166 tests pass (24 files), `tsc` clean.** `main` = feat/api + feat/ui merged and pushed to GitHub.
- No department screens, no checkout action, no AI, no patient view yet.
- Earlier state (P1/P2 detail) is in `99-ARCHIVE/CURRENT-STATE-P2-2026-12-01.md`.

## What exists
| Thing | State |
|---|---|
| DB, `audited()`, append-only audit, seed (`pnpm db:reset`) | Real. Seed = 8 staff, 1 patient login, 6 patients, **one case CF-DEMO-001** (requested, no documents, 1 unverified payment) |
| Engine `src/lib/workflow` | Real (P2, Opus-reviewed) |
| Server core `src/server/*` + `actions.ts` | Real: documents, nursing checklist/clearance, billing, reassignment, notifications, staff reads. Tested against a seeded SQLite DB |
| Staff UI `/`, `/case/[id]` | Real data via `getDashboardAction` / `getCaseViewAction`. NiryatIQ stack (D-30). Light/dark |
| Sign-in | Demo only (D-04): cookie `cf_uid` via `signInAs`; deny by default (D-32). **Not real authentication** |
| Notifications | Logic real (derived from audit log, D-28); no bell UI |

## Real vs mocked / placeholder
- **Real:** schema, audit, permissions, engine, server actions, the two screens and their reads.
- **Test fixtures only:** five engine-replayed cases in `src/components/case/__tests__/fixtures/` drive the UI/render tests. The app never reads them.
- **Placeholder data `[ASSUMED]`:**
  - Due times on CF-DEMO-001 are 10:30Z (Q-18). After 16:00 IST every task shows overdue.
  - The activity template (Q-03), permission matrix (Q-05), checklist items (Q-16) and demo charges.
- **Not stored yet:** `missingFields` on document versions is always `[]` until P5 AI drafting.
- **Not built:**
  - P3 3.1 lookup / new request, 3.3 activity-update action + UI, 3.4 history tab, 3.6 mutation failure states.
  - P4 department screens and the checkout action (4.4).
  - P5 AI, bell UI, patient view.

## Known problems / drift
- **`next dev`/`next build` rewrite shared files.** They rewrite `tsconfig.json` and append a nextjs-agent-rules block to `AGENTS.md`. Revert with `git checkout -- AGENTS.md tsconfig.json` after running, or decide to commit Next's tsconfig change once `[UNKNOWN]` (owner).
- `next build` passes on the merged app (1 Dec): `/` and `/case/[id]` are dynamic, `/_not-found` is static `[OBSERVED]`.
- `tools/shoot.mjs` needs `npx playwright install`. Screenshots so far were taken with the Playwright MCP browser.
- `pnpm` is not on PATH on this machine. Use `npx -y pnpm@9.15.9`.
- `data/*.db` is now gitignored (it was untracked in every checkout).
- Vitest needs relative imports (no `@/` alias) and `oxc` automatic JSX (`vitest.config.ts`).
- Seeded staff names carry "(demo)" and show that way in the UI.
- Screenshots: `docs/screens/p3b/real-*.png` show real data. The other `p3b/*.png` show fixture data.
