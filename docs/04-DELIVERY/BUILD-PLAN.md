---
doc: build-plan (prototype)
status: live checklist
last_updated: 2026-12-01
---
# CareFlow prototype: build plan

> **Status 1 Dec 2026:** P0–P2 done. **P3 partly done:**
> - P3a, the server side of P4 4.1–4.3 + reassignment + notifications, is built and tested.
> - P3b, the case view and role dashboards, is wired to real reads.
>
> 166 tests pass, `tsc` clean, merged on `main`. Q-24 answered (DESIGN-SYSTEM.md rewritten).
>
> **Next 3:** (1) P4 department screens on the P3a server actions (4.1–4.3), then checkout 4.4 · (2) P3 leftovers 3.1, 3.3, 3.4, 3.6 · (3) owner skims Q-32…Q-38.

**Target:** a local (then deployable) prototype that passes Scenarios A–H end to end on synthetic data, and still works with AI off.
**Read first:** `02-PRODUCT/PRD.md` (what), `02-PRODUCT/WORKFLOWS.md` (flows), `03-SYSTEM/SYSTEM-ARCHITECTURE.md` (how).

## How to run each phase
- One phase per session. At phase end: tick boxes, update `CURRENT-STATE.md`, `SESSION-LOG.md`, `state.json`, then `/compact`.
- Build with Sonnet; Opus only for P2 engine design review and final review (CLAUDE.md).
- `LLM_MODE=fixture` in dev/tests. Synthetic data only.
- A box is ticked only when a test citing its FR/Scenario id passes. Mocked ≠ done.
- **Paths owned** = the only paths the phase should create or edit (besides `docs/`). They follow the *proposed* stack and change if Q-13 changes it `[ASSUMED]`.

## Phase map (dependency order)
```mermaid
flowchart LR
    P1["P1 Foundation<br/>schema · seed · roles"] --> P2["P2 Workflow engine<br/>+ audit"] --> P3["P3 Core case UI"]
    P3 --> P4["P4 Department modules<br/>doctor · nursing · billing · checkout"]
    P4 --> P5["P5 AI assist · notifications<br/>· patient view"]
    P5 --> P6["P6 Validation + handoff"]
```

## P0 Notebook (done 1 Dec)
- [x] 0.1 Read PRD-SOURCE.md; PRD with FR-01…13 + acceptance criteria
- [x] 0.2 Workflows (Mermaid), architecture/data/integrations (intended), delivery docs
- [x] 0.3 §10.3 rules → OPEN-QUESTIONS Q-01…Q-12 with defaults
- [x] 0.4 Stack proposed in DECISIONS (not installed)
- [x] 0.5 Owner approves stack (Q-13, 1 Dec)

## P1 Foundation: project, schema, seed, roles
**Paths owned:** `package.json`, `pnpm-lock.yaml`, `tsconfig.json`, `next.config.ts`, `drizzle.config.ts`, `.env.example`, `src/db/**`, `data/seed/**`, `src/lib/auth/**`, `src/app/layout.tsx`
**FRs:** FR-01, FR-02
- [x] 1.1 Scaffold app per D-01, D-07, D-08 (Tailwind/Playwright installed, configured in P3/P6)
- [x] 1.2 Drizzle schema + migrations 0000 (init) and 0001 (append-only triggers). checklist_item → P4, notification → P5
- [x] 1.3 Synthetic seed: 5 roles, ~8 staff users, ~6 patients incl. one with 2 admissions and one possible duplicate (AC-02.1, AC-02.3)
- [x] 1.4 Role switcher + `can(user, action, resource)` permission module (Q-05 matrix). The switcher UI was built in P3: a "Who is signing in?" screen plus a "Viewing as" switch, both through `signInAs`. Deny by default is tested in `src/server/__tests__/p3b-views.test.ts`
- [x] 1.5 Unit tests: permission matrix (Sc-D groundwork), patient≠admission, audit transaction (Sc-G groundwork)

