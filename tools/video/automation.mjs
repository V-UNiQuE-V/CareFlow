/**
 * Automation video: one discharge, with each step labelled AUTOMATIC (the system does it) or HUMAN (a person must act or review).
 *   BASE=http://localhost:3302 PATIENT_TOKEN=<token> FFMPEG=<path> WORK=<dir> node tools/video/automation.mjs
 * Needs a freshly seeded database and LLM_MODE=fixture (see run-fresh.sh).
 */
import path from "node:path";
import { build } from "./lib.mjs";

const BASE = process.env.BASE ?? "http://localhost:3302";
const TOKEN = process.env.PATIENT_TOKEN;
const WORK = process.env.WORK ?? "data/video-work-auto";
const OUT = process.env.OUT ?? "docs/demo/careflow-automation.mp4";
const CASE = "/case/CF-DEMO-001";
const DOC = "u-doc-mehta", NURSE = "u-nurse-das", BILL = "u-bill-rao", ADMIN = "u-admin-sen";
const PHONE = { phone: { w: 390, h: 760 } };
const saved = (h, t) => h.page.getByRole("status").filter({ hasText: t }).first().waitFor({ timeout: 15000 });
const card = (html) => ({ type: "card", html });
const app = (role, start, steps, extra = {}) => ({ type: "app", role, start, steps, ...extra });
const btn = (h, name) => h.page.getByRole("button", { name });
const tile = (t, p, light = false) => `<div class="tile${light ? " l" : ""}"><h3>${t}</h3><p>${p}</p></div>`;

const AUTO = "AUTOMATIC · the system does it";
const HUMAN = "HUMAN · a person must act";
const REVIEW = "HUMAN REVIEW · a person must approve";

const approveFlow = async (h, label, text) => {
  await h.type(h.page.getByLabel(label, { exact: true }), text, 18);
  await h.click(btn(h, /^Save as draft version \d+$/), 400);
  await btn(h, /^Approve version \d+ as official$/).waitFor({ timeout: 15000 });
  await h.pause(900);
  await h.click(btn(h, /^Approve version \d+ as official$/), 400);
  await h.page.getByText(/approved by/).first().waitFor({ timeout: 15000 });
  await h.pause(1500);
};

