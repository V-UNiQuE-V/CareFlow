<div align="center">

<img src="docs/assets/banner.png" alt="CareFlow: one discharge case on one screen" width="100%">

# CareFlow

**A hospital patient is "ready to go home" in four different places: the doctor's notes, the nurse's checklist, the billing desk and the discharge desk. Nobody can see all four at once, so patients wait and families chase.**
**CareFlow puts one discharge case on one screen: every task, who owns it, what is still blocking, and a clear "ready for checkout" that only a rules engine can grant, never an AI.**

<br>

![unit tests](https://img.shields.io/badge/unit%20tests-254%20passing-2e9e6b?style=flat-square)
![scenarios](https://img.shields.io/badge/scenarios-A%E2%80%93H%20covered-2e9e6b?style=flat-square)
![next](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white)
![react](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white)
![ts](https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white)
![tailwind](https://img.shields.io/badge/Tailwind-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![sqlite](https://img.shields.io/badge/SQLite-Drizzle-003B57?style=flat-square&logo=sqlite&logoColor=white)
![ai](https://img.shields.io/badge/AI-drafts%20only-b45309?style=flat-square)
![data](https://img.shields.io/badge/data-synthetic%20only-6b7280?style=flat-square)

<br>

[**🎬 Watch**](#-pitch-video-and-deck) &nbsp;·&nbsp;
[**▶ Run it**](#-run-it-locally) &nbsp;·&nbsp;
[**🧪 Try it in 10 minutes**](#-try-it-in-10-minutes-nothing-real-is-involved) &nbsp;·&nbsp;
[**🖼 Screens**](#%EF%B8%8F-screens) &nbsp;·&nbsp;
[**📏 Measured, and what is not**](#-measured-and-what-is-not) &nbsp;·&nbsp;
[**📚 Docs**](#-docs)

<sub>AI-assisted hospital discharge coordination · prototype · synthetic data only</sub>

</div>

<br>

> ### ⚠️ Not clinically validated
> CareFlow is a student prototype. It has **not** been clinically validated, security-reviewed or approved by any hospital, and it is **not production-ready**. Use **synthetic data only**. Do not use it for real patients or real discharge decisions. (PRD §13.5)

<br>

> **The hard part isn't the AI. It's making sure the AI never decides anything.**
> CareFlow uses AI only for *writing*: a draft discharge summary, a plain-language note for the family, a short summary of what is pending. Whether a patient is **ready for checkout** is decided by a deterministic workflow engine (`src/lib/workflow`) from recorded facts. Every AI output is labelled as a draft, stays a draft until a doctor approves it, and is checked by guards that reject any text claiming an approval, a clearance, a payment, or a discharge.

<br>

## 🎬 Pitch video and deck

<div align="center">
<a href="docs/pitch/careflow-pitch.mp4"><img src="docs/pitch/pitch-poster.jpg" alt="Watch the CareFlow pitch, 3:23" width="85%"></a>
</div>

| | What it is | Open |
|---|---|---|
| **Pitch video** · 3:23 | The problem, our answer, how it works, a live look at the prototype, proof, limits, what is next | [**Watch the MP4**](docs/pitch/careflow-pitch.mp4) |
| **Demo video** · 3:52 | The whole discharge of `CF-DEMO-001`, role by role, on the running app | [**Watch the MP4**](docs/demo/careflow-demo.mp4) |
| **Live demo video** · 3:26 | A real screen recording on the deployed site (browser tabs and address bar visible), role by role, with a voice-over | [**Watch the MP4**](docs/demo/careflow-live-demo.mp4) |
| **Walkthrough video** · 6:02 | A plain screen recording of the whole discharge, role by role, with a voice-over and no captions | [**Watch the MP4**](docs/demo/careflow-walkthrough.mp4) |
| **Automation video** · 3:13 | One discharge with every step labelled AUTOMATIC (the system does it) or HUMAN (a person must act or approve) | [**Watch the MP4**](docs/demo/careflow-automation.mp4) |
| **Presentation** · 13 slides | The project deck: problem, literature, method, references | [**Open the PDF**](docs/AVISHKAR.pdf) |

**Pitch chapters**

| Time | Chapter | What you see |
|---|---|---|
| 0:00 | The problem | Meera is ready to go home, but her bed is blocked and nobody can say why |
| 0:29 | Our answer | One case on one screen; AI helps, people approve |
| 1:01 | How it works | Architecture, AI guardrails, tech stack |
| 1:38 | Live prototype | Case overview, AI draft, billing, checkout, patient page, history |
| 2:33 | Proof and limits | 254 tests, scenarios A–H, axe; what this is not |
| 2:59 | What is next | Real sign-in, hospital rules, integrations, pilot |

**Demo chapters**

| Time | Chapter | What you see |
|---|---|---|
| 0:00 | Intro | The case and the roles |
| 0:10 | Sign in | Demo role switcher |
| 0:20 | The doctor | Clinical decision, AI draft, reject, approve |
| 1:22 | The nurse | Checklist closed item by item |
| 1:48 | Billing | Unverified payment, verify, financial clearance |
| 2:15 | Patient and family | Read-only phone page |
| 2:36 | Nurse submits clearance | Case turns "Ready for checkout" |
| 2:42 | Discharge desk | Confirm, lock, refused reopen, history |
| 3:26 | What we proved | The eight tested scenarios |

Both videos are real recordings of the running app (synthetic data) with a Windows text-to-speech voice. Rebuild with `tools/video/run-fresh.sh demo 3300 data/video.db` and `... pitch 3301 data/video-pitch.db` (set `FFMPEG`; run `python tools/video/render-deck.py <dir>` for slides).

<br>

## 🎯 The problem, in plain words

A doctor decides a patient can go home. Then, before the patient actually leaves:

- the **doctor** must write and approve a discharge summary and the home-care instructions;
- the **nurse** must finish a checklist (IV line out, vitals, medicines explained…) and submit nursing clearance;
- **billing** must prepare the final bill, record the payments, and *verify* them before financial clearance;
- and the **discharge desk** must confirm, once every one of those is in.

Today those steps live in separate registers, phone calls and WhatsApp groups. A bed stays blocked while nobody knows which step is missing, and a bill gets "cleared" on a payment nobody checked.

## ✨ What CareFlow does

| | Feature | What you get |
|---|---|---|
| 1 | **One case, every task** | A discharge case with eight activities, each with an owner, a status (words plus an icon, never colour alone) and a plain "why not ready" list. |
| 2 | **Who may do what** | Five roles (doctor, nurse, billing, discharge desk, patient view). Buttons you may not use are not shown, and the server refuses them anyway. |
| 3 | **Documents with review** | The doctor writes or drafts the discharge summary and patient instructions. Nothing is official until a doctor approves it. Rejections keep a reason and the full version history. |
| 4 | **Nursing checklist** | Each item is marked done or given another outcome with a reason. Nursing clearance can only be submitted when the checklist is closed. |
| 5 | **Billing you can trust** | Charges, payments, balance. A payment counts only after billing **verifies** it; insurance never counts as paid. Financial clearance needs the final bill prepared and zero outstanding. |
| 6 | **Checkout** | The desk sees "Ready for checkout" only when the engine says so. Confirming discharge locks the case. Reopening needs a reason. |
| 7 | **History** | Every change: who, what, when, and the reason, newest first, filterable. Nothing is deleted. |
| 8 | **AI that stays in its lane** | Draft discharge summary, nursing and billing summaries, a coordination summary, and a plain-language note for the patient. Missing facts are listed, never invented. Everything still works with AI switched off. |
| 9 | **Notifications and patient view** | An in-app bell tells people what needs them. The patient gets a read-only page by private link showing progress and **approved** content only. |

<br>

## ⚡ See it move

<table>
<tr>
<td width="50%"><img src="docs/assets/demo-ai-draft.gif" alt="AI draft"><br><sub><b>AI draft, not approved.</b> Labelled, missing facts listed, a doctor must approve.</sub></td>
<td width="50%"><img src="docs/assets/demo-billing.gif" alt="Billing"><br><sub><b>Billing.</b> A payment counts only after billing verifies it.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/assets/demo-patient.gif" alt="Patient page"><br><sub><b>Patient page.</b> Read-only, approved content only.</sub></td>
<td width="50%"><img src="docs/assets/demo-checkout.gif" alt="Checkout"><br><sub><b>Checkout.</b> Ready only when the engine says so.</sub></td>
</tr>
</table>

<br>

## 🚪 How a case becomes ready

<img src="docs/assets/pipeline.svg" alt="Pipeline: request, doctor, nurse and billing in parallel, workflow engine, ready or not ready, desk confirms, audit log" width="100%">

1. **Request.** Only a doctor can open a discharge request for an admission. Creating it does not discharge anyone.
2. **Work in parallel.** The tasks do not wait on each other unnecessarily. Each has one owner.
3. **Decide.** The engine checks the recorded facts against the hospital's mandatory list and returns either "ready" or the exact reasons it is not.
4. **Confirm.** A person at the discharge desk confirms. The system never does.
5. **Record.** Every step writes an audit row in the same transaction as the change.

<br>

## 🧠 What is inside

| | |
|---|---|
| **Workflow engine** | Pure TypeScript, deterministic. Case and activity state machines, the mandatory-requirement list as data, payment rules, and `checkoutEligibility(case)` that returns `{ ready, reasons[] }`. The only place readiness is decided. |
| **Permissions** | A role-to-action matrix with deny by default, checked on the server for every action. The UI hides what you may not do, but never relies on that. |
| **Audit** | Append-only log written in the same transaction as each change (database triggers block edits and deletes). Powers the history view and notifications. |
| **AI layer** | `src/lib/llm`: one wrapper, zod-validated output, tagged `generated=true`, saved only as a draft by `src/server/assist.ts`. No import from the workflow write paths. Case text is passed as fenced data, never as instructions. |
| **AI guards** | Reject text that claims approval, clearance, payment received, readiness the engine did not give, discharge, or medical fitness. Check that blockers match the engine and that ₹ amounts exist in the billing record. |
| **Providers** | Anthropic (default), Groq or OpenRouter through one adapter. `LLM_MODE` = `off` (default) · `fixture` · `record` · `live`. Tests and dev never call a live model. |
| **Patient view** | `/p/<private token>`: read-only, approved documents only, no AI text unless a human approved it. |
| **Accessibility** | axe checks on every route at desktop and phone width; status never by colour alone; no sideways scrolling. |

<br>

## 🆚 The engine decides, AI doesn't

| | **CareFlow** | An AI "discharge assistant" |
|---|---|---|
| Who says "ready for checkout"? | The workflow engine, from recorded facts | The model's guess |
| Can the AI approve a document? | No. It saves a labelled draft; a doctor approves | Often "done" in one click |
| Payment shown as received? | Only after billing verifies it | Whatever the text says |
| AI is down or switched off | Every task still works by hand | The workflow stops |
| A fact is missing from the record | It is listed as `[missing]` | It is filled in confidently |
| Prompt injection inside a note | Treated as data, never as an instruction | Often followed |

<br>

## 🖼️ Screens

<table>
<tr>
<td width="50%"><img src="docs/screens/p4/u-admin-sen_case_CF-DEMO-001-light-desktop.png" alt="Case overview"><br><sub><b>Case overview</b>: all eight tasks, owners, status in words and icons, and why the case is not ready.</sub></td>
<td width="50%"><img src="docs/screens/p5/doc_documents_ai-draft.png" alt="AI draft waiting for a doctor"><br><sub><b>AI draft, not approved</b>: labelled, with the missing facts listed, waiting for a doctor.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/screens/p4/u-nurse-das_case_CF-DEMO-001_nursing-light-desktop.png" alt="Nursing checklist"><br><sub><b>Nursing checklist</b>: items closed one by one, then clearance.</sub></td>
<td width="50%"><img src="docs/screens/p4/u-bill-rao_case_CF-DEMO-001_billing-light-desktop.png" alt="Billing"><br><sub><b>Billing</b>: an unverified payment is not counted as paid.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/screens/p4/u-admin-sen_case_CF-DEMO-001_checkout-light-desktop.png" alt="Checkout"><br><sub><b>Checkout</b>: the desk confirms only when the engine says ready.</sub></td>
<td width="50%"><img src="docs/screens/p5/patient_view_desktop.png" alt="Patient view"><br><sub><b>Patient view</b>: read-only progress and approved content, by private link.</sub></td>
</tr>
</table>

<br>

## 🧪 Try it in 10 minutes (nothing real is involved)

First [run it locally](#-run-it-locally). On the first screen you pick who you are. No password: this is the demo sign-in.

| # | Sign in as | Open | Do this | You should see |
|---|---|---|---|---|
| 1 | Anita Sen, Discharge desk | `/case/CF-DEMO-001` | Read the case | 8 tasks, not ready, and a list of what is missing |
| 2 | Dr. Kavya Mehta | Documents | **Record decision: fit for discharge** | "Clinical discharge decision recorded." |
| 3 | Dr. Kavya Mehta | Documents | **Draft with AI as version 1** (needs `LLM_MODE=fixture`) | A labelled **AI draft, not approved** with missing facts listed. The official version is still empty |
| 4 | Nurse Priya Das | Documents | Look for an Approve button | None. Only a doctor can approve |
| 5 | Dr. Kavya Mehta | Documents | **Reject with a reason…**, then write your own summary and **Approve** it | The draft stays in the history. Your version becomes official |
| 6 | Nurse Priya Das | Nursing | **Mark done** on each item | "6 of 6 closed" |
| 7 | Sneha Rao, Billing | Billing | **Mark final bill prepared**, then **Verify ₹5,000.00 received** | Only now does that payment count as paid |
| 8 | Sneha Rao, Billing | Billing | Record the remaining ₹12,250 and verify it, then **Grant financial clearance** | Outstanding ₹0 |
| 9 | Nurse Priya Das | Nursing | **Submit nursing clearance** | The case becomes **Ready for checkout** |
| 10 | Anita Sen, Discharge desk | Checkout | **Discharge Meera Nair…**, then confirm | **Discharged**. The case is locked |
| 11 | Anita Sen, Discharge desk | Checkout | **Reopen this case…** with no reason | Refused: "A reason is required" |
| 12 | anyone | History | Open the case history | Every step above, with who, when and why |

**Try the safety rails.** As billing, look at the ₹5,000 payment *before* you verify it: it is listed but not counted. With `LLM_MODE` unset, every AI button says AI is off and nothing else changes (Scenario E).

<br>

## 📏 Measured, and what is not

| Check | Result |
|---|---|
| Unit and server tests | **254 passing** (36 files), `tsc` clean |
| Scenarios A–H | One spec each: A, B, C, D, H in `e2e/discharge.spec.ts` · E in `e2e/sc-e-ai-off.spec.ts` · F in `e2e/00-sc-f-ai-review.spec.ts` · G in `e2e/p3-flows.spec.ts` |
| Accessibility (axe WCAG A/AA) | Run on every route, desktop and phone width. One real finding (button names not matching visible text) was fixed. The last complete passes were clean; a final clean re-run on a production build is **still pending** (the dev server ran out of memory during long runs) |
| Demo case | `CF-DEMO-001` has the 8 activities and owners of the PRD §7 example (`p6-demo-case.test.ts`) |
| AI fixtures | 4 of 5 features use **recorded** model output (Groq `gpt-oss-20b`, OpenRouter Nemotron). The coordination summary is hand-written because no model passed the blocker-count guard |

**What is *not* verified, said plainly:**

| Limit | Detail |
|---|---|
| Clinical validity | Not validated by clinicians. No hospital reviewed the workflow |
| Hospital rules | The activity list, who may sign off what, payment and exception rules are `[ASSUMED]` defaults. Each one is listed with its default in `docs/04-DELIVERY/OPEN-QUESTIONS.md` (Q-01 to Q-44) |
| Sign-in | A demo role switcher. **Not real authentication**: anyone who opens the app can act as any role |
| Integrations | None. No hospital information system, billing, insurance or messaging. Payments are typed in by hand |
| AI quality | Recordings come from small or free models. Guards catch many bad outputs; the claim guard is a phrase list, not a guarantee (Q-40) |
| Scale | One demo case, a SQLite file, no concurrency control beyond simple checks |
| Not legal or clinical advice | A coordination aid. People make every clinical and financial decision |

<br>

## ⏳ Pending, not done yet

Honest list of what is still open, so nothing is assumed finished.

| Area | What is pending |
|---|---|
| **Handoff (BUILD-PLAN 6.5)** | `docs/06-HANDOFF/HANDOFF.md` is still empty and the handoff packager has not been run. The doc checker also lists `.env.example` as missing (I could not open that file; please check it lists `LLM_PROVIDER`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`) |
| **Clean full test pass** | The end-to-end suite now builds and runs against a production build, but a clean full pass of that setup has not been confirmed. Earlier runs on the dev server hit out-of-memory crashes (not accessibility failures) |
| **AI fixtures (BUILD-PLAN 5.7)** | The coordination summary is still hand-written: no model we tried got the in-progress blocker count right, and the guard correctly rejected it. A stronger model could be tried |
| **Your local `.env`** | `LLM_BASE_URL` is typed as `https://openrouter.ai/apiv1`; it must be `https://openrouter.ai/api/v1` |
| **Presentation deck (`docs/AVISHKAR.pdf`)** | Slide 12 title reads "REFERENCES REFERENCES". Slide 5 says "CAREFLO" (should be CareFlow). The literature table gives Schwieger as 2020, but the reference list says 2024, and references [3] and [4] are in a different order from the table. References end in "DOI." with no DOI. The deck has no architecture, tech stack, prototype, results or future-scope slide (the pitch video adds them) |
| **Interface polish** | On phone width the case tab strip clips "Checkout" and "History" (it scrolls sideways, with no hint). Seed due times are fixed placeholders (Q-18), so the demo database shows tasks "overdue" on any later day |
| **Patient links** | No screen to issue or revoke the private patient link, and no patient-facing bill info (Q-41) |
| **Open questions** | Q-01 to Q-44 are `[ASSUMED]` defaults awaiting a hospital or owner answer. First to answer: Q-34 (may the person who recorded a payment also verify it?) |
| **Production readiness** | Real authentication, hospital integrations, deployment, and clinical validation (see Future scope below). `next build` also warns that it traces the whole project because the AI fixture path is built at run time; check this before deploying |
| **Videos** | Narration uses a Windows text-to-speech voice. Replace it with a human voice-over before any formal submission |
| **Repo hygiene** | `next dev` and `next build` rewrite `tsconfig.json` and add a block to `AGENTS.md`; decide whether to commit or revert those changes |

<br>

## 🚀 Future scope: from prototype to production

Everything below is **planned, not built**.

| Phase | What we would build | Why it matters |
|---|---|---|
| **1. Real sign-in and access** | Single sign-on, role assignment by the hospital, access withdrawn when authorization ends, access events in the audit log | Needed before any real person uses it |
| **2. Hospital-approved rules** | The checklist, mandatory requirements and exception process set by the hospital, with sign-off on each change | Today they are our defaults |
| **3. Integrations** | Admission feed from the hospital system, billing and insurance status, notifications by SMS or WhatsApp | Removes double entry |
| **4. Insurance and payer workflow** | Pre-authorisation and claim status kept separate from payment received | Insurance is not money in hand |
| **5. Better AI, safely** | A stronger evaluated model, document review help for instructions, a larger guard test set reviewed by clinicians | The guards should be tested on real language variety |
| **6. Operations view** | Bed release forecasts, delay analysis by department | Turns the case data into hospital-wide insight |
| **7. Patient and family access** | Verified identity, language choice, printable instructions | The patient view uses an unguessable link today |
| **8. Validation** | A clinician-led pilot, usability testing, security and privacy review | The only honest way to claim it is ready |

**What stays the same in production:** the AI never approves, clears, signs or discharges; readiness is decided by the engine; every change is traceable; and a person with the right role confirms the discharge.

<br>

## 🛠️ Tech

| Layer | Choice |
|---|---|
| App | Next.js 16 (App Router, server actions), React 19, TypeScript strict |
| UI | Tailwind v4, hand-built components, light and dark themes |
| Data | SQLite (libSQL) with Drizzle ORM, migrations, append-only audit triggers |
| Validation | `zod` 4 on every AI output and server input |
| AI | Anthropic SDK (default), Groq and OpenRouter through an OpenAI-compatible adapter. Models are never called in tests |
| Quality | Vitest, Playwright, `@axe-core/playwright` |

<br>

## 🏃 Run it locally

You need **Node.js 20+** and **pnpm**. If `pnpm` is not installed, use `corepack enable` once, or `npm i -g pnpm`, or put `npx pnpm@9.15.9` in front of every command below.

```bash
# 1. get the code and install
cd CareFlow
pnpm install

# 2. create and fill the demo database (also prints the patient link token)
pnpm db:reset

# 3. start the app
pnpm dev                      # http://localhost:3000
```

Open <http://localhost:3000>, pick **"Who is signing in?"** and choose a person. Then follow [Try it in 10 minutes](#-try-it-in-10-minutes-nothing-real-is-involved).

**Switching AI on or off** (optional). Put this in a file named `.env` in the project root, then restart `pnpm dev`:

```bash
LLM_MODE=fixture      # AI buttons work using recorded sample answers (no key, no network)
# LLM_MODE unset or "off" → every AI control says AI is off; the app works fully by hand
```

**Patient view.** `pnpm db:reset` prints `patient access token: …`. Open `http://localhost:3000/p/<that token>`.

**Reset the demo** at any time with `pnpm db:reset` (stop the dev server first on Windows, since it holds the database file).

**Tests**

```bash
pnpm typecheck
pnpm test                     # 254 unit and server tests, AI in fixture mode, no network
pnpm e2e                      # Playwright: scenarios A–H + axe on every route (builds the app first, takes several minutes)
pnpm e2e:ai-off               # the same flows with AI switched off (Scenario E)
```

**Record AI fixtures** (owner-approved step, sends the *synthetic* demo case to a provider). Needs a key in `.env`: `LLM_PROVIDER=groq` + `GROQ_API_KEY`, or `LLM_PROVIDER=openrouter` + `OPENROUTER_API_KEY` + `LLM_BASE_URL=https://openrouter.ai/api/v1` + `LLM_MODEL`.

```bash
pnpm record:fixtures -- --yes
```

Keys are read from the environment only. They are never logged or stored.

<br>

## 🗂️ Repo layout

```
src/lib/workflow/    the deterministic engine: state machines, requirements, payment rules, checkoutEligibility
src/lib/llm/         guarded AI wrapper: providers, fixtures, prompts, zod schemas, claim and record guards
src/server/          server actions and reads: documents, nursing, billing, checkout, history, assist, patient view
src/db/              Drizzle schema, migrations, append-only audit triggers
src/app/             pages: (staff) case screens, (patient) /p/[token]
src/components/      UI: case, assist (AI), ui (shell, badges, bell)
data/seed/           synthetic staff, patients and the demo case CF-DEMO-001
fixtures/llm/        recorded and hand-written AI outputs, with _provenance.json
e2e/                 Playwright specs for scenarios A–H and accessibility
tools/               fixture recorder, screenshot and e2e helper scripts
docs/                project notebook: PRD, workflows, architecture, decisions, open questions
```

<br>

## 📚 Docs

[Start here](docs/00-START-HERE.md) · [Product requirements](docs/02-PRODUCT/PRD-SOURCE.md) · [Workflows](docs/02-PRODUCT/WORKFLOWS.md) · [System architecture](docs/03-SYSTEM/SYSTEM-ARCHITECTURE.md) · [Data model](docs/03-SYSTEM/DATA-MODEL.md) · [Integrations](docs/03-SYSTEM/INTEGRATIONS.md) · [Build plan](docs/04-DELIVERY/BUILD-PLAN.md) · [Current state](docs/04-DELIVERY/CURRENT-STATE.md) · [Decisions](docs/04-DELIVERY/DECISIONS.md) · [Open questions](docs/04-DELIVERY/OPEN-QUESTIONS.md)

<br>

<div align="center"><sub>CareFlow · a discharge-coordination prototype. Synthetic data only. Not clinically validated.</sub></div>
