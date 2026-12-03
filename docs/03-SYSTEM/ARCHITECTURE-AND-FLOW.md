# CareFlow: architecture and flow

> **Prototype, synthetic data only, not clinically validated.** This page describes the system as built on 3 Dec 2026, checked against the code. Part 1 is the technical view. Part 2 explains the same thing in plain words. The longer, requirement-by-requirement reference is [SYSTEM-ARCHITECTURE.md](SYSTEM-ARCHITECTURE.md).

**Contents:** [1. Architecture](#part-1--technical-architecture-and-flow) · [2. Simple explanation](#part-2--the-same-thing-in-simple-terms)

---

# Part 1 · Technical architecture and flow

## 1.1 The big picture

One Next.js 16 app (React 19, TypeScript) with a local SQLite database. There is no separate backend service: the browser talks to **server actions** that run in the same app.

```mermaid
flowchart TB
    subgraph Browser["Browser"]
        STAFF["Staff screens<br/>doctor · nurse · billing · discharge desk"]
        PAT["Patient page<br/>/p/private-token (read-only)"]
    end

    subgraph App["Next.js app (one process)"]
        direction TB
        ACT["Server actions<br/>src/server/actions.ts<br/>session user only, never a client-sent id"]
        RUN["runCaseAction<br/>src/server/run.ts"]
        PERM["Permissions<br/>src/lib/auth · can() deny by default"]
        ENG["Workflow engine<br/>src/lib/workflow<br/>pure, deterministic"]
        AUD["audited()<br/>src/db/audit.ts<br/>one transaction per change"]
        ASSIST["AI assist<br/>src/server/assist.ts · patient.ts"]
        LLM["AI layer<br/>src/lib/llm<br/>wrapper + guards, no DB access"]
        READ["Reads and view models<br/>views.ts · view-model.ts · history.ts · notifications.ts"]
    end

    DB[("SQLite<br/>Drizzle ORM<br/>data/careflow.db")]
    FIX["Fixtures<br/>fixtures/llm/*.json"]
    PROV["AI provider<br/>Anthropic · Groq · OpenRouter<br/>(record / live only)"]

    STAFF --> ACT
    STAFF --> READ
    PAT --> READ
    ACT --> RUN
    RUN --> PERM
    RUN --> ENG
    RUN --> AUD
    AUD --> DB
    READ --> DB
    ACT --> ASSIST
    ASSIST --> LLM
    LLM --> FIX
    LLM -.-> PROV
    ASSIST -->|"saves a DRAFT only"| AUD
```

**Three rules shape everything:**

1. **Only the engine decides readiness.** `src/lib/workflow` is pure code with no database and no AI. It answers "is this case ready for checkout, and if not, why?".
2. **Every change is checked, then recorded.** A server action must pass the permission check, go through the engine, and write an audit row in the same transaction. If any part fails, nothing is saved.
3. **AI can only write drafts.** `src/lib/llm` cannot touch the database. Only `src/server/assist.ts` saves its output, and always as `source='ai'`, `status='draft'`.

## 1.2 Layers and what lives where

| Layer | Folder | Job | Knows about |
|---|---|---|---|
| Screens | `src/app/(staff)/**`, `src/app/(patient)/p/[token]` | Pages and forms. Hide what a role may not do. | Server actions and view models |
| Components | `src/components/{case,assist,ui}` | Status pills (text + icon), controls, AI label, bell | Props only |
| Server actions | `src/server/actions.ts` | The only write entry points from the UI. Take the user from the session cookie, never from the browser | `run.ts`, core functions |
| Server core | `src/server/{documents,nursing,billing,checkout,activities,assignment,requests}.ts` | One function per business action | Engine, DB, audit |
| Run wrapper | `src/server/run.ts` | `can()` → `audited()` transaction → load case → change → reconcile status → save → audit rows → return a result with fresh eligibility | Everything below |
| Workflow engine | `src/lib/workflow/*` | State machines, mandatory-requirement list, payment rules, `checkoutEligibility` | Nothing external (pure) |
| Auth | `src/lib/auth/*` | Roles, `can()` matrix, session cookie `cf_uid` re-checked against the DB on every request | DB (users) |
| Domain helpers | `src/lib/{nursing,billing,notify}` | Checklist items, money parsing, who gets which notification | Pure |
| AI layer | `src/lib/llm/*` | Providers, prompts, zod schemas, claim and record guards, fixtures | No DB, no workflow writes |
| Data | `src/db/*` | Schema, migrations, append-only triggers, `audited()` | SQLite |
| Seed | `data/seed/*` | Synthetic staff, patients and the demo case `CF-DEMO-001` | DB |

## 1.3 Data model (what is stored)

```mermaid
erDiagram
    PATIENTS ||--o{ ADMISSIONS : "has many"
    ADMISSIONS ||--o{ DISCHARGE_CASES : "one open case at a time"
    DISCHARGE_CASES ||--o{ ACTIVITIES : "8 tasks"
    DISCHARGE_CASES ||--o{ CLEARANCES : "nursing, financial"
    DISCHARGE_CASES ||--o{ DOCUMENTS : "summary, instructions"
    DOCUMENTS ||--o{ DOCUMENT_VERSIONS : "draft, approved, rejected"
    DISCHARGE_CASES ||--o{ CHARGES : "bill lines"
    DISCHARGE_CASES ||--o{ PAYMENTS : "unverified until billing verifies"
    DISCHARGE_CASES ||--o{ ADJUSTMENTS : "with reason"
    DISCHARGE_CASES ||--o| INSURANCE_STATUS : "never counts as paid"
    USERS ||--o{ ACTIVITIES : "assigned to"
    DISCHARGE_CASES ||--o{ AUDIT_LOG : "every change"
    USERS ||--o{ AUDIT_LOG : "actor"
```

- A **patient** is not an **admission**: one patient can have several admissions, and a discharge case belongs to exactly one admission.
- `audit_log` is **append-only**: database triggers refuse edits and deletes.
- **Notifications are not stored separately.** They are derived from the audit log by rules in `src/lib/notify`, so they can never disagree with what really happened.
- `document_versions` keeps every version with its source (`manual` or `ai`), its status, the missing facts an AI draft listed, and the reviewer.

## 1.4 The life of a discharge case

```mermaid
stateDiagram-v2
    [*] --> requested: doctor creates request
    requested --> in_progress: first task starts (engine)
    in_progress --> on_hold: a task is blocked or rejected (engine)
    on_hold --> in_progress: problem resolved (engine)
    in_progress --> ready_for_checkout: engine finds nothing missing
    ready_for_checkout --> in_progress: something regresses (engine)
    ready_for_checkout --> discharged: discharge desk confirms (a person)
    discharged --> in_progress: admin reopens with a reason
    requested --> cancelled: with a reason
    in_progress --> cancelled: with a reason
    on_hold --> cancelled: with a reason
    ready_for_checkout --> cancelled: with a reason
    cancelled --> [*]
```

`on_hold` and `ready_for_checkout` are set **only by the engine**, one table-checked step at a time. `discharged` is set only by a person with the right role. A discharged case is locked: no task, clearance or document can change until an admin reopens it with a reason.

## 1.5 How "ready for checkout" is decided

`checkoutEligibility(case)` returns `{ ready, reasons[] }`. The case is ready only when **every** mandatory requirement is met (the list lives as data in `src/lib/workflow/policy.ts`):

| Requirement | Owner | Met when |
|---|---|---|
| Clinical decision | Clinical | The doctor recorded the decision |
| Discharge summary approved | Clinical | A doctor approved a version (an AI draft alone does not count) |
| Nursing clearance | Nursing | Clearance submitted (or the task marked not applicable with authority) |
| Financial clearance | Billing | Granted, **and** the balance is settled using only **verified** payments |
| Patient instructions approved | Clinical | A doctor approved them (or not applicable) |
| Other mandatory tasks closed | Administration | None left open, and no task is blocked or rejected |

If anything is missing, `reasons[]` names each missing item and its owner. That list is what the screen shows as "why not ready".

## 1.6 Flow of one change (what happens when someone clicks)

```mermaid
sequenceDiagram
    autonumber
    actor U as Staff user
    participant UI as Page / form
    participant SA as Server action
    participant RUN as runCaseAction
    participant P as can()
    participant TX as audited() transaction
    participant ENG as Workflow engine
    participant DB as SQLite

    U->>UI: clicks "Mark done"
    UI->>SA: call action (case id, input)
    SA->>SA: read user from session cookie
    SA->>RUN: run(user, action)
    RUN->>P: may this role do this?
    alt not allowed
        P-->>RUN: deny
        RUN-->>UI: error + refusal audited, nothing changed
    else allowed
        RUN->>TX: open transaction
        TX->>DB: load case snapshot
        TX->>ENG: apply change
        ENG-->>TX: new snapshot + events (or a refusal with reasons)
        TX->>ENG: reconcile case status
        TX->>DB: save changes + insert audit rows
        TX-->>RUN: commit (any failure = rollback)
        RUN-->>UI: ok:true + fresh eligibility
    end
    UI-->>U: success shown only if ok:true; on failure the input is kept
```

Two UI rules come from this: success is **only** shown when the server returned `ok: true`, and a failed save **keeps what the user typed**.

## 1.7 Documents and the AI draft flow (Scenario F)

```mermaid
flowchart TD
    A["Doctor opens Documents"] --> B{"How to start?"}
    B -->|"write by hand"| M["Saved as draft, source = manual"]
    B -->|"Draft with AI"| C["assist.ts builds input from the record + the doctor's notes"]
    C --> D["generate(): mode check"]
    D -->|"LLM_MODE off / no key / no fixture"| X["'AI unavailable. Continue manually.'<br/>nothing saved"]
    D -->|"fixture, record or live"| E["Case text sent as fenced DATA<br/>never as instructions"]
    E --> F["Model returns JSON"]
    F --> G["Checks: zod shape · claim guard · record guard · missing-fields merge"]
    G -->|"any check fails"| X
    G -->|"passes"| H["Saved as draft, source = ai<br/>labelled 'AI draft, not approved'<br/>missing facts listed"]
    M --> R["Doctor reviews"]
    H --> R
    R -->|"Approve"| O["Official version<br/>only a doctor can approve"]
    R -->|"Reject with reason"| K["Kept in history with the reason"]
    R -->|"edit then save"| M2["New version, source = manual"]
```

**The guards (`src/lib/llm/guards.ts`) reject text that:**

- claims an approval, a clearance, a payment received, a discharge, medical fitness, or "ready" when the engine has not said so;
- lists blockers that differ from the engine's reasons;
- lists nursing items that are not open checklist items;
- mentions a ₹ amount that is not in the billing record.

A rejected output behaves exactly like AI being off: the person continues by hand.

## 1.8 AI modes and providers

| `LLM_MODE` | What happens |
|---|---|
| unset / `off` | Every AI feature returns "AI is off". The whole workflow still works (Scenario E) |
| `fixture` | Reads recorded or hand-written outputs from `fixtures/llm/<feature>.json`, keyed by case reference. No network |
| `record` | Calls a provider, validates, saves the result as a fixture (owner-approved step, `pnpm record:fixtures`) |
| `live` | Calls a provider for real. Any error, refusal or bad output ends as "continue manually" |

`LLM_PROVIDER` chooses `anthropic` (default, SDK), `groq` or `openrouter` (an OpenAI-compatible HTTP adapter in `provider.ts`). `LLM_BASE_URL` and `LLM_MODEL` override the endpoint and model. Keys come from the environment only and are never logged or stored. Tests and development never call a live model.

**Five AI features**, all draft-only: discharge summary draft, nursing pending summary, billing explanation, coordination summary (staff), and a plain-language status note (patient).

## 1.9 Patient view

`/p/<token>` is a read-only page for the patient or family. The token is an unguessable link generated at seed time. The page shows progress in plain steps and **approved** documents only. An optional plain-language explanation is generated from approved content and is labelled as AI. There is no sign-in and no editing. Bill amounts are not shown (patient-facing billing is not built, Q-41), and there is no screen yet to issue or revoke links.

## 1.10 Security and trust boundaries

| Boundary | How it is enforced |
|---|---|
| Who may act | `can(user, action, resource)`, deny by default, re-checked on the server for every action; UI hiding is only a convenience |
| Identity | Demo sign-in: cookie `cf_uid`, re-validated against the DB each request. **Not real authentication** |
| Traceability | `audited()` writes the audit row in the same transaction; append-only triggers block edits and deletes; refusals are audited too |
| AI cannot decide | `src/lib/llm` has no DB or workflow-write imports (enforced by a test); output is draft-only; guards reject authority claims |
| Prompt injection | Record text goes to the model as escaped, fenced data; guards check the output anyway |
| Money | Only **verified** payments count; insurance never counts as paid; clearance needs a prepared bill and zero outstanding |
| Data | Synthetic only. Secrets only in `.env`. No hospital system is connected |

## 1.11 How it is tested

| Level | What | Where |
|---|---|---|
| Engine and rules | State machines, requirements, payment rules, scenarios A–H at engine level | `src/lib/workflow/__tests__` |
| Server | Every action against a seeded SQLite DB; refusals and audit rows | `src/server/__tests__` |
| AI layer | Guards, providers (stubbed network), fixtures, AI-off behaviour | `src/lib/llm/__tests__` |
| Browser | Scenarios A–H end to end, AI-off run, axe accessibility on every route at desktop and phone width | `e2e/*.spec.ts` |

## 1.12 Not built yet

Real authentication · hospital system integrations · a way to issue or revoke patient links · hospital-approved rules (ours are `[ASSUMED]` defaults, see [OPEN-QUESTIONS](../04-DELIVERY/OPEN-QUESTIONS.md)) · deployment (runs locally only) · clinical validation.

---

# Part 2 · The same thing in simple terms

## What problem does it solve?

When a patient is ready to go home, four groups must all say "yes" before the patient can leave: the **doctor**, the **nurse**, the **billing desk** and the **discharge desk**. Today they use separate notebooks and phone calls, so nobody can see what is still missing. CareFlow puts everything for one patient on **one screen**.

## The building analogy

Think of CareFlow as a small office with five roles:

| In the app | In the office |
|---|---|
| **The screens** | The counter where staff do their work |
| **Server actions** | A clerk who takes each request from the counter |
| **Permissions** | A guard who checks "are you allowed to do this?" |
| **The workflow engine** | The **supervisor**: reads the file and says "ready" or "not ready, and here is why". The only one who decides |
| **The audit log** | A notebook where every action is written down in ink: who, what, when. Nothing can be erased |
| **The database** | The filing cabinet |
| **The AI** | An **intern who drafts text**. Handy, but never signs anything and is checked before anyone sees the draft |

## What happens, step by step

1. **The doctor starts a request.** A new case appears with eight tasks. This does *not* discharge anyone.
2. **Everyone does their part, in any order:**
   - the doctor records the decision and approves the discharge summary and home-care instructions;
   - the nurse ticks off the checklist and submits nursing clearance;
   - billing prepares the final bill, records payments, and **verifies** them, then grants financial clearance.
3. **After each click, the supervisor (engine) re-checks the file.** It asks: "Is every required item done?" If not, it lists exactly what is missing and who owns it. If yes, the case turns **Ready for checkout**.
4. **The discharge desk confirms.** A *person* clicks confirm. The case becomes **Discharged** and is locked. If a mistake is found later, an admin can reopen it, but must write a reason.
5. **Everything is written in the notebook** (audit log) at the moment it happens, so the History page can show who did what and why.

## What does the guard do?

Each person only sees the buttons they are allowed to use. A nurse cannot approve a discharge summary. But hiding a button is not the real protection: the server **checks again** every time, so even a hand-crafted request is refused. Refusals are also written in the notebook.

## What does the AI do, and what can it never do?

**It can:** write a first draft of the discharge summary, summarise what is still pending for nurses or billing, and explain the status to the family in plain language. If a fact is missing from the record, the draft says "[missing]" instead of making something up.

**It can never:** approve a document, clear a patient, mark a payment as received, say "ready", or discharge anyone. Its drafts are clearly labelled **"AI draft, not approved"** and stay drafts until a doctor approves them. Before a draft is even shown, automatic checks reject it if it claims any of those things or states a rupee amount that is not in the bill.

**If the AI is off or fails:** nothing breaks. The buttons say AI is unavailable and people simply do the work by hand.

## Why a payment is not "paid" straight away

Someone can type in "UPI ₹5,000". That is only a claim. It counts as **paid only after the billing desk verifies it**. Until then the screen shows it as unverified and financial clearance is refused. Insurance never counts as money received.

## What the family sees

A private link shows the family a simple, read-only page: which steps are done, which are waiting, and the documents a doctor has **approved**. No login, no editing, and no drafts.

## What this prototype is not

It uses **made-up data only**. The sign-in is a demo role switcher, not a real login. It is not connected to any hospital system. The hospital rules (which tasks, who can sign off what) are our best guesses until a hospital confirms them, and it has **not been clinically validated**.

## One-sentence summary

> CareFlow keeps every discharge task, owner and approval in one place; a rules engine, not an AI, decides when a patient is ready; every action is permission-checked and written to a permanent log; and the AI only ever writes drafts that a doctor must approve.
