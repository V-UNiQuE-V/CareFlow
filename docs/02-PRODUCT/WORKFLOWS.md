---
doc: workflows
status: filled
last_updated: 2026-12-01
---
# Workflows

All flows describe **intended** behaviour; nothing is built yet (see `04-DELIVERY/CURRENT-STATE.md`). Source: PRD §7, §10, §15 `[CONFIRMED]`; role assignments marked `[ASSUMED]` follow the defaults in `04-DELIVERY/OPEN-QUESTIONS.md`.

## Index
| ID | Workflow | Actors | FRs |
|---|---|---|---|
| WF-01 | Main discharge flow | Doctor, Nurse, Billing, Admin, Patient | FR-03…FR-11 |
| WF-02 | Case status lifecycle | Engine | FR-08, FR-11 |
| WF-03 | Activity status lifecycle | Owning role | FR-04 |
| WF-04 | AI-assisted document draft → approval | Doctor, AI | FR-05 |
| WF-05 | Payment verification → financial clearance | Billing | FR-07 |
| WF-06 | Checkout readiness check | Engine, Admin | FR-08, FR-11 |
| WF-07 | Exceptions (PRD §15) | All | FR-01, FR-04, FR-08, FR-11 |

## WF-01 Main discharge flow (PRD §7)
Clinical, nursing and billing lanes run **in parallel** (§7 step 5). Readiness is decided only by the deterministic engine.

```mermaid
flowchart TD
    A["Patient + admission identified"] --> B{"Valid admission?<br/>(Q-01)"}
    B -- no --> B1["Refuse request<br/>show reason"]
    B -- yes --> C["Doctor initiates discharge request<br/>+ records clinical decision"]
    C --> D["Case created · status = Requested<br/>(NOT discharged)"]
    D --> E["Engine creates required activities<br/>from template (Q-03) and assigns owners"]
    E --> F1["Clinical lane<br/>discharge document · instructions"]
    E --> F2["Nursing lane<br/>checklist → nursing clearance"]
    E --> F3["Billing lane<br/>bill → verified payment → financial clearance"]
    F1 & F2 & F3 --> G["Engine evaluates recorded status<br/>against mandatory requirements (Q-08)"]
    G -- "something missing" --> H["Case stays In progress / On hold<br/>'Why not ready' lists gaps + owners<br/>owners notified"]
    H --> F1 & F2 & F3
    G -- "all met" --> I["Ready for checkout"]
    I --> J["Authorized person confirms final discharge (Q-09)"]
    J --> K["Discharged · case locked · history retained"]
    D -. "patient view (read-only)" .-> P["Patient / attendant sees permitted progress"]
    I -.-> P
    K -.-> P
```

## WF-02 Case status lifecycle (PRD §10.1)
```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> Requested: doctor submits request
    Requested --> InProgress: activities assigned
    InProgress --> OnHold: activity Blocked / Rejected
    OnHold --> InProgress: blocker resolved
    InProgress --> ReadyForCheckout: engine: all mandatory met
    ReadyForCheckout --> InProgress: a requirement regresses
    ReadyForCheckout --> Discharged: authorized confirmation
    Discharged --> InProgress: authorized reopen + reason (Q-12)
    Draft --> Cancelled: reason recorded
    Requested --> Cancelled: reason recorded
    InProgress --> Cancelled: reason recorded
    OnHold --> Cancelled: reason recorded
    ReadyForCheckout --> Cancelled: reason recorded (PRD §10.1, Q-27)
    Discharged --> [*]
    Cancelled --> [*]
```

