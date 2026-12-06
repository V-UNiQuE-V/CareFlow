| **Answered 1 Dec from PRD §10.4** ("complete or validly marked not applicable"): a valid N/A of the activity satisfies its requirement (instructions, nursing clearance) || **Answered 1 Dec from PRD §10.3 #6** (N/A needs reason + authorization, not an assignee): N/A allowed from Not started || **Answered 1 Dec from PRD §12** ("financial and clearance information must remain consistent"): a granted financial clearance stops counting while money is outstanding || **Answered 1 Dec from PRD §10.1** (Ready = mandatory requirements satisfied): default confirmed || **Answered 1 Dec from PRD §10.1** (Cancelled needs only a recorded reason; only a completed discharge is protected, FR-11): Ready → Cancelled allowed with reason |---
doc: open-questions
last_updated: 2026-12-01
---
# Open questions

Each `[ASSUMED]` row has a **default the prototype will build to** until the owner or a hospital stakeholder answers. Change the default here first, then in code.

## A. PRD §10.3 business rules that need stakeholder approval
All 12 rules come from PRD §10.3 `[CONFIRMED]`. The PRD does not define them precisely; the defaults are ours.

| ID | §10.3 rule | Gap | Default `[ASSUMED]` | Status |
|---|---|---|---|---|
| Q-01 | #1 Request must relate to a valid admission | What counts as "valid"? | Admission exists, status `admitted`, belongs to the patient, and has **no other open discharge case**. | Open |
| Q-02 | #2 Clinical decision recorded by authorized doctor | Which doctors? | The admission's **attending doctor**, or any doctor in the same department. | Open |
| Q-03 | #3 Required activities identifiable per case | Which activities? | Fixed template of 8 from PRD §7 illustrative case: clinical decision, discharge document, nursing checklist, nursing clearance, bill preparation, payment reconciliation, patient instructions, final checkout. Same template for every case. | Open |
| Q-04 | #4 Accountable person or department per activity | Person or queue? | Each activity is owned by a **department queue**; a named person is optional. Clinical items → attending doctor by name. | Open |
| Q-05 | #5 Only authorized users complete/approve | The role → action matrix | Doctor: clinical decision, documents, instructions. Nurse: checklist items, nursing clearance. Billing: charges, payment verification, financial clearance. Admin: reassign, cancel, reopen, **final checkout**, user management. Patient: read-only. | Open |
| Q-06 | #6 Not-applicable needs reason + authorization | Who may mark N/A? | Owning role may mark an ordinary activity N/A with a mandatory reason. Clinical decision, discharge document and final checkout **can never** be N/A. Nursing/financial clearance N/A only by **admin** with reason. | Open |
| Q-07 | #7 Financial clearance on verified info + authorized approval | What is "verified" and when is clearance allowed? | Payment is verified only when a billing user records a reference and marks it verified. Clearance allowed when **outstanding balance = 0** from verified payments + approved adjustments. Insurance status never counts as payment. | Open |
| Q-08 | #8 Checkout must satisfy hospital-defined mandatory requirements | The mandatory set | PRD §10.4 example: clinical decision recorded, discharge document approved, nursing clearance, financial clearance, patient instructions approved, and **no Blocked activity**. | Open |
| Q-09 | #9 Final discharge confirmed by authorized person | Which role? | **Hospital administrator** role (acting as discharge desk). Not the doctor, never the system. | Open |
| Q-10 | #10 Important status changes traceable | Which events, how long kept? | Append-only audit log of every FR-12 event; retained indefinitely in the prototype (no deletion path). | Open |
| Q-11 | #11 AI content is not proof of approval/completion | How enforced? | AI output is stored only as a `draft` document/message with `source=ai`; AI code has **no write path** to activity status, clearances, payments or case status. | Open |
| Q-12 | #12 Exceptions and overrides follow hospital authority | Which overrides exist? | Only three: (a) N/A with reason per Q-06, (b) admin reassignment, (c) admin **reopen** of a discharged case with reason. **No override** that bypasses a mandatory checkout requirement. | Open |

