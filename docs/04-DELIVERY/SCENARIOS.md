---
doc: scenarios
last_updated: 2026-12-01
---
# Scenarios

## 1. Acceptance scenarios (PRD §16) `[CONFIRMED]`
| ID | Given / When | Then | FRs | Proof (planned) | Passing |
|---|---|---|---|---|---|
| Sc-A | Valid admission; doctor initiates; all activities + clearances complete; authorized person confirms | Case shows **Discharged**, locked, history complete | FR-03, 04, 11 | engine `sc-a` + `e2e/sc-a` | Yes: `e2e/discharge.spec.ts` (P4) |
| Sc-B | Nursing clearance mandatory but missing | Checkout prevented; "Nursing clearance missing — owner: Nursing" shown | FR-06, 08, 11 | engine `sc-b` + e2e | Yes: `e2e/discharge.spec.ts` (P4) |
| Sc-C | Financial clearance mandatory but missing | Case not shown as Ready for checkout; reason shown | FR-07, 08, 11 | engine `sc-c` + e2e | Yes: `e2e/discharge.spec.ts` (P4) |
| Sc-D | Nurse/billing/patient tries to approve a clinical item; doctor/nurse tries to verify payment or grant financial clearance | Refused server-side, nothing changes, plain message, attempt logged | FR-01, 05, 07 | `permissions.test` + e2e | Yes: `e2e/discharge.spec.ts` (P4) |
| Sc-E | AI unavailable (`LLM_MODE=off` or provider error) | All manual activities and checkout still complete | FR-08, B-05 | e2e under `off` | No |
| Sc-F | Doctor requests AI draft | Draft marked AI-assisted, status draft, not visible to patient until doctor approves | FR-05 | unit + e2e | No |
| Sc-G | Task reassigned / completed / changed | History shows actor + time for each | FR-04, 12 | engine `sc-g` + e2e | No |
| Sc-H | Payment entered but not verifiable | Not counted as received; financial clearance not allowed on that basis | FR-07 | engine `sc-h` + e2e | Yes: `e2e/discharge.spec.ts` (P4) |

Engine-level tests for all eight exist and pass (1 Dec, P2: `src/lib/workflow/__tests__/sc-*.test.ts`). **Passing** stays No until the e2e proof exists.

## 2. What-if (PRD §15 exceptions, §18 risks)
| If | Then |
|---|---|
| AI provider down or key missing | Manual forms stay usable; "assist unavailable" banner (Sc-E) |
| AI draft invents a dose or date | Prompt forbids; output lists missing fields; doctor must approve; patient never sees drafts (B-01, B-04) |
| Doctor approval missing | Clinical item stays Pending; case not ready |
| Nursing item cannot be done | Blocked + reason; case On hold; nursing + admin see it |
| Billing issue unresolved | Financial clearance stays Pending |
| Payment unverifiable | Not received; no clearance (Sc-H) |
| Staff member unavailable | Admin reassigns; logged (Sc-G) |
| Required info missing | Named; completion refused |
| User lacks permission | Refused; logged (Sc-D) |
| DB write fails | Rollback; error shown; input kept; never fake success (B-06) |
| Discharged case needs correction | Admin reopen with reason; full trace (Q-12) |
| Possible duplicate patient | Flagged for review, not merged |
| Two staff edit the same activity | Last write must not silently win: version check, second save refused (Q-25 `[ASSUMED]`) |
| Someone presents the demo as clinically validated | README + UI footer: "Prototype · synthetic data · not clinically validated" (§13.5) |
