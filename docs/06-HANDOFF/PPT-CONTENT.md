# CareFlow: slide content (architecture, tech stack, flow)

Short, paste-ready text for three slides. Diagrams are Mermaid: paste the code into <https://mermaid.live>, export PNG or SVG, and drop it into the slide. Longer detail is in `docs/03-SYSTEM/ARCHITECTURE-AND-FLOW.md`.

> Say on the slides that this is a **prototype with synthetic data, not clinically validated.**

---

## Slide 1: System architecture

**Title:** One case, one screen. The engine decides. The AI only drafts.

**Four layers (left to right):**

| Layer | What it is |
|---|---|
| **1. Screens** | Staff screens (doctor, nurse, billing, discharge desk) and a read-only patient page |
| **2. Server actions** | The only way to change anything. Checks the user's role first |
| **3. Core** | **Workflow engine** (decides "ready for checkout", no AI) · **Permissions** (deny by default) · **Audit log** (every change recorded) |
| **4. Data** | SQLite database. Synthetic data only |

**AI sits beside the core, not inside it:** AI layer → drafts only → a doctor approves. It has no access to the database and cannot change any status.

**Three design rules (say these out loud):**
1. Only the **rules engine** decides when a patient is ready, never the AI.
2. Every change is **permission-checked and written to the audit log** in one step.
3. AI output is always a **draft** until a doctor approves it.

**Diagram (Mermaid):**

```mermaid
flowchart LR
    subgraph UI["Screens"]
        S["Staff: doctor, nurse,<br/>billing, discharge desk"]
        P["Patient page<br/>(read-only link)"]
    end
    SA["Server actions<br/>role check first"]
    subgraph CORE["Core"]
        E["Workflow engine<br/>decides ready / not ready"]
        A["Audit log<br/>every change recorded"]
    end
    DB[("SQLite database<br/>synthetic data")]
    AI["AI layer<br/>drafts only"]

    S --> SA --> E --> A --> DB
    P --> DB
    SA --> AI
    AI -. "saves a DRAFT, doctor must approve" .-> DB
```

---

## Slide 2: Tech stack

**Title:** Modern web stack, built for traceability

| Area | Technology |
|---|---|
| **App framework** | Next.js 16 (App Router, server actions), React 19 |
| **Language** | TypeScript (strict) |
| **Styling** | Tailwind CSS 4, Base UI components, light and dark themes |
| **Database** | SQLite (libSQL) with Drizzle ORM and migrations |
| **Audit** | Append-only log enforced by database triggers |
| **Validation** | Zod 4 on every input and every AI output |
| **AI** | Anthropic SDK (default); Groq and OpenRouter through an OpenAI-compatible adapter. Modes: off, fixture, record, live |
| **AI safety** | Claim guards, record guards, prompt-injection-safe input, output always a draft |
| **Testing** | Vitest (254 unit and server tests) · Playwright (scenarios A–H) · axe-core (accessibility) |

**One-line takeaway:** *Deterministic rules for decisions, AI only for drafting text.*

---

## Slide 3: System flow

**Title:** From discharge request to confirmed discharge

**Seven steps:**

| # | Who | What happens |
|---|---|---|
| 1 | **Doctor** | Creates the discharge request and records the clinical decision |
| 2 | **Doctor** | Writes or AI-drafts the discharge summary and instructions, then **approves** them |
| 3 | **Nurse** | Closes the checklist and submits nursing clearance |
| 4 | **Billing** | Prepares the bill, **verifies** payments, grants financial clearance |
| 5 | **Engine** | After every change, re-checks everything. Missing items are listed with their owner. If nothing is missing: **Ready for checkout** |
| 6 | **Discharge desk** | A person confirms. The case becomes **Discharged** and locked |
| 7 | **System** | Every step is written to the history: who, what, when, why |

**Steps 2–4 can happen in any order.**

**Diagram (Mermaid):**

```mermaid
flowchart LR
    R["Doctor requests<br/>discharge"] --> D["Doctor records<br/>clinical decision"]
    D --> DOC["Doctor approves summary<br/>and instructions"]
    D --> N["Nurse closes checklist,<br/>submits clearance"]
    D --> B["Billing verifies payments,<br/>grants financial clearance"]
    DOC --> E{"Workflow engine<br/>checks every requirement"}
    N --> E
    B --> E
    E -->|"all met"| READY["Ready for checkout"]
    E -->|"something missing"| WHY["Not ready: shows what<br/>is missing and who owns it"]
    READY --> C["Discharge desk confirms"]
    C --> L["Discharged and locked<br/>(reopen needs a reason)"]
```

**Safety rules to mention on this slide:**
- A typed payment counts as **paid only after billing verifies it**. Insurance never counts as paid.
- The AI **cannot approve, clear, sign or discharge**. Its text is labelled "AI draft, not approved".
- If AI is off or fails, **every task still works by hand**.

---

## Optional notes for the presenter

- **Demo case:** `CF-DEMO-001`. Walk it through the 12 steps in the README.
- **If asked "is this real?":** synthetic data only, demo sign-in, no hospital system connected, not clinically validated.
- **If asked "why not let the AI decide readiness?":** hospitals need a rule that is the same every time and can be audited. A model's answer can differ between runs.
- **Scenarios covered by tests:** A successful discharge · B nursing clearance missing · C financial clearance missing · D unauthorized approval · E AI unavailable · F AI draft needs doctor approval · G history preserved · H unverified payment.