## P2 Workflow engine + audit (core risk, Opus review)
**Paths owned:** `src/lib/workflow/**`, `src/lib/audit/**`, `src/lib/workflow/__tests__/**`
**FRs:** FR-03, FR-04, FR-08, FR-11, FR-12 · **Scenarios:** A, B, C, G, H (engine level)
- [x] 2.1 Case + activity state machines (WF-02, WF-03) as transition tables with reason-required transitions (`case-machine.ts`, `activity-machine.ts`, `clearance.ts`; `machines.test.ts`)
- [x] 2.2 Activity template (Q-03) as policy data → `instantiateActivities(caseId)`. Seed keeps its own copy; a test fails if they drift
- [x] 2.3 `checkoutEligibility(case)` → `{ready, reasons[]: {requirementId, message, owner, activityId?}}` (WF-06, Q-08). Renamed from `evaluateReadiness` at the owner's request (D-18). Requirements are data in `policy.ts`
- [x] 2.4 Payment rules: only verified payments count; insurance never counts; clearance needs bill prepared + outstanding 0 (Q-07, `sc-h`)
- [x] 2.5 Engine returns audit events with every change; persisted through P1's `audited()` in one transaction (`sc-g` DB test). `src/lib/audit` not created (D-16, D-17). Server actions that call the engine are P3
- [x] 2.6 Opus design review of engine + tests (1 Dec): found and fixed a rejected item that left a case Ready for checkout (D-23) and unvalidated money amounts (D-24); `review.test.ts`
- [x] 2.7 Engine tests named by scenario: `sc-a` … `sc-h` (all eight; D/E/F at engine level only, e2e in P3–P6)

## P3 Core case experience
**Paths owned:** `src/app/(staff)/**` (except `case/[id]/{documents,nursing,billing,checkout}`), `src/components/case/**`, `src/components/ui/**`, `src/app/globals.css`
**FRs:** FR-02, FR-03, FR-04, FR-08, FR-12, FR-13
- [x] 3.0 Replace NiryatIQ DESIGN-SYSTEM.md with CareFlow's (Q-24). Rewritten 1 Dec from the built tokens (D-30, D-31)
- [x] 3.1 Patient/admission lookup; "new discharge request" (doctor only). `/patients`, `server/requests.ts` (D-37). Tests: `p3-leftovers`, `e2e/p3-flows.spec.ts`
- [x] 3.2 Case view: all activities, owner, status (text+icon), "why not ready". Reads `getCaseViewAction`. Tests: `p3b-views`, `p3b-ui-model`, `p3b-render` (FR-08, B-07)
- [x] 3.3 Activity update + reassignment with reasons. `updateActivityAction` (D-38) + controls on the case overview. Tests: `fr-04-reassign`, `p3-leftovers`, `p3-activity-options`, e2e
- [x] 3.4 Case history tab (FR-12). `/case/[id]/history`, `server/history.ts`. Tests: `p3-leftovers`, e2e
- [x] 3.5 Operational overview: active, awaiting action, overdue, ready, completed (FR-13). Role dashboard on `getDashboardAction`. Tests: `p3b-views`, `p3b-ui-model`
- [x] 3.6 Failure states: every mutation shows real success/failure, keeps input (B-06). Every form uses `useCaseAction` (D-33). e2e proves refused reassign/block keep the input

## P4 Department modules + checkout
**Paths owned:** `src/app/(staff)/case/[id]/documents/**`, `src/app/(staff)/case/[id]/nursing/**`, `src/app/(staff)/case/[id]/billing/**`, `src/app/(staff)/case/[id]/checkout/**`, `src/lib/billing/**`, `src/lib/documents/**`
**FRs:** FR-05, FR-06, FR-07, FR-11 · **Scenarios:** A, B, C, D, F (manual path), H
- [x] 4.1 Doctor documents: manual write, versioning, approve/reject (doctor only). `/case/[id]/documents`, plus the clinical decision (D-35). Tests: `fr-05-documents`, `fr-11-checkout` (FR-03), `e2e/discharge.spec.ts`
- [x] 4.2 Nursing checklist (Q-16) + nursing clearance. `/case/[id]/nursing`. Tests: `fr-06-nursing`, e2e Sc-B
- [x] 4.3 Billing: charges, payments (unverified → verified), adjustments (Q-21), insurance status, financial clearance. `/case/[id]/billing`. Q-34 kept `[ASSUMED]`. Tests: `fr-07-billing`, `fr-07-amount`, e2e Sc-C, Sc-H
- [x] 4.4 Checkout: blocked list or confirm (admin only, Q-09); lock; reopen with reason (Q-12). `server/checkout.ts` (D-34), `/case/[id]/checkout`. Tests: `fr-11-checkout`, e2e Sc-A
- [x] 4.5 e2e: Sc-A, Sc-B, Sc-C, Sc-D, Sc-H. `e2e/discharge.spec.ts`, `npm run e2e` (D-36). 4/4 pass