const segments = [
  {
    chapter: "Overview",
    text: "In CareFlow, the system automates the checking, the tracking and the record keeping. People still make every clinical, financial and discharge decision. Here is one discharge, with each step labelled.",
    visual: card(`<h2>What is automatic, and what needs a person</h2><div class="grid" style="grid-template-columns:1fr 1fr">${tile("Automatic", "Readiness check · what is missing and who owns it · audit log · notifications · patient progress · AI first drafts", true)}${tile("A person must", "Decide fit for discharge · approve documents · verify payments · grant clearances · confirm the discharge")}</div><p class="sub" style="margin-top:30px;font-size:26px">Prototype · synthetic data only · not clinically validated</p>`),
  },
  {
    chapter: HUMAN,
    text: "First, a human step. The doctor records the clinical decision. This is always a doctor's call, and no automation can make it.",
    visual: app(DOC, `${CASE}/documents`, async (h) => {
      await h.click(btn(h, "Record decision: fit for discharge"), 400);
      await saved(h, "Clinical discharge decision recorded.");
      await h.pause(900);
    }),
  },
  {
    chapter: AUTO,
    text: "Automatic: the doctor asks for an AI first draft, and the system produces one in seconds. It is labelled AI draft, not approved, and anything missing from the record is listed as missing, never invented.",
    visual: app(DOC, `${CASE}/documents`, async (h) => {
      await h.click(btn(h, "Draft with AI as version 1"), 400);
      await saved(h, "AI draft saved");
      await h.pause(1500);
      await h.scroll(380, 1800);
    }),
  },
  {
    chapter: REVIEW,
    text: "Human review: the draft is mostly gaps, so the doctor rejects it with a reason. The AI cannot approve its own draft. It stays a draft until a doctor decides.",
    visual: app(DOC, `${CASE}/documents`, async (h) => {
      await h.click(btn(h, "Reject with a reason…"), 500);
      await h.type(h.page.getByLabel("Why is this draft rejected?"), "Too many gaps. I will write the summary myself.");
      await h.click(btn(h, "Reject version 1"), 400);
      await h.page.getByText("Too many gaps").first().waitFor({ timeout: 15000 });
      await h.pause(1200);
    }),
  },
  {
    chapter: AUTO,
    text: "Staff do not have to type by hand. A speak instead of typing button turns speech into text in the box. It only fills the box. Nothing is saved until the doctor presses save.",
    visual: app(DOC, `${CASE}/documents?doc=discharge_summary`, async (h) => {
      await h.hover(h.page.getByRole("button", { name: "Speak instead of typing" }));
      await h.pause(2500);
    }),
  },
  {
    chapter: REVIEW,
    text: "The doctor writes the summary and approves it. Only now is it the official version, and only a doctor can do this.",
    visual: app(DOC, `${CASE}/documents?doc=discharge_summary`, (h) =>
      approveFlow(h, "Discharge summary", "Synthetic demo summary: admitted with a chest infection, treated, and stable. Medicines and follow-up as written by the doctor."),
    ),
  },
  {
    chapter: REVIEW,
    text: "The patient instructions follow the same path: written and approved by the doctor.",
    visual: app(DOC, `${CASE}/documents?doc=patient_instructions`, (h) =>
      approveFlow(h, "Patient instructions", "Synthetic demo instructions: rest, take medicines as prescribed, and return to the ward if you feel worse."),
    ),
  },
  {
    chapter: AUTO,
    text: "Automatic: nobody updated a status. The workflow engine re-checked the whole case after the doctor's approvals, and it lists exactly what is still missing and who owns each item. Checkout stays blocked.",
    visual: app(ADMIN, `${CASE}/checkout`, async (h) => {
      await h.hover(h.page.getByRole("heading", { name: "Checkout is blocked" }));
      await h.pause(1400);
      await h.scroll(300, 1400);
    }),
  },
  {
    chapter: HUMAN,
    text: "Human step: the nurse closes the checklist, one item at a time. Each tick is recorded automatically with her name and the time.",
    visual: app(NURSE, `${CASE}/nursing`, async (h) => {
      const b = btn(h, /^Mark done: /);
      for (let left = await b.count(); left > 0; left--) {
        await h.click(b.first(), 250);
        await h.page.waitForFunction((n) => document.querySelectorAll('button[aria-label^="Mark done: "]').length === n, left - 1, { timeout: 15000 });
      }
      await h.pause(900);
    }),
  },
  {
    chapter: AUTO,
    text: "Automatic: billing shows a payment of five thousand rupees as recorded but not verified. The system refuses to count it as paid until a person checks it.",
    visual: app(BILL, `${CASE}/billing`, async (h) => {
      await h.hover(h.page.getByText("recorded but not verified").first());
      await h.pause(1000);
      await h.scroll(420, 1000);
    }),
  },
  {
    chapter: HUMAN,
    text: "Human step: billing prepares the final bill, verifies both payments, and grants financial clearance. Insurance never counts as paid, and the balance is calculated automatically.",
    visual: app(BILL, `${CASE}/billing`, async (h) => {
      await h.click(btn(h, "Mark final bill prepared"), 400);
      await saved(h, "Final bill marked prepared.");
      await h.pause(400);
      await h.click(btn(h, "Verify ₹5,000.00 received"), 400);
      await saved(h, "It now counts as paid");
      const pay = h.page.locator('section[aria-labelledby="payments"]');
      await h.type(pay.getByLabel("Amount (₹)"), "12,250");
      await pay.getByLabel("Method").selectOption("card");
      await h.click(pay.getByRole("button", { name: "Record payment" }), 400);
      await saved(h, "recorded as not verified");
      await h.click(btn(h, "Verify ₹12,250.00 received"), 400);
      await saved(h, "It now counts as paid");
      await h.click(btn(h, "Grant financial clearance"), 400);
      await saved(h, "Financial clearance granted.");
      await h.pause(900);
    }),
  },
  {
    chapter: AUTO,
    text: "Automatic: the family's private page on their phone already shows progress, with no one sending an update. It only shows documents a doctor has approved.",
    visual: app(
      null,
      `/p/${TOKEN}`,
      async (h) => {
        await h.pause(1200);
        await h.scroll(300, 1400);
        await h.scroll(300, 1400);
      },
      PHONE,
    ),
  },
  {
    chapter: HUMAN,
    text: "Human step: the nurse submits nursing clearance.",
    visual: app(NURSE, `${CASE}/nursing`, async (h) => {
      await h.click(btn(h, "Submit nursing clearance"), 400);
      await saved(h, "Nursing clearance submitted.");
      await h.pause(1200);
    }),
  },
  {
    chapter: AUTO,
    text: "Automatic: the moment the last item is in, the case reads ready for checkout. The engine found nothing missing. No person set this, and the AI had no say.",
    visual: app(ADMIN, `${CASE}/checkout`, async (h) => {
      await h.hover(h.page.getByRole("heading", { name: "Ready for checkout" }));
      await h.pause(1600);
      await h.scroll(300, 1200);
    }),
  },
  {
    chapter: HUMAN,
    text: "Human step: the discharge desk confirms, in two deliberate steps. The system never discharges anyone by itself.",
    visual: app(ADMIN, `${CASE}/checkout`, async (h) => {
      await h.click(btn(h, "Discharge Meera Nair…"), 700);
      await h.click(btn(h, "Confirm discharge of Meera Nair"), 500);
      await h.page.getByRole("heading", { name: "Discharged", exact: true }).waitFor({ timeout: 15000 });
      await h.pause(1500);
    }),
  },
  {
    chapter: AUTO,
    text: "Automatic: the case is locked, and every step above is in the history, with who did it, when, and why. Entries can never be edited or removed.",
    visual: app(ADMIN, `${CASE}/history`, async (h) => {
      await h.pause(900);
      await h.scroll(420, 1300);
      await h.scroll(420, 1300);
    }),
  },
  {
    chapter: "Summary",
    text: "To sum up: the system automates checking, tracking, drafting and recording. People approve every document, verify every payment, grant every clearance, and confirm the discharge. If AI is off, all of it still works by hand.",
    visual: card(`<h2>Automatic vs human</h2><table><tr><td>Automatic</td><td>Readiness check and missing list · balance and payment rules · audit log · status for the patient · AI first drafts (labelled)</td></tr><tr><td>Human review</td><td>Clinical decision · document approval · payment verification · nursing and financial clearance · discharge confirmation</td></tr><tr><td>Never automatic</td><td>The AI never approves, clears, signs, marks paid, says ready, or discharges</td></tr></table>`),
  },
];

if (!TOKEN) throw new Error("set PATIENT_TOKEN (printed by the seed)");
await build({ name: "automation", segments, base: BASE, out: OUT, work: path.resolve(WORK) });
