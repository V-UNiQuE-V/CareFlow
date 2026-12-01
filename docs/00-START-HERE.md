---
doc: start-here
status: filled
last_updated: 2026-12-01
---

# CareFlow: start here
> **CareFlow:** AI-assisted hospital discharge coordination. One shared view per discharge case: what's done, what's pending, who owns it, and what still blocks checkout. Humans make every clinical and financial decision. Prototype, synthetic data only.

## Read in this order (read only what the task needs)
| File | Holds | Read when |
|---|---|---|
| `04-DELIVERY/BUILD-PLAN.md` | Phases P1–P6, checkboxes, paths owned | Every build session (current phase only) |
| `02-PRODUCT/PRD.md` | FR-01…FR-13 with acceptance criteria, hard boundaries B-01…B-08 | Before changing a feature |
| `02-PRODUCT/WORKFLOWS.md` | Discharge flow, status lifecycles, exceptions (Mermaid) | Before changing a journey |
| `03-SYSTEM/SYSTEM-ARCHITECTURE.md` | Intended modules, FR → module → test table | While building |
| `03-SYSTEM/DATA-MODEL.md` · `INTEGRATIONS.md` | Entities · external services | Schema / env work |
| `04-DELIVERY/OPEN-QUESTIONS.md` · `DECISIONS.md` | Unknowns + defaults · proposed stack | Start of session · before reversing anything |
| `04-DELIVERY/SCENARIOS.md` · `CURRENT-STATE.md` | Scenarios A–H + what-ifs · what's real | Testing · before a demo |
| `02-PRODUCT/PRD-SOURCE.md` | Original PRD v1.1 (authority) | When the build view is unclear |
| `03-SYSTEM/DESIGN-SYSTEM.md` | CareFlow UI direction, hard rules §1, tokens (NiryatIQ stack, D-30) | Before any UI change (§0–§1) |

## Current state
| | |
|---|---|
| Stage | P4 done: documents, nursing, billing and checkout screens on real server actions; e2e Sc-A/B/C/D/H pass (185 unit tests + 4 e2e, 1 Dec 2026) |
| Next | P3 leftovers (lookup/new request, activity update + reassignment UI, history tab), then P5 AI + patient view |
| Blocking questions | None blocking. Skim Q-32…Q-38 (P3 assumptions); Q-34 billing four-eyes worth asking the hospital |
| Open questions / assumptions | 32 / 32 |
| Live link | none (code: github.com/V-UNiQuE-V/CareFlow, `main`) |

## Hard rules
1. AI drafts and summarizes; it never approves, clears, signs, confirms payment or discharges (PRD B-01…B-03).
2. Checkout readiness is decided only by the deterministic engine in `src/lib/workflow`.
3. Requested ≠ ready for checkout ≠ discharged.
4. Unverified payment is never "received"; insurance status is never payment.
5. Everything works with AI off (`LLM_MODE=off`); dev/tests use `LLM_MODE=fixture`.
6. Never show success on failure. Every important change has actor + time in the audit log.
7. Synthetic data only. Unknown policy → OPEN-QUESTIONS, never invented.

## Truth labels
`[CONFIRMED]` from PRD-SOURCE or owner · `[OBSERVED]` seen in code/app · `[ASSUMED]` needs confirming · `[UNKNOWN]` open question · `[DECISION]` see DECISIONS.md