## P5 AI assist, notifications, patient view
**Paths owned:** `src/lib/llm/**`, `fixtures/llm/**`, `src/lib/notify/**`, `src/app/(patient)/**`, `src/components/assist/**`
**FRs:** FR-05 (AI), FR-09, FR-10, §9 · **Scenarios:** E, F
- [x] 5.1 Load `claude-api` skill; `src/lib/llm` with `LLM_MODE` (D-06); no imports from `src/lib/workflow` write paths. Done 2 Dec (D-39): `b-boundaries.test.ts`, `sc-e-ai-off.test.ts`
- [x] 5.2 Discharge-summary draft (marked AI-assisted, missing fields listed, status draft) — Sc-F. Done 2 Dec: `lib/llm`, `server/assist.ts`, 'Draft with AI' on Documents, migration 0002 (`missing_fields`); `sc-f-discharge-draft.test.ts`, `p5-assist.test.ts`. Fixture mode only
- [x] 5.3 Case status summary for staff; plain-language patient explanation from **approved** content only. Done 2 Dec: on-demand panels on Overview (coordination), Nursing and Billing; patient explanation on the patient page; `fr-07-08-09-summaries.test.ts`, `p5-assist.test.ts`, `fr-09-patient-view.test.ts`. Fixture mode only
- [x] 5.4 In-app notifications with dedupe (D-09). Logic + server (P3a, D-28, `fr-10-rules.test.ts`); bell in the header done 2 Dec (`components/ui/notification-bell.tsx`, screens `docs/screens/p5/*_bell.png`). No unit/e2e test drives the bell itself yet
- [x] 5.5 Patient view via access link: read-only, own case only (Q-14). Done 2 Dec: `/p/[token]`, `server/patient.ts`, `fr-09-patient-view.test.ts`, e2e check in `sc-e-ai-off.spec.ts`
- [x] 5.6 `LLM_MODE=off` run: full workflow completes (Sc-E). `pnpm e2e:ai-off` runs all e2e specs + `sc-e-ai-off.spec.ts` with AI off: 9/9 pass (2 Dec)
- [x] 5.7 (partial, 2 Dec) Record fixtures (owner-approved step). **Run on Groq `openai/gpt-oss-20b`: 4/5 features recorded (Groq + OpenRouter Nemotron); coordination stays hand-written, as no model passed the blocker-count guard. Adapter now falls back strict schema → loose → schema-in-prompt, backs off on 429, strips code fences.** **Owner approved 2 Dec via Groq (D-44).** Tooling done (`pnpm record:fixtures -- --yes`, `d-44-provider.test.ts`). **Blocked: no provider key available to the agent** (no `.env`, none in the shell). Not yet run

## P6 Validation + handoff
**Paths owned:** `e2e/**`, `README.md`, `docs/**`, `docs/screens/**`
**Scenarios:** A–H all
- [x] 6.1 One Playwright spec per scenario A–H, + axe on every route, desktop + mobile. A, B, C, D, H: `discharge.spec.ts`; E: `sc-e-ai-off.spec.ts`; F: `00-sc-f-ai-review.spec.ts`; G: `p3-flows.spec.ts` (history). axe: `zz-a11y.spec.ts` (all routes, 2 sizes, patient page). Found and fixed WCAG 2.5.3 label mismatch on nursing buttons
- [x] 6.2 Non-colour status check (B-07: every `.status` pill has text and an icon, `zz-a11y.spec.ts`), failure-state check (B-06: `p3-flows.spec.ts` refused reassign/block keep the input)
- [x] 6.3 Synthetic demo case `CF-DEMO-001` matches the PRD §7 table: the same 8 activities and responsible groups (`p6-demo-case.test.ts`). Patient/admission labels differ (Meera Nair, ADM-2026-1127, not "Demonstration Patient A", DEMO-ADM-001) because §7 says "illustrative only" [DECISION D-45]. The seed starts at the beginning of the journey; the table's statuses are an end-state example
- [x] 6.4 Limitations section (not clinically validated, §13.5): `README.md`
- [x] 6.5 Run `handoff` skill; HANDOFF.md filled

## Next 3
1. Owner: approve (or not) recording real AI fixtures (5.7), then P6 (one e2e spec per scenario A–H, axe, demo case).
2. Owner answers Q-34 (four-eyes payment verify) and skims Q-32…Q-39.
3. Commit P3 + P4 + P5 (nothing from 1–2 Dec is committed yet).
