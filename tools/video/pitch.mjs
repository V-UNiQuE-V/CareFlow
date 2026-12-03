/**
 * Pitch video: the problem, the answer, how it works, a live look at the prototype, proof, limits and what is next.
 * Uses pages of docs/AVISHKAR.pdf (rendered by render-deck.py into DECK) and short live recordings of the app.
 *   BASE=http://localhost:3301 PATIENT_TOKEN=<token> DECK=<dir> FFMPEG=<path> WORK=<dir> node tools/video/pitch.mjs
 */
import path from "node:path";
import { build } from "./lib.mjs";

const BASE = process.env.BASE ?? "http://localhost:3301";
const TOKEN = process.env.PATIENT_TOKEN;
const DECK = process.env.DECK ?? "data/video-work/deck";
const WORK = process.env.WORK ?? "data/video-work-pitch";
const OUT = process.env.OUT ?? "docs/pitch/careflow-pitch.mp4";
const CASE = "/case/CF-DEMO-001";
const DOC = "u-doc-mehta", BILL = "u-bill-rao", ADMIN = "u-admin-sen";
const slide = (n) => ({ type: "slide", img: path.join(DECK, `p${String(n).padStart(2, "0")}.png`) });
const card = (html, full = false) => ({ type: "card", html, full });
const app = (role, start, steps, extra = {}) => ({ type: "app", role, start, steps, ...extra });
const saved = (h, t) => h.page.getByRole("status").filter({ hasText: t }).first().waitFor({ timeout: 15000 });
const btn = (h, name) => h.page.getByRole("button", { name });

const C1 = "01 · The problem", C2 = "02 · Our answer", C3 = "03 · How it works", C4 = "04 · Live prototype", C5 = "05 · Proof and limits", C6 = "06 · What is next";

const tile = (t, p, light = false) => `<div class="tile${light ? " l" : ""}"><h3>${t}</h3><p>${p}</p></div>`;

