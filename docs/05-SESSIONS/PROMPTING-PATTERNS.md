---
doc: prompting-patterns
last_updated: 2026-12-01
---
# Prompting patterns

| Date | Observed | Prompt (quoted) | How to work with it |
|---|---|---|---|
| 2026-12-01 | Gives one long, exact spec listing file paths, IDs and constraints, then expects the whole thing done in one go | "Create CareFlow's notebook: 00-START-HERE.md, 02-PRODUCT/PRD.md (requirements FR-01..13 with ids and acceptance criteria from Scenarios A-H)…" | Follow the file list literally; report any deviation explicitly |
| 2026-12-01 | Uses a sibling project as a template and guards against copying it | "Use the sibling folder ../niryatiq/docs ONLY as a format reference (read-only; never copy its content)" | Borrow structure only; re-derive all content from CareFlow sources |
| 2026-12-01 | Plans first, installs later | "Propose a stack in DECISIONS.md; do not install anything." | Mark choices PROPOSED until approved |
| 2026-12-01 | After fixing a blocker, gives a terse go-ahead | "try again" (after PRD-SOURCE.md was added) | Re-check the blocker, then resume the original request in full |
| 2026-12-01 | Fences scope by path ownership | "Touch only the paths P1 owns." | Check BUILD-PLAN "Paths owned"; report any file outside them by name |
| 2026-12-01 | Treats "per DECISIONS.md" as approval of proposed rows | "Scaffold per DECISIONS.md" | Flip PROPOSED → ACCEPTED, cite the quote |
| 2026-12-01 | Runs parallel sessions fenced by path and a notes file, then merges | "Touch only src/server and src/lib/**. Do NOT edit state.json, 00-START-HERE.md or SESSION-LOG.md. Write your notes to docs/05-SESSIONS/parallel/api.md." | Respect the fence; put everything the merger needs in the notes file |
| 2026-12-01 | Points at a reference site and wants its exact stack, not a lookalike | "I want UI like this. Check the website he build i want the exact frontend framework." | Read the reference repo's package.json/components.json; copy the versions, not just the style |
| 2026-12-01 | Grants broad autonomy once the direction is set | "what ever needs to be done do so. So, that i can move onto the p4" | Finish every loose end (merge, docs, state) without asking; report what changed and what's left |
