---
doc: design-system
status: built (P3, 1 Dec 2026)
last_updated: 2026-12-01
---

# CareFlow design system
Read §0 and §1 before any UI work. Skills to use, in order: `frontend-design` (direction) → `charles-design-laws` + UX laws in CLAUDE.md (structure) → build → `charles-unslop` (audit the tells) → `charles-ux-animation` (motion) → `charles-polish` → `npx impeccable detect` must be clean → screenshot every changed route and look at it.

> **Origin `[CONFIRMED]`:** owner, 1 Dec: "I want UI like this" (NiryatIQ live app) and "the exact frontend framework". The stack and look follow NiryatIQ's app pages (D-30). The product rules in §1 are CareFlow's own. Tokens live in `src/app/globals.css`, which is the source of truth if this file and the CSS disagree. The earlier NiryatIQ placeholder is in `99-ARCHIVE/DESIGN-SYSTEM-niryatiq-placeholder-2026-11-30.md`.

## 0. Direction
| | |
|---|---|
| **Subject** | Getting one patient from "the doctor says they can go" to "they have left", with every sign-off in place |
| **Audience** | Discharge desk staff, ward doctors, nurses at the station, billing clerks. Mostly desktop workstations, some tablets. Tired eyes, interrupted work |
| **Primary job** | "What is stopping this patient going home, and is any of it mine?" |
| **World** | The paper discharge slip passed between departments for signatures; the ward board (bed, name, what's pending) |
| **Signature moment** | **The sign-off sheet** (D-31). "Why not ready" is drawn as a discharge slip. A met line carries the signer's name in serif italic, stamp blue, with the time. An unmet line is an empty signature line showing the engine's own reason and "Waiting on <department>". It is the only "paper" element in the app |
| **Concept line** | "Every sign-off, who gave it, and who it's waiting on." |

## 1. Rules (hard). Breaking one needs a DECISIONS entry.
1. **Status is never colour alone** (PRD §12, AC-08.2, B-07). Every status pill has its own lucide icon *and* its own words. Within one status table each icon and each label is unique (`p3b-ui-model.test.ts`).
2. **Readiness is shown, never decided, by the UI.** Every "ready / not ready / why" comes from `checkoutEligibility` (`src/lib/workflow`). A sign-off line is unmet exactly when the engine gave a reason for it.
3. **AI output is labelled.** Any AI-written draft shows the `AiDraftLabel` ("AI draft, needs doctor review") until a doctor approves it. Never style an AI draft like an official document.
4. **No invented signatures.** A name appears as a signer only when it is a real stamp from the record (`p3b-render.test.ts`).
5. **Never show success on failure** (B-06). Failed actions show the server's plain `message` and keep the user's input.
6. No purple, no gradients, no glows or coloured shadows, no blobs.
7. Zinc neutrals. Near-black is the only filled primary. Stamp blue (`--stamp`) is used only for signatures. Status colours (`good`, `warn`, `risk`) are used only inside status pills and their notes.
8. Depth = surface + hairline border. One soft 1 px shadow, only on the sign-off sheet.
9. No emoji. Icons are lucide at 16 px, stroke 1.6, and only where they carry meaning, always next to words.
10. Sentence case everywhere. No all-caps labels, no eyebrow labels, no stat banner.
11. One filled primary button per screen. Destructive or official actions (approve, clear, confirm discharge) name exactly what happens.
12. Every number sits next to what it measures: counts on the tabs they filter, money with its label, times in IST.
13. Mono only for codes (case ID, MRN, bed), times and money. Names and prose are never mono.
14. Nothing moves on its own. Respect `prefers-reduced-motion`.
15. Synthetic data only. The sidebar always shows the "Prototype, synthetic patients" card.

## 2. Stack (D-30, same as NiryatIQ)
Next 16 App Router · React 19 · Tailwind v4 + `tw-animate-css` · **shadcn `base-nova` on `@base-ui/react`** (`components.json`) · `lucide-react` · `next-themes` (class-based light/dark) · `sonner` (toaster mounted) · `motion` · `cva` + `clsx` + `tailwind-merge` (`cn` in `src/lib/utils.ts`).
Primitives in `src/components/ui/`: `button`, `badge`, `card`, `separator`, `tooltip` (copied from NiryatIQ). Restyle any new shadcn component to these tokens, and never ship the stock look.

## 3. Tokens (`src/app/globals.css`)
### Colour
| Token | Light | Dark | Use |
|---|---|---|---|
| `--bg` | `#fafafa` | `#0b0b0c` | Page |
| `--surface` | `#ffffff` | `#121214` | Cards, tables, the sheet |
| `--surface-2` | `#f4f4f5` | `#1a1a1d` | Hover, insets, bed tag |
| `--ink` | `#09090b` | `#ededef` | Text |
| `--ink-muted` | `#5f6068` | `#a1a1aa` | Secondary text |
| `--hairline` / `-strong` | ink 7% / 13% | ink 8% / 14% | Borders |
| `--brand` | `#09090b` | `#ededef` | The one filled primary |
| `--good` | `#0f7b4b` | `#3fd08f` | Done, verified, ready |
| `--warn` | `#92560a` | `#f0b44a` | In progress, unverified money |
| `--risk` | `#c2261b` | `#f4766a` | Blocked, rejected, overdue, on hold |
| `--stamp` | `#1f47b8` | `#9bb2f4` | Signatures only |
Each tone has a `-soft` background. Text contrast is ≥ 4.69:1 for every pair in both themes (checked 1 Dec).

### Type
| Role | Font | Size |
|---|---|---|
| Page title (h1) | Instrument Serif (`font-display`) | 44–52 px, line height 1 |
| Section title (h2) | Instrument Serif | 28–30 px |
| UI and body | Allo (local variable, SIL OFL, `src/fonts/`) | 13–15 px |
| Codes, times, money | IBM Plex Mono, tabular figures | 12–13 px |
| Signatures | Instrument Serif italic, `--stamp` (`.signature`) | inherit |
Money is formatted with `formatInr` (Indian grouping). Times use `when()` / `span()` in `src/components/case/format.ts` (IST).

### Space, shape, motion
- Radius `--radius: 0.625rem`. Pages are `max-w-[1100px]`, `px-4 md:px-8`.
- Easing is `--ease: cubic-bezier(0.22, 1, 0.36, 1)`. Motion only answers an action (opening, confirming).

## 4. Shell and screens (built)
- **App shell** (`src/components/ui/app-shell.tsx`), built like NiryatIQ's:
  - 248 px collapsible sidebar with a mobile drawer.
  - Breadcrumb header, theme toggle, and an "As of HH:MM IST" chip.
  - The sidebar lists today's discharges as bed + patient.
  - "Viewing as" switch at the bottom (demo sign-in, D-04).
- **Signed out:** "Who is signing in?" staff list. No case data is rendered (D-32).
- **`/` dashboard (FR-13).** The heading is per department (Clinical work, Nursing work, Billing work, Discharge desk). It shows:
  - the department's open tasks, overdue first;
  - "Today's discharges", with count tabs that filter (Active, Waiting on <dept>, With overdue tasks, Ready for checkout, Discharged);
  - "Where tasks are late" by department.
- **`/case/[id]` (FR-08).**
  - Header: bed tag, name, status pill, and a facts strip.
  - Tasks by department (lanes), then Documents (with the AI-draft label), then the Bill (unverified money shown, not counted).
  - The sign-off sheet is sticky on desktop and comes first on mobile. An unknown id gives a real 404.
- **P4 department screens** live under `case/[id]/{documents,nursing,billing,checkout}` and reuse these pieces: status pills, `BedTag`, lanes, the sheet. Forms follow §1.5.

## 5. Accessibility checklist
- Visible focus on every control. A skip link, plus `aria-labelledby` on every section.
- Status words are in the DOM, and icons are `aria-hidden`.
- No horizontal overflow at 375 px. The sheet comes first on narrow screens.
- Contrast ≥ 4.5:1 for body text, both themes.
- Use `aria-live` for filter results and action outcomes.