## B. Other open questions
| ID | Question | Why it matters | Default `[ASSUMED]` | Status |
|---|---|---|---|---|
| Q-13 | Approve the proposed stack (D-01…D-07)? | Nothing can be installed until approved | See `DECISIONS.md` | **Answered 1 Dec**: owner said "Scaffold per DECISIONS.md" |
| Q-14 | How is a patient/attendant identified before seeing their case? (PRD §5.5, FR-09) | Privacy | Prototype: unguessable synthetic access link per case; no real identity check. | Open |
| Q-15 | Include extra roles (records, pharmacy, insurance, discharge coordinator)? (§5.6) | Scope | No. Five roles only. | Open |
| Q-16 | Content of the nursing checklist (§5.3, FR-06) | Nurses' screen | 6 generic synthetic items (e.g. IV line removed, vitals recorded, medicines explained, belongings returned, instructions explained, follow-up explained), labelled "demo checklist — not hospital-approved". | Open |
| Q-17 | Notification channel (FR-10) | Integrations | In-app notifications only. | Open |
| Q-18 | Due-time targets per activity (for "overdue", FR-13) | Ops overview | 4 h per activity from assignment; configurable per template item. | Open |
| Q-19 | Are the suggested case/activity status labels (§10.1–10.2) acceptable to users? | UI copy | Use them as written. | Open |
| Q-20 | Discharge document content / sections (§14 dependencies) | Doctor screen, AI prompt | Synthetic template: diagnosis, procedures, condition at discharge, medicines, follow-up, warning signs — each "missing" if not supplied. | Open |
| Q-21 | Can billing adjustments (discounts/write-offs) be recorded at all in v1? (§5.4) | Billing scope | Yes, recorded by billing with reason; no approval workflow; AI never proposes them. | Open |
| Q-22 | Which AI provider, and is sending synthetic data to it acceptable? (§9.6) | Integration + privacy | Anthropic API, synthetic data only, `LLM_MODE=fixture` by default. | Open |
| Q-23 | Performance / availability targets (§12) | Testing | None for prototype; page interactions feel < 400 ms locally. | Open |
| Q-24 | Who owns `docs/03-SYSTEM/DESIGN-SYSTEM.md`? It currently holds **NiryatIQ's** design system. | Any UI work reads §0–§1 as hard rules | Treat as placeholder; rewrite for CareFlow before P3 UI work. | **Answered 1 Dec**: owner wants NiryatIQ's framework and look ("I want UI like this"). DESIGN-SYSTEM.md rewritten for CareFlow (D-30) |
| Q-25 | What happens when two staff edit the same activity at once? (not in PRD) | Data consistency (§12 Reliability) | Version check: the second save is refused with "changed by X, reload". | Open |
| Q-26 | Which patient fields must be present for a record to count as complete? (FR-02 AC-02.3) | "Incomplete" flag | full name, date of birth and sex [ASSUMED] (`src/db/queries/patients.ts`) | Open |
| Q-27 | Can a case that is already Ready for checkout be cancelled? (WF-02 has no such arrow; P2) | Cancel button availability | No: the case must regress first (engine refuses) [ASSUMED] | Open |
| Q-28 | After an admin reopens a discharged case, the engine re-derives status; if every requirement is still met the case goes straight back to Ready for checkout. Acceptable? (P2) | Reopen flow | Yes: it regresses as soon as the corrected item is reopened [ASSUMED] | Open |
| Q-29 | If a charge is added after financial clearance, should readiness drop automatically? (P2) | Checkout safety | No by default (Q-08 set); billing must revoke clearance. A `balance_settled` requirement exists and can be switched on as data [ASSUMED] | Open |
| Q-30 | Can an activity be marked N/A before anyone is assigned? (WF-03 shows N/A only from Assigned; P2) | N/A flow | No: assign first, then N/A [ASSUMED] | Open |
| Q-31 | Q-06 lets clinical staff mark the *patient instructions* activity N/A, but Q-08 requires approved patient instructions for checkout. Which wins? (P2 review) | A case could get stuck after an N/A | Q-08 wins: checkout still needs approved instructions (engine fails closed). Same for the nursing-clearance activity vs the clearance record (D-21) [ASSUMED] | Open |

