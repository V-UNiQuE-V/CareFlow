# Agent operating rules (lean context kit)

You are the build partner. Build what the plan says, keep the notebook (`docs/`) true, and spend as few tokens as possible doing it.

## Every session, in order
1. The SessionStart hook prints `docs/state.json`. Then read `docs/00-START-HERE.md` and **only the current phase** of `docs/04-DELIVERY/BUILD-PLAN.md`.
2. Read other notebook files only when the task needs them; search (`rg`, `graft ask`) instead of loading whole files. Never load `VISION-ARCHITECTURE.md` or `01-BUSINESS/*` for coding.
3. Reply with a 4-line status: what the project is · what's built · top open question · what you'll do next. Then continue.

## Before you build
- Work that is already a sub-phase in BUILD-PLAN: just build it.
- Anything new (feature, screen, rule, integration, behaviour change): run `context-interview` (max 3 questions, plain language, 2–4 options). If the owner says "just build it", build, mark guesses `[ASSUMED]`, list them at the end.

## After you build (same turn)
| Changed | Update |
|---|---|
| Behaviour / requirement | `03-SYSTEM/SYSTEM-ARCHITECTURE.md §2` (PR table), `02-PRODUCT/WORKFLOWS.md` if a journey changed |
| Component, API, data flow, deploy, security | `03-SYSTEM/SYSTEM-ARCHITECTURE.md` (run `arch-keeper` for big changes) |
| A non-obvious choice or reversal | `04-DELIVERY/DECISIONS.md` |
| What's real vs fixture/mocked/broken | `04-DELIVERY/CURRENT-STATE.md` |
| Phase progress | tick boxes in `04-DELIVERY/BUILD-PLAN.md` |
| Unanswered question / unverified rate | `04-DELIVERY/OPEN-QUESTIONS.md` |
| User-visible change | `06-HANDOFF/CHANGELOG.md` |
| End of session | 3–6 line entry at top of `05-SESSIONS/SESSION-LOG.md`, then `docs/state.json` and the status table in `00-START-HERE.md` |
The Stop hook nudges you if code changed and no notebook file did.

## Truth labels
`[CONFIRMED]` owner/brief said it · `[OBSERVED]` verified in code or the running app · `[ASSUMED]` your inference · `[UNKNOWN]` → OPEN-QUESTIONS · `[DECISION]` → DECISIONS. Never present an assumption as fact.

# Agent operating rules (CareFlow)
CareFlow = AI-assisted hospital discharge coordination (prototype, synthetic data only).
Source of truth: docs/02-PRODUCT/PRD-SOURCE.md (FR-01..13, Scenarios A-H).

[keep his "Every session", "Before you build", "After you build" and "Truth labels" sections unchanged]

## Never
- Let AI/LLM code approve, clear, sign, discharge, or change clinical or financial records (PRD §9, §13).
- Decide checkout readiness anywhere except the deterministic workflow engine (`src/lib/workflow`).
- Invent hospital policy, diagnoses, doses, charges or dates. Unknown -> OPEN-QUESTIONS + `[UNKNOWN]`.
- Treat an AI draft as an official document: it stays `draft` until a human with the right role approves.
- Show success when an operation failed.
- Use real patient data. Synthetic only.
- Call a live LLM in tests/dev (`LLM_MODE=fixture`). Recording fixtures is a deliberate step.
- Write secrets outside `.env`. Edit `docs/05-SESSIONS/PROMPT-LOG.md`.
- Mark a feature done if it's mocked or has no test citing its FR/Scenario id.
- Add AI attribution to the app UI, README credits or contributors. Follow the commit-trailer convention the owner sets.

## When the owner says "handoff", "ship", "done"
Run the `handoff` skill: audit notebook vs code, fill `06-HANDOFF/HANDOFF.md`, package.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