const segments = [
  {
    chapter: C1,
    text: "Meera Nair's doctor says she is ready to go home. But her bed is still blocked, and nobody can say why.",
    visual: card(`<h1 style="font-size:104px">Meera is <b>ready</b><br>to go home.</h1><p class="sub" style="margin-top:34px">But her bed is still blocked.</p>`),
  },
  {
    chapter: C1,
    text: "Because a discharge is not one decision. It needs documents, nursing clearance, billing clearance, and every pending task checked, across four departments.",
    visual: slide(2),
  },
  {
    chapter: C1,
    text: "Today those steps live in separate registers and phone calls, so who owns what, and what is still pending, is hard to see.",
    visual: slide(6),
  },
  {
    chapter: C2,
    text: "CareFlow puts one discharge case on one screen: every task, who owns it, and what is still missing.",
    visual: card(`<h1>Care<b>Flow</b></h1><p class="sub" style="margin-top:26px">An AI-assisted system for hospital discharge, billing and patient checkout.</p><p class="sub" style="margin-top:34px;font-size:30px;color:#17496e"><b>Organise · Assign · Track · Coordinate</b></p>`),
  },
  {
    chapter: C2,
    text: "Research shows AI can help draft discharge text, but it needs human review. So CareFlow organises the work, and keeps the final authorisation with hospital staff.",
    visual: slide(5),
  },
  {
    chapter: C2,
    text: "The method has four steps. The doctor initiates, requirements are identified, tasks are organised, and each one is assigned to a department.",
    visual: slide(8),
  },
  {
    chapter: C3,
    text: "Under the hood, a deterministic workflow engine decides when a case is ready. Permissions are checked on every action, and every change is written to an audit log.",
    visual: card(
      `<h2 style="font-size:52px">System architecture</h2>
       <div class="flow">${tile("Screens", "Doctor, nurse, billing, discharge desk, and a read-only patient page")}<div class="arrow">→</div>${tile("Server actions", "The only way to change anything. Role checked first")}<div class="arrow">→</div>${tile("Workflow engine", "Decides ready or not ready. No AI. Same answer every time", false)}<div class="arrow">→</div>${tile("Audit log + database", "Every change recorded in one step. Append-only", true)}</div>
       <div class="flow" style="margin-top:22px"><div style="flex:1"></div><div style="flex:2" class="tile l"><h3>AI layer · drafts only</h3><p>No database access. A doctor must approve before anything is official.</p></div><div style="flex:1"></div></div>`,
    ),
  },
  {
    chapter: C3,
    text: "The AI only writes drafts, clearly labelled. It cannot approve, clear, sign, or discharge anyone. And if it fails or is switched off, everything still works by hand.",
    visual: card(`<h2>AI drafts. People decide.</h2><div class="grid" style="grid-template-columns:1fr 1fr">${tile("It can", "Draft a discharge summary · summarise what is pending · explain status in plain words", true)}${tile("It can never", "Approve a document · grant clearance · mark a payment received · say ready · discharge")}</div><p class="sub" style="margin-top:30px;font-size:28px">Guards reject any draft that claims otherwise, or states an amount that is not in the bill.</p>`),
  },
  {
    chapter: C3,
    text: "It is built with Next.js, React and TypeScript, a SQLite database with Drizzle, and zod validation on every input and every AI output.",
    visual: card(`<h2>Tech stack</h2><table><tr><td>App</td><td>Next.js 16 · React 19 · TypeScript (strict)</td></tr><tr><td>Interface</td><td>Tailwind CSS 4 · Base UI · light and dark</td></tr><tr><td>Data</td><td>SQLite (libSQL) · Drizzle ORM · append-only audit triggers</td></tr><tr><td>Validation</td><td>zod 4 on every input and AI output</td></tr><tr><td>AI</td><td>Anthropic, Groq or OpenRouter · modes off, fixture, record, live</td></tr><tr><td>Quality</td><td>Vitest · Playwright · axe accessibility</td></tr></table>`),
  },
  {
    chapter: C4,
    text: "Here is Meera's case. Eight tasks, each with an owner and a status shown in words and icons, and a plain list of why she is not ready yet.",
    visual: app(ADMIN, CASE, async (h) => {
      await h.hover(h.page.getByText("Tasks by department"));
      await h.scroll(300, 1200);
      await h.hover(h.page.getByText("Discharge sign-off").first());
    }),
  },
  {
    chapter: C4,
    text: "The doctor can ask AI for a draft summary. It is labelled as a draft, and anything the record does not contain is listed as missing, never invented.",
    visual: app(DOC, `${CASE}/documents`, async (h) => {
      await h.click(btn(h, "Record decision: fit for discharge"), 400);
      await saved(h, "Clinical discharge decision recorded.");
      await h.pause(500);
      await h.click(btn(h, "Draft with AI as version 1"), 400);
      await saved(h, "AI draft saved");
      await h.pause(1200);
      await h.scroll(380, 1500);
    }),
  },
  {
    chapter: C4,
    text: "Billing shows a five thousand rupee payment as recorded but not verified, so it is not counted as paid until billing checks it.",
    visual: app(BILL, `${CASE}/billing`, async (h) => {
      await h.hover(h.page.getByText("recorded but not verified").first());
      await h.pause(1000);
      await h.scroll(420, 1000);
    }),
  },
  {
    chapter: C4,
    text: "Checkout stays blocked until every requirement is met. There is no override, and each missing item names who it is waiting on.",
    visual: app(ADMIN, `${CASE}/checkout`, async (h) => {
      await h.hover(h.page.getByRole("heading", { name: "Checkout is blocked" }));
      await h.pause(1200);
      await h.scroll(280, 1200);
    }),
  },
  {
    chapter: C4,
    text: "Families get a private, read-only page on their phone, showing progress and only the documents a doctor approved.",
    visual: app(
      null,
      `/p/${TOKEN}`,
      async (h) => {
        await h.pause(1200);
        await h.scroll(300, 1500);
        await h.scroll(300, 1500);
      },
      { phone: { w: 390, h: 760 } },
    ),
  },
  {
    chapter: C4,
    text: "And every action is kept in the history: who did it, when, and why.",
    visual: app(ADMIN, `${CASE}/history`, async (h) => {
      await h.pause(900);
      await h.scroll(420, 1300);
    }),
  },
  {
    chapter: C5,
    text: "We tested all eight scenarios from the brief, from a successful discharge to an unverified payment. Over two hundred and fifty unit tests pass, and accessibility checks cover every screen.",
    visual: card(`<h2>Proof</h2><div class="grid" style="grid-template-columns:repeat(3,1fr)">${tile("254", "unit and server tests passing", true)}${tile("A – H", "all eight scenarios have an automated test")}${tile("axe", "accessibility checks on every route, desktop and phone", true)}</div><p class="sub" style="margin-top:34px;font-size:28px">Status is never shown by colour alone. AI-off mode is tested end to end.</p>`),
  },
  {
    chapter: C5,
    text: "To be clear, this is a prototype. It uses synthetic data, a demo sign-in, and no hospital integration, and it is not clinically validated.",
    visual: card(`<h2>What this is not</h2><div class="warn">A prototype with <b>synthetic data only</b>. Demo sign-in, not real authentication. No hospital system connected. The hospital rules are our assumptions until a hospital confirms them. <b>Not clinically validated.</b></div>`),
  },
  {
    chapter: C6,
    text: "Next: real sign-in, hospital-approved rules, hospital system integrations, an insurance workflow, a clinician-led pilot, and better evaluated AI.",
    visual: card(`<h2>What is next</h2><table><tr><td>1 · Real sign-in</td><td>Single sign-on, roles set by the hospital, access withdrawn when authorisation ends</td></tr><tr><td>2 · Hospital rules</td><td>Checklist and requirements approved by the hospital</td></tr><tr><td>3 · Integrations</td><td>Admission, billing and insurance feeds. SMS and WhatsApp alerts</td></tr><tr><td>4 · Insurance</td><td>Claim status kept apart from payment received</td></tr><tr><td>5 · Safer AI</td><td>Clinician-reviewed guard tests and a stronger evaluated model</td></tr><tr><td>6 · Pilot</td><td>Clinician-led pilot, usability, security and privacy review</td></tr></table>`),
  },
  {
    chapter: C6,
    text: "CareFlow: organise, assign, track and coordinate, with the final approval always human.",
    visual: slide(11),
  },
  {
    chapter: C6,
    text: "Thank you.",
    visual: card(`<h1 style="font-size:120px">Care<b>Flow</b></h1><p class="sub" style="margin-top:26px">Smarter coordination. Smoother discharge.</p>`),
  },
];

if (!TOKEN) throw new Error("set PATIENT_TOKEN (printed by the seed)");
await build({ name: "pitch", segments, base: BASE, out: OUT, work: path.resolve(WORK) });