## C. Raised in P3 (1 Dec)
| ID | Question | Why it matters | Default `[ASSUMED]` | Status |
|---|---|---|---|---|
| Q-32 | Does correcting an already-recorded nursing checklist item need a reason? (AC-06.4 says only "traceable") | Nursing screen | Yes, a reason is required | Open |
| Q-33 | Reassignment rules | Admin screen | A reason is needed when replacing a named assignee; a first assignment from the queue needs none. The assignee must be an active staff member of the owning department | Open |
| Q-34 | Billing authority | Money safety | `[ASSUMED]`, kept in the P4 billing page: any billing user may verify a payment, **including the one who recorded it** (no four-eyes rule in the PRD; **worth asking the hospital**). "Bill prepared" needs at least one charge. Granting financial clearance completes payment reconciliation. Clearances are revoked by the role that grants them, with a reason | Open |
| Q-35 | Who gets which notification? (FR-10) | Noise vs missed work | Assigned → assignee. Blocked/rejected → admins + assignee. Ready → admins. On hold → admins + requesting doctor. Draft saved → requesting doctor. Draft rejected → its author. Clearance changes → admins. Unverified payment → billing. Discharged → requesting doctor. Never yourself. No patient feed in v1 | Open |
| Q-36 | AC-05.5: may a doctor approve a draft that still lists missing fields? | Sc-F | Not blocked yet (the missing-field marker format comes with P5 AI drafting). Revisit in P5 | Open |
| Q-37 | Should staff see overdue counts for *other* departments? (FR-13 says "authorized users") | Dashboard | Yes, every staff role sees all departments' delays | Open |
| Q-38 | Who owns a newly requested case before any department starts? | "Waiting on" wording | The engine attributes "Case is requested" to Administration; the dashboard lists the departments with open tasks | Open |
| Q-39 | When a discharged case is reopened, does the admission go back to active? | Bed / census reports | `[ASSUMED]` Yes: reopen clears the case's discharge stamp and sets the admission to active; the audit log keeps the earlier discharge (D-34) | Open |
| Q-40 | Is the AI claim-guard phrase list enough, or should the hospital review/extend it (other languages, more phrasings)? (`src/lib/llm/guards.ts`) | AI safety (B-01…B-03) | `[ASSUMED]` English phrase list + negation check; a rejected draft falls back to manual | Open |
| Q-41 | What may the patient/attendant see: bill amounts, why a step is waiting, who is responsible? (FR-09 lists progress, approved documents and instructions) | Privacy, patient trust | `[ASSUMED]` steps + approved documents + approver name only; no money or reasons | Open |
| Q-42 | When a doctor edits an AI draft, is the result still "AI-assisted" on the official document? | Medico-legal labelling (AC-05.2) | `[ASSUMED]` the doctor's revision is `manual`; the AI version stays in history (D-41) | Open |
| Q-43 | May a doctor approve a document that still contains `[missing]` markers? | Safety of official documents | `[ASSUMED]` yes (the doctor is responsible); the draft screen lists the gaps next to Approve. No block built | Open |
| Q-44 | Is sending synthetic demo data to Groq / OpenRouter (not only Anthropic) acceptable for recording and demos? (§9.6, B-08, Q-22) | Privacy | `[ASSUMED]` yes, synthetic data only; real data never | Open |
| Q-45 | Voice typing: is browser speech recognition acceptable for a hospital (audio may go to the browser vendor)? Which languages besides English (India)? | `[ASSUMED]` acceptable for the synthetic prototype; English (India) only | owner / hospital |

Counts (1 Dec, end of P4): 32 open · 32 with an `[ASSUMED]` default · Q-13, Q-24, Q-27…Q-31 answered.
