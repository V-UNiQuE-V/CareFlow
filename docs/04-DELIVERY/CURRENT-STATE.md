---
doc: current-state
status: filled
last_updated: 2026-12-02
---
# Current state (updated 7 Dec 2026)

> **7 Dec:** 258 unit tests. Deployed on Vercel (functions in Mumbai) with a Turso database (D-46). Voice typing added (D-47, untested with a real microphone, Q-45). README screenshots retaken from a production build; sidebar viewer name now wraps. Videos kept: pitch, live demo, walkthrough.

> **3 Dec:** 254 unit tests (36 files) pass. 4/5 AI fixtures are recorded (see below); the "hand-written / never called a real provider" notes further down are superseded. P6 6.1–6.4 done, 6.5 handoff written. Pitch and demo videos in `docs/pitch`, `docs/demo`. README restructured. Clean full e2e on production build still unconfirmed.

## Summary `[OBSERVED]`
- **P3 and P4 are complete (1 Dec).** Real and tested: the engine, the server actions, the dashboard, patient lookup and new request, the case overview with task controls, the four department screens, checkout and history.
- **200 unit tests pass (28 files), `tsc` clean. Playwright e2e 7/7 pass** (`discharge.spec.ts` Sc-D/H/C/B/A, `p3-flows.spec.ts` lookup → request → tasks → history) on `data/e2e.db`.
- **P5 built except 5.7 (2 Dec).** AI layer `src/lib/llm`, AI draft + staff summaries on screen, notification bell, patient view `/p/[token]`. **246 unit tests (34 files), `tsc` clean. e2e 7/7 in fixture mode and 9/9 with `pnpm e2e:ai-off`** (Sc-E).
- **AI fixtures (2 Dec):** recorded for 4/5 features: nursing_pending_summary (Groq `gpt-oss-20b`); billing_explanation, patient_status, discharge_summary_draft (OpenRouter `nvidia/nemotron-3-ultra-550b-a55b:free`); hand-written only for coordination_summary (no model got the in-progress blocker count right: guard correctly rejected 3 vs engine's 8) (see `fixtures/llm/_provenance.json`). Recording made 1 Groq call per feature/state on synthetic CF-DEMO-001. Tests assert properties, not exact wording.
- **Earlier note, superseded for the 3 recorded features:** no live AI call had been made. The Groq/OpenRouter adapter and the recording script exist and are unit-tested with a stubbed `fetch`, but a real provider has never been called (no key reachable, 2 Dec). Fixtures in `fixtures/llm/` are **hand-written** for CF-DEMO-001 only (5.7 recording not approved). On screen they are labelled "Prototype: AI assist returns a prepared sample response".
- Earlier state (P1/P2 detail) is in `99-ARCHIVE/CURRENT-STATE-P2-2026-12-01.md`.

## What exists
| Thing | State |
|---|---|
| DB, `audited()`, append-only audit, seed (`pnpm db:reset`) | Real. Seed = 8 staff, 1 patient login, 6 patients, **one case CF-DEMO-001** (requested, no documents, 1 unverified payment) |
| Engine `src/lib/workflow` | Real (P2, Opus-reviewed) |
| Server core `src/server/*` + `actions.ts` | Real: documents, nursing checklist/clearance, billing, reassignment, notifications, staff reads. Tested against a seeded SQLite DB |
| Staff UI `/`, `/case/[id]` | Real data via `getDashboardAction` / `getCaseViewAction`. NiryatIQ stack (D-30). Light/dark |
| Sign-in | Demo only (D-04): cookie `cf_uid` via `signInAs`; deny by default (D-32). **Not real authentication** |
| Notifications | Real: derived from audit log (D-28); header bell (unread count in words, mark read, open case). Screenshot-checked, no automated test of the bell |
| Patient view `/p/[token]` | Real, read-only (D-42). Token from the seed output or `discharge_cases.patient_access_token`; no UI to issue or revoke links `[UNKNOWN]` |
| P4 screens `/case/[id]/{documents,nursing,billing,checkout}` | Real: every form calls a server action; success only on `ok: true`, failures keep input (D-33). Controls hidden by role; server re-checks |
| `/patients` lookup + new request | Real (D-37). Doctors only start requests; Q-01 checks are enforced on the server |
| Task controls on `/case/[id]` + `/case/[id]/history` | Real (D-38). Controls come from `activity-options.ts`, and the server re-checks. History is read from `audit_log` |
| AI layer `src/lib/llm` | Real wrapper + guards; **fixture outputs are hand-written synthetic text** (CF-DEMO-001 only; other cases → 'no AI draft'). `live`/`record` never run against the real API. Claim guard is a heuristic phrase list (Q-40) |
| Checkout `src/server/checkout.ts` | Real: confirm (admin), lock, reopen with reason; stamps case + admission (D-34). Reopen → admission active is `[ASSUMED]` (Q-39) |

## Real vs mocked / placeholder
- **Real:** schema, audit, permissions, engine, server actions, the two screens and their reads.
- **Test fixtures only:** five engine-replayed cases in `src/components/case/__tests__/fixtures/` drive the UI/render tests. The app never reads them.
- **Placeholder data `[ASSUMED]`:**
  - Due times on CF-DEMO-001 are 10:30Z (Q-18). After 16:00 IST every task shows overdue.
  - The activity template (Q-03), permission matrix (Q-05), checklist items (Q-16) and demo charges.
- **Stored (2 Dec):** `document_versions.missing_fields` holds an AI draft's gaps (migration 0002).
- **Fixture limits:** only CF-DEMO-001 has fixtures; the discharge draft has only admission-record facts (every clinical section `[missing]`) and the coordination summary has two state variants (requested, in progress with six open requirements). Any other state or case → "AI draft rejected / not available", by design (D-43).
- **Not built:**
  - Any live AI call (5.7); a way to issue/revoke patient links; patient-facing bill info (Q-41); AI for patient instructions (only the discharge summary has a draft button).

## Known problems / drift
- **`next dev`/`next build` rewrite shared files.** They rewrite `tsconfig.json` and append a nextjs-agent-rules block to `AGENTS.md`. Revert with `git checkout -- AGENTS.md tsconfig.json` after running, or decide to commit Next's tsconfig change once `[UNKNOWN]` (owner).
- `next build` passes on the merged app (1 Dec): `/` and `/case/[id]` are dynamic, `/_not-found` is static `[OBSERVED]`.
- `tools/shoot.mjs` and Playwright use `channel: "chromium"` (full Chromium is installed; the headless shell is not). `CF_UID=<user id>` signs the screenshot in. On Git Bash set `MSYS_NO_PATHCONV=1` or routes get mangled into Windows paths.
- Sc-D e2e checks that the UI **does not offer** refused actions; the server-side refusal + audit row is proven in vitest (`fr-11-checkout`, `fr-05`, `fr-07`, `permissions`), not by e2e.
- The P4 session ran `next dev` again: `AGENTS.md` and `tsconfig.json` are modified by Next and were **not** reverted (the revert command was refused in this session). Owner to revert or commit.
- `data/shots.db` (screenshot DB) may be left behind; it is gitignored.
- P4 screenshots: `docs/screens/p4/` (fresh seed, one role per screen).
- `pnpm` is not on PATH on this machine. Use `npx -y pnpm@9.15.9`.
- `data/*.db` is now gitignored (it was untracked in every checkout).
- Vitest needs relative imports (no `@/` alias) and `oxc` automatic JSX (`vitest.config.ts`).
- Seeded staff names carry "(demo)" and show that way in the UI.
- Screenshots: `docs/screens/p3b/real-*.png` show real data. The other `p3b/*.png` show fixture data.
