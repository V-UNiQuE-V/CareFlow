---
doc: parallel-session-notes
session: ui (worktree careflow-ui, branch feat/ui)
date: 2026-12-01
phase: P3b (UI side of BUILD-PLAN 3.2 + 3.5, status badge, AI-draft label)
---
# P3b UI session notes

> These notes live here, not in the notebook, on purpose. This session was told not to edit `state.json`, `00-START-HERE.md` or `SESSION-LOG.md`. The **Proposed notebook updates** section at the end is for whoever merges.

## Asked
"Phase P3b only: read DESIGN-SYSTEM.md §0-§1 first. Role dashboards, case detail with 'why not ready' reasons, status badges (icon + text, never colour alone), 'AI draft' labels. Use the frontend-design and impeccable skills. Mock the API from the contract. Do NOT edit state.json, 00-START-HERE.md or SESSION-LOG.md. Notes go to docs/05-SESSIONS/parallel/ui.md."

## Owner answers (1 Dec, this session)
- **Baseline:** the owner committed `main` (7d153b9), and this worktree was reset to it.
- **Contract:** wait for the API session. That contract is now `feat/api` (503677a): `src/server/actions.ts` and `src/server/result.ts`, documented in `docs/05-SESSIONS/parallel/api.md`.
- **Design system:** keep DESIGN-SYSTEM.md §1 rules as hard rules. Set a new CareFlow direction (§0/§2 are NiryatIQ's). **DESIGN-SYSTEM.md was not edited**; the direction is below and the tokens are in `src/app/globals.css`.

## Scope mapping `[ASSUMED]`
BUILD-PLAN has no "P3b". It is read here as:
- **3.2:** case view showing every activity, its owner, its status as text plus icon, and "why not ready".
- **3.5:** the role dashboards / operational overview.
- **Plus:** a status badge component and the AI-draft label.

**Not in scope:** 3.1 patient lookup / new request, 3.3 activity update UI, 3.4 history tab and 3.6 mutation failure states (no mutations are wired), and department screens (P4).

## Design direction, first pass (SUPERSEDED by "Revision 2" below; kept for the record)
| | |
|---|---|
| Subject | Getting one patient from "doctor says they can go" to "they have left", with every sign-off in place |
| Audience | Discharge desk staff, ward doctors, nurses at the nursing station, billing clerks. Mostly desktop workstations, some tablets. Tired eyes, interrupted work |
| Primary job | "What is stopping this patient going home, and is any of it mine?" |
| World | The paper discharge slip passed between departments for signatures; the ward board at the nursing station (bed, name, what's pending); ballpoint-blue signatures; pale ward walls and white bed linen |
| Signature moment | **The sign-off sheet.** "Why not ready" is drawn as a discharge slip. Each requirement is a line: a met one carries the signer's name and time in ballpoint blue; an unmet one is an empty signature line saying which department it's waiting on. The engine's reasons fill the empty lines. This is the only "paper" element on the screen |
| Concept line | "Every sign-off, who gave it, and who it's waiting on." |

### Tokens (see `src/app/globals.css`)
- **Colour (light):**
  - `--bg #ECF0EE`: ward-wall sage-grey. Deliberately not the cream default, and not NiryatIQ's paper.
  - `--surface #FFFFFF`: bed linen.
  - `--surface-2 #E2E8E5`
  - `--ink #14262B`: deep chart-teal black.
  - `--ink-muted #4E6066`
  - `--hairline` at ink 10%.
  - `--accent #1E52A3`: **ballpoint blue.** Used only for signatures, the one primary action and the focus ring.
- **Status colours:** done `#1A7045`, attention `#8F530A`, blocked `#B3261E`, neutral = ink-muted. Every status always has its own icon and text (PRD §12, AC-08.2, B-07).
- **Dark:** same roles, tuned for ≥ 4.5:1 contrast.
- **Type:** Atkinson Hyperlegible (Braille Institute, designed to tell look-alike characters apart: 1/l/I, 0/O, which matters for bed numbers and MRNs). One family. Tabular figures for times and money. No monospace data labels.
- **Layout:** 12-col, max 1200 px. Case view: activities by department lane in 7 cols, sign-off sheet in 5 cols (sticky). One column on mobile, with the sheet *first*, because it answers the primary job.
- **Revision against generic defaults:**
  - First pass was clinical teal accent + white cards. Rejected as the stock healthcare-SaaS look; ballpoint blue is tied to the signature moment.
  - First pass had a stat-tile row on the overview (the "big number" default). Replaced with count-bearing filter tabs: the count sits next to what it measures, and clicking it filters the list (Hick, rule 12).
  - Activities are a ruled list grouped by lane, not a grid of identical cards.

## API mock (`src/components/case/mock/`)
- `contract.ts` mirrors `ActionResult` from feat/api `src/server/result.ts`. **At merge:** replace it with `import type { ActionResult } from "@/server/result"`.
- **Read shapes `[ASSUMED]`:**
  - The feat/api contract has **no read action** for the case view or for the dashboard lists. P3a only covers department reads (`getBillingAction`, `getNursingChecklistAction`, `listCaseDocumentsAction`).
  - The mock adds `getCaseViewMock(caseId)` and `getDashboardMock(userId)` in the same `ActionResult` shape. The `case` block matches what P3a mutations return: `{id, status, statusReason, eligibility}`.
  - **API session to-do:** add `getCaseViewAction` and `getDashboardAction` with these shapes, or tell UI what to use instead.
- **Readiness is never hand-written.** Mock cases are `CaseSnapshot`s built by running the real engine transitions (`requestCase`, `transitionActivity`, `grantClearance`…). Then `reconcileCaseStatus` + `checkoutEligibility(snapshot, DEFAULT_POLICY)` produce the status and reasons. A test checks this (`src/components/case/__tests__/mock-engine.test.ts`).
- **Demo identity:** role switcher sets a `cf_demo_uid` cookie through a mock server action. **At merge:** swap to `signInAs` from `src/lib/auth/session.ts`. It is cosmetic only; permissions are enforced server side.
- **Fixed clock:** the mock uses `MOCK_NOW = 2026-12-01T11:00:00+05:30` so "overdue" and the screenshots are stable.

## Files authored
| File | What |
|---|---|
| `src/app/globals.css` | CareFlow tokens (light + dark), Tailwind v4 `@theme`, badge/sheet/button component classes, reduced motion |
| `src/app/layout.tsx` (edited) | Atkinson Hyperlegible Next via `next/font`, imports globals.css, `lang="en-IN"` |
| `postcss.config.mjs` (new, root) | Wires Tailwind v4; the baseline had it installed but not configured. **Outside P3 paths, so flag at merge** |
| `src/app/(staff)/layout.tsx` | Staff shell: wordmark, "synthetic patients" notice, role switcher, skip link |
| `src/app/(staff)/page.tsx` | Role dashboard (3.5) |
| `src/app/(staff)/case/[id]/page.tsx` | Case view (3.2) |
| `src/components/ui/{icons.tsx,status.ts,badges.tsx,app-shell.tsx,theme-toggle.tsx}` | lucide icon map, status vocabulary, `ActivityStatusBadge`, `CaseStatusBadge`, `OverdueBadge`, `AiDraftLabel`, app shell with viewer switch (`role-switcher.tsx` was removed in Revision 2) |
| `src/components/case/{dashboard.tsx,case-detail.tsx,sign-off.ts,sign-off-sheet.tsx,format.ts}` | Work queue, overview tabs + table, delay list; activity lanes, documents, bill; sign-off model + sheet; IST formatting |
| `src/components/case/mock/{contract.ts,data.ts,api.ts,engine.ts,viewer.ts,switch-user.ts}` | Mock API (see above) |
| `src/components/case/__tests__/p3b-ui-model.test.ts`, `p3b-render.test.ts` | 28 tests: FR-08, FR-13, B-07, Sc-B/Sc-H shapes; the render file renders the real sign-off sheet to HTML |
| `docs/screens/p3b/*.png` | Case (light desktop), on-hold case (dark mobile), discharge desk (light desktop), nurse dashboard (light mobile) |

## What the screens do
- **Dashboard (`/`).** The heading is per role: Clinical work / Nursing work / Billing work / Discharge desk.
  - "Your department's open tasks" lists overdue items first and shows bed, task, patient, assignee and blocked reason. It also shows the AI-draft label when the task is reviewing an AI draft.
  - "Today's discharges" has count tabs that double as filters (AC-13.1): Active · Waiting on *your department* · With overdue tasks · Ready for checkout · Discharged.
  - "Where tasks are late" groups overdue tasks by department (AC-13.2).
- **Case (`/case/[id]`)**
  - Header: bed tag, patient, case status badge, and facts (case, MRN, admission, attending, requested by/at, expected out).
  - **Discharge sign-off sheet** (sticky on desktop, first on mobile):
    - a verdict;
    - an "On hold until resolved" block;
    - one line per policy requirement. A met line shows the signer in ballpoint blue with the time. An unmet line shows the engine's reasons on an empty signature line, plus "Waiting on X and Y".
  - Tasks by department lanes (AC-08.1, AC-08.2), Documents (AI-draft label + "the draft could not fill in" list), Bill (unverified money shown, not counted).
- **Not found / dashboard failure:** a plain message saying what to do next (B-06 read side).

## Result
- `npx vitest run --reporter=dot`: **17 files, 119 passed** (91 baseline + 28 new, after the verifier round below). `npx tsc --noEmit`: clean.
- All routes return 200 under `next dev --webpack`: dashboard, 5 cases, unknown case, `?view=overdue`. 375 px wide: no horizontal overflow.
- Contrast, computed from the tokens: every text/background pair is ≥ 5.3:1 in light and dark (badges, muted text on all three surfaces, signature blue).
- `impeccable detect` on all changed UI files: no findings.
- `next build` **not run** (same as P3a).

## Gotchas for whoever merges or runs this
1. **`next dev` rewrites shared files.** On every start it rewrites `tsconfig.json` (`jsx: react-jsx`, `.next/dev/types` include) and appends a "nextjs-agent-rules" block to `AGENTS.md`. I reverted both after each run.
   - Owner decision: either commit Next's tsconfig change once, or set `agentRules: false` in `next.config.ts`. Both files are outside this session's scope.
2. **Turbopack refuses the `node_modules` junction.** The junction points outside the project root, so the worktree has to run `next dev --webpack`. This doesn't happen in the main checkout.
3. **`tools/shoot.mjs` can't run** because the Playwright browsers aren't installed (`npx playwright install`). The screenshots were taken with the Playwright MCP browser instead. `shoot.mjs` also still writes NiryatIQ's localStorage key, which is harmless.
4. **Atkinson's zero is slashed.** That is the typeface's legibility design (0 vs O), not a bug.

## Not done / next
- Real read actions: `getCaseViewAction` / `getDashboardAction` on the API side, then swap `mock/api.ts`, `mock/viewer.ts` (→ `getCurrentUser`) and `mock/switch-user.ts` (→ `signInAs`).
- 3.1 lookup / new request, 3.3 activity update + reassignment UI (P3a `assignActivityAction` is ready), 3.4 history tab, 3.6 mutation failure states.
- "Confirm discharge" button on a ready case (P4 4.4). The sheet says "the discharge desk confirms it" and offers no dead button.
- Mock clock is fixed at 11:00 IST. Real data needs server time.

## Proposed notebook updates (for the merging session)
- **Q-24:** resolved for P3 by the direction above. Next step: rewrite `docs/03-SYSTEM/DESIGN-SYSTEM.md` §0/§2 from this file (BUILD-PLAN 3.0).
- **BUILD-PLAN:** 3.2 and 3.5 "UI done on mock data". Don't tick them until they are wired to real reads.
- **DECISIONS (proposed):**
  - ~~D-30: Atkinson Hyperlegible Next~~ (superseded by Revision 2: NiryatIQ fonts).
  - D-31: "Why not ready" rendered as a sign-off sheet grouped by policy requirement. Grouping is display only; unmet ⇔ an engine reason.
  - ~~D-32: inline SVG icons~~ (superseded by Revision 2: lucide-react).
- **CURRENT-STATE:** dashboard and case view exist on **mock** data (engine-computed). There is no real read path yet.
- **CHANGELOG:** first screens, a role dashboard and a case view with discharge sign-off.
- **OPEN-QUESTIONS:**
  - (new) Should staff see overdue counts for other departments, or only their own? The dashboard currently shows every department's to every role (FR-13 says "authorized users").
  - (new) What does a requested case wait on? The engine attributes its not-evaluable reason to Administration, and the sheet shows that. The dashboard column lists the departments with open tasks (Clinical, Nursing, Billing). Confirm with the hospital who owns "pick up a new request".

## Revision 2: NiryatIQ framework and look (owner request, 1 Dec)
**Asked:** "https://niryatiq-six.vercel.app/ I want UI like this. Check the website he build i want the exact frontend framework. Once that is done push onto github."

**Read from the source.** The framework comes from `../niryatiq/package.json` and `components.json`, not inferred from the live site. The live site (home and `/shipments`) was viewed for the look.

**Stack now in CareFlow (same versions as NiryatIQ where it pins them):**
- Next 16.4.6, React 19, Tailwind 4 + `tw-animate-css`
- **shadcn `base-nova`** on **`@base-ui/react`** (`components.json` copied; aliases `@/components`, `@/lib/utils`)
- `lucide-react`, `next-themes` (class-based light/dark toggle), `sonner` (toaster mounted), `motion`, `class-variance-authority`, `clsx` + `tailwind-merge`
- Fonts: **Allo** (local variable font, SIL OFL; license copied to `src/fonts/Allo-OFL.txt`) for UI text, **Instrument Serif** for headlines, **IBM Plex Mono** for codes, times and money
- Primitives copied from NiryatIQ: `src/components/ui/{button,badge,card,separator,tooltip}.tsx`. Not used by the screens yet; available for P3/P4 forms.
- **Difference:** `src/lib/utils.ts` `cn` uses `clsx + tailwind-merge` (shadcn's standard). NiryatIQ re-exports from a package named `cn`.
- Not taken: landing-only packages (cobe, dotted-map, number-flow, minisearch, unpdf, json-logic, zod) and NiryatIQ's logo mark.

**Look (matches NiryatIQ's app pages):**
- Zinc neutrals, near-black primary, hairline borders.
- App shell (`src/components/ui/app-shell.tsx`), built like NiryatIQ's `AppShell`: collapsible 248 px sidebar, mobile drawer, sticky breadcrumb header ("CareFlow / Dashboard"), theme toggle, and a mono "Checked 11:00 IST" chip in place of "Rules as of".
- Sidebar: Dashboard, then **Today's discharges** as bed + patient links (ward-board style), a "Prototype, synthetic patients" card, and the viewer switch at the bottom where NiryatIQ shows its user.
- Pages: `max-w-[1100px]`, serif display h1 (44–52 px), hairline tables, mono for codes, times and money only.

**Kept from P3b (product rules, not style):**
- Status pills still pair an icon (now lucide) with words (B-07).
- The sign-off sheet, the engine-only readiness and the AI-draft label are unchanged. The signer's name is set in Instrument Serif italic, stamp blue (NiryatIQ's `--stamp`).

**Checks after the switch:**
- `tsc` clean. Vitest **106/106**.
- All routes 200 on the default dev server (Turbopack).
- 375–390 px: no horizontal overflow.
- Dark mode switched through the real toggle.
- `impeccable detect` clean.
- Contrast ≥ 4.69:1 for every text pair, both themes.
- Screenshots in `docs/screens/p3b/` replaced.

**Setup changes:**
- `node_modules` in this worktree is now a real pnpm install (pnpm 9.15.9, per `packageManager`). The junction to the main checkout was removed with `rmdir`, which leaves the target untouched. Turbopack works again.
- `package.json` and `pnpm-lock.yaml` changed. **At merge, expect a lockfile conflict with feat/api** if it also changed dependencies. Take both sets of deps and re-run `pnpm install` to regenerate.
- DESIGN-SYSTEM.md: Q-24 is now answered by the owner ("like NiryatIQ"). Its §0–§2 text still describes NiryatIQ's older *paper + saffron* system, not the live zinc look. Rewrite it from this section at merge (BUILD-PLAN 3.0).

## Verifier round 1 (1 Dec): findings and fixes
The `verifier` subagent ran read-only against P3b. Verdict: **works as scoped on mock data, not "done" under AGENTS.md** (mocked). `next build` passed; 10 routes rendered under `next start`.

| # | Finding | Fix | Test that now guards it |
|---|---|---|---|
| 2 | Sheet credited whoever finished the last task as signer of "Department tasks closed" | No signer on that line; it reads "Every department task is closed". Each task keeps its own stamp | `p3b-render`: "never names a signer"; "every signer shown is a real stamp from the case record" |
| 3 | Engine's not-evaluable message never shown; fixed text would be wrong for a cancelled case | Verdict shows the engine message + its owner ("Waiting on Administration"), then a per-status explanation (cancelled shows its reason) | `p3b-render`: every reason's words and owner appear in rendered HTML, for every case |
| 4 | Requested case counted in "Waiting on Administration" while its row said "Not started by any department" | One rule, `actionableTasks()` in `mock/api.ts`, feeds both the work queues and the "Waiting on" column/tab | `p3b-ui-model`: waiting tab == cases in my queue, for all four roles |
| 5 | "No due time" tasks sorted before dated ones (`"~"` sorts before digits in `localeCompare`) | Explicit comparator: overdue, then by due time, undated last | `p3b-ui-model`: due-time order, for all four roles |
| 1 | Demo identity failed open to the discharge desk; case read had no role check | `getDemoViewerId()` returns `null` for no/unknown cookie; staff layout then shows only a "Who is signing in?" picker (`docs/screens/p3b/signin-light.png`). `getCaseViewMock` and `getDashboardMock` take a required viewer and gate on `decide(principal, "case.read")` from `src/lib/auth/permissions.ts`, plus staff-only (patient view is P5). Identity is checked before existence, so signed-out users can't probe case ids | `p3b-ui-model`: "deny by default": null/""/unknown/non-staff → `forbidden` on case and dashboard; all four staff roles allowed |
| 6 | Requested case's "tasks closed" line said "Waiting on Administration" | Falls back to the owners of the open tasks that requirement covers (policy data) | `p3b-ui-model`: requested case's tasks line waits on Nursing and Billing |

Both new guards for bugs 2 and 5 were mutation-checked: putting the old code back makes them fail.

**Nits fixed:**
- Unknown case is a real **404** (`case/[id]/not-found.tsx`).
- The bill shows "Credit due to the patient" instead of hiding a credit.
- The header chip reads "Demo clock 11:00 IST" with a neutral dot, so it no longer looks live.
- Unused icons were removed.
- The "patient can't load the dashboard" test was renamed to what it really checks (unknown or non-staff id).

**Still open, needs the merge:**
- Bug 1 is fixed in the mock (above). At merge, swap `getDemoViewerId`/`switchDemoUser` for `getCurrentUser`/`signInAs` and keep the same deny-by-default behaviour. `PEOPLE` has no patient, so the patient-role branch of `decide` is covered by feat/api's permission tests, not here [OBSERVED].
- `motion`, Toaster and the copied primitives are unused until P3.6/P4.

**Shared-file change:** `vitest.config.ts` gained `oxc: { jsx: { runtime: "automatic" } }`. tsconfig keeps `jsx: preserve` for Next, so without it no test can render a component. Keep it at merge.

## Revision 3 (1 Dec): wired to the real reads and session
The mocks are gone from the app. [OBSERVED] in code and in the running app on a seeded DB.
- **New staff reads in `src/server/views.ts`:** `getCaseView` and `getDashboard`. feat/api never added them, so they were written here in the same style: framework-free core, `runRead(..., "case.read")`, `ActionResult`. They are exposed as `getCaseViewAction` and `getDashboardAction` in `src/server/actions.ts`.
- **Shared logic moved to `src/server/`:**
  - `view-model.ts` (pure): work queue, overview tabs, delays, overdue.
  - `view-types.ts`: the read shapes, formerly `mock/contract.ts`. `ActionResult` is now re-exported from `result.ts`.
- **Identity:** `getCurrentUser` / `signInAs` (cookie `cf_uid`), with a new `signInAsAction` form action. The old `cf_demo_uid` cookie is ignored.
- **Deny by default is kept:**
  - Nobody signed in, a patient login, the system actor, or a deactivated user sees only "Who is signing in?". The sign-in list is staff only.
  - Reads check identity before loading the case, so signed out, `CF-NOPE` is `forbidden`, not `not_found`.
- **Clock:** "now" is the real server clock (the chip reads "As of HH:MM IST"). The seeded due times (10:30Z) are Q-18 placeholders, so after 16:00 IST every CF-DEMO-001 task shows as overdue.
- **Seed is one case:** the real dashboard shows only CF-DEMO-001 (requested, no documents). The five engine-replayed cases now live in `src/components/case/__tests__/fixtures/` and drive the UI and render tests through the same `buildDashboard`.
- **Not stored yet:** `missingFields` on document versions is always `[]` until P4 AI drafting records it.
- **Tests:** `src/server/__tests__/p3b-views.test.ts` (FR-01, FR-08, FR-13, AC-09.4, Sc-H) runs against a seeded DB. 166/166 pass; tsc clean.
- **Screens:** `docs/screens/p3b/real-*.png`. The older `p3b/*.png` screenshots show fixture data.
- **Also:** `data/*.db` is added to `.gitignore`. The local demo DB was untracked in every checkout.
- **Empty state:** the Documents section says nothing has been drafted yet when a case has no documents.