## WF-03 Activity status lifecycle (PRD §10.2, FR-04)
```mermaid
stateDiagram-v2
    [*] --> NotStarted
    NotStarted --> Assigned: owner set
    Assigned --> Assigned: reassigned (logged)
    Assigned --> InProgress
    InProgress --> Blocked: reason required
    Blocked --> InProgress: unblocked
    InProgress --> Completed
    InProgress --> Rejected: reason required
    Assigned --> NotApplicable: reason + authorization (Q-06)
    Rejected --> InProgress: rework
    Completed --> InProgress: authorized correction (logged)
```
Built (P2, `src/lib/workflow/activity-machine.ts`) as drawn, plus: reassignment allowed in any open status (D-22); N/A also from Not started (PRD §10.3 #6, Q-30); correction from Completed needs a reason.

## WF-04 AI-assisted document draft → approval (FR-05, Scenario F)
```mermaid
sequenceDiagram
    actor Dr as Doctor
    participant App as CareFlow
    participant AI as AI assist (LLM_MODE)
    Dr->>App: Request draft discharge summary
    App->>AI: Facts the doctor can access only
    alt AI available
        AI-->>App: Draft text + list of missing fields
        App-->>Dr: Draft (marked AI-assisted, status = draft)
    else AI unavailable / error
        App-->>Dr: "Assist unavailable" + blank manual form (Scenario E)
    end
    Dr->>App: Edit (saved as the doctor's own version) / Reject / Approve
    alt Approve (doctor role only)
        App->>App: Save version, status = approved, log actor+time
        App-->>Dr: Document is now official
    else Non-doctor tries to approve
        App-->>Dr: Refused (Scenario D), nothing changes
    end
```

## WF-05 Payment verification → financial clearance (FR-07, Scenarios C, H)
```mermaid
flowchart LR
    A["Bill prepared<br/>itemized charges"] --> B["Payment entry recorded<br/>status = unverified"]
    B --> C{"Billing staff verifies<br/>against reference?"}
    C -- no / cannot --> D["Stays unverified<br/>NOT counted as paid<br/>(Scenario H)"]
    C -- yes --> E["Payment = verified<br/>outstanding recalculated"]
    E --> F{"Outstanding = 0?<br/>(Q-07 default)"}
    F -- no --> G["Financial clearance pending"]
    F -- yes --> H["Billing user submits<br/>financial clearance"]
    I["Insurance status<br/>(separate field)"] -. "never counts as payment" .-> F
```

## WF-06 Checkout readiness check (FR-08, FR-11, PRD §10.4)
```mermaid
flowchart TD
    S["Engine: evaluate(case)"] --> C1{"Clinical decision recorded?"}
    C1 -- no --> X["Not ready: list unmet item + owner"]
    C1 -- yes --> C2{"Discharge document approved?"}
    C2 -- no --> X
    C2 -- yes --> C3{"Nursing clearance submitted?<br/>(Scenario B)"}
    C3 -- no --> X
    C3 -- yes --> C4{"Financial clearance submitted?<br/>(Scenario C)"}
    C4 -- no --> X
    C4 -- yes --> C5{"Patient instructions approved?"}
    C5 -- no --> X
    C5 -- yes --> C6{"Any activity Blocked<br/>or mandatory still open?"}
    C6 -- yes --> X
    C6 -- no --> R["Ready for checkout"]
```
Mandatory set is the `[ASSUMED]` default from Q-08; the hospital must confirm it.

## WF-07 Exceptions (PRD §15)
```mermaid
flowchart TD
    E1["AI assistance unavailable"] --> R1["Manual forms stay usable;<br/>banner says assist is off"]
    E2["Doctor approval missing"] --> R2["Clinical approval stays Pending;<br/>case not ready"]
    E3["Nursing activity cannot be completed"] --> R3["Mark Blocked + reason;<br/>shown to nursing + admin"]
    E4["Billing issue unresolved"] --> R4["Financial status stays Pending"]
    E5["Payment cannot be verified"] --> R5["Not shown as received;<br/>no clearance on that basis"]
    E6["Staff member unavailable"] --> R6["Admin reassigns;<br/>change logged"]
    E7["Required information missing"] --> R7["Name the missing field;<br/>block invalid completion"]
    E8["User lacks permission"] --> R8["Action refused, plain message;<br/>attempt logged"]
    E9["Operation fails"] --> R9["Show failure + retry;<br/>keep user's input; never fake success"]
    E10["Completed case needs correction"] --> R10["Authorized reopen + reason;<br/>full trace (Q-12)"]
```
