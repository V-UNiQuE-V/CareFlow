/**
 * Demo video: the end-to-end discharge of CF-DEMO-001, shown role by role.
 *   BASE=http://localhost:3300 PATIENT_TOKEN=<token> FFMPEG=<path> WORK=<dir> node tools/video/demo.mjs
 * The server must run on a freshly seeded database (node tools/video/seed-video-db.mjs data/video.db) with LLM_MODE=fixture.
 */
import path from "node:path";
import { build } from "./lib.mjs";

const BASE = process.env.BASE ?? "http://localhost:3300";
const TOKEN = process.env.PATIENT_TOKEN;
const WORK = process.env.WORK ?? "data/video-work";
const OUT = process.env.OUT ?? "docs/demo/careflow-demo.mp4";
const CASE = "/case/CF-DEMO-001";
const DOC = "u-doc-mehta", NURSE = "u-nurse-das", BILL = "u-bill-rao", ADMIN = "u-admin-sen";
const PHONE = { phone: { w: 390, h: 760 } };
const saved = (h, t) => h.page.getByRole("status").filter({ hasText: t }).first().waitFor({ timeout: 15000 });
const card = (html) => ({ type: "card", html });
const app = (role, start, steps, extra = {}) => ({ type: "app", role, start, steps, ...extra });
const btn = (h, name) => h.page.getByRole("button", { name });

const C1 = "01 · Sign in", C2 = "02 · The doctor", C3 = "03 · The nurse", C4 = "04 · Billing";
const C5 = "05 · Patient and family", C6 = "06 · Discharge desk", C7 = "07 · What we proved";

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
    chapter: "Demo · end to end",
    text: "This is CareFlow, followed from a doctor's request to a confirmed discharge, role by role. Everything you see uses synthetic data.",
    visual: card(`<h1>Care<b>Flow</b></h1><p class="sub" style="margin-top:28px">One discharge case. Every role. End to end.</p><p class="sub" style="margin-top:46px;font-size:26px">Prototype · synthetic data only · not clinically validated</p>`),
  },
  {
    chapter: C1,
    text: "There is no password in this prototype. A role switcher stands in for sign-in, and each person sees only their own department's work.",
    visual: app(null, "/", async (h) => {
      await h.hover(h.page.getByText("Nurse Priya Das (demo)"));
      await h.hover(h.page.getByText("Sneha Rao, Billing (demo)"));
      await h.hover(h.page.getByText("Dr. Kavya Mehta (demo)"));
    }),
  },
  {
    chapter: C2,
    text: "Dr. Mehta, the doctor, opens her dashboard. Three clinical tasks are waiting: the decision, the discharge summary, and the patient instructions.",
    visual: app(DOC, "/", async (h) => {
      await h.hover(h.page.getByText("Clinical discharge decision").first());
      await h.hover(h.page.getByText("Patient discharge instructions").first());
    }),
  },
  {
    chapter: C2,
    text: "First she records the clinical decision. This is always a doctor's decision. The AI never makes it.",
    visual: app(DOC, `${CASE}/documents`, async (h) => {
      await h.click(btn(h, "Record decision: fit for discharge"), 400);
      await saved(h, "Clinical discharge decision recorded.");
      await h.pause(900);
    }),
  },
  {
    chapter: C2,
    text: "Then she asks AI for a first draft of the summary. It arrives labelled as an AI draft, not approved, and anything the record does not contain is listed as missing, never invented.",
    visual: app(DOC, `${CASE}/documents`, async (h) => {
      await h.click(btn(h, "Draft with AI as version 1"), 400);
      await saved(h, "AI draft saved");
      await h.pause(1500);
      await h.scroll(380, 1800);
    }),
  },
  {
    chapter: C2,
    text: "The draft is mostly gaps, so she rejects it and gives a reason. The rejected draft stays in the history.",
    visual: app(DOC, `${CASE}/documents`, async (h) => {
      await h.click(btn(h, "Reject with a reason…"), 500);
      await h.type(h.page.getByLabel("Why is this draft rejected?"), "Too many gaps. I will write the summary myself.");
      await h.click(btn(h, "Reject version 1"), 400);
      await h.page.getByText("Too many gaps").first().waitFor({ timeout: 15000 });
      await h.pause(1200);
    }),
  },
  {
    chapter: C2,
    text: "She writes the summary herself and approves it. Only now is it the official version, and only a doctor can do this.",
    visual: app(DOC, `${CASE}/documents?doc=discharge_summary`, (h) =>
      approveFlow(h, "Discharge summary", "Synthetic demo summary: admitted with a chest infection, treated, and stable. Medicines and follow-up as written by the doctor."),
    ),
  },
  {
    chapter: C2,
    text: "The patient instructions follow the same path: written by the doctor, approved by the doctor.",
    visual: app(DOC, `${CASE}/documents?doc=patient_instructions`, (h) =>
      approveFlow(h, "Patient instructions", "Synthetic demo instructions: rest, take medicines as prescribed, and return to the ward if you feel worse."),
    ),
  },
  {
    chapter: C3,
    text: "Now the nurse. The checklist has six items, and nursing clearance stays locked until every one is closed.",
    visual: app(NURSE, `${CASE}/nursing`, async (h) => {
      await h.hover(h.page.getByText("Still open before it can be given:"));
      await h.pause(800);
    }),
  },
  {
    chapter: C3,
    text: "She marks each item done. Every tick is recorded with her name and the time.",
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
    chapter: C3,
    text: "A nurse cannot approve a clinical document. The button is simply not offered, and the server would refuse it anyway.",
    visual: app(NURSE, `${CASE}/documents`, async (h) => {
      await h.hover(h.page.getByText("Only a doctor can write, approve or reject discharge documents."));
      await h.pause(1200);
    }),
  },
  {
    chapter: C4,
    text: "Billing sees the charges, and a five thousand rupee payment that was recorded but not verified. It is shown, but not counted as paid.",
    visual: app(BILL, `${CASE}/billing`, async (h) => {
      await h.hover(h.page.getByText("recorded but not verified").first());
      await h.pause(900);
      await h.scroll(420, 900);
    }),
  },
  {
    chapter: C4,
    text: "She prepares the final bill, then verifies the payment after checking it. Only now does it count.",
    visual: app(BILL, `${CASE}/billing`, async (h) => {
      await h.click(btn(h, "Mark final bill prepared"), 400);
      await saved(h, "Final bill marked prepared.");
      await h.pause(500);
      await h.click(btn(h, "Verify ₹5,000.00 received"), 400);
      await saved(h, "It now counts as paid");
      await h.pause(900);
    }),
  },
  {
    chapter: C4,
    text: "The remaining balance is recorded and verified too. With nothing outstanding, billing grants financial clearance.",
    visual: app(BILL, `${CASE}/billing`, async (h) => {
      const pay = h.page.locator('section[aria-labelledby="payments"]');
      await h.type(pay.getByLabel("Amount (₹)"), "12,250");
      await pay.getByLabel("Method").selectOption("card");
      await h.pause(300);
      await h.click(pay.getByRole("button", { name: "Record payment" }), 400);
      await saved(h, "recorded as not verified");
      await h.pause(500);
      await h.click(btn(h, "Verify ₹12,250.00 received"), 400);
      await saved(h, "It now counts as paid");
      await h.pause(500);
      await h.click(btn(h, "Grant financial clearance"), 400);
      await saved(h, "Financial clearance granted.");
      await h.pause(900);
    }),
  },
  {
    chapter: C5,
    text: "Meanwhile the patient's family can open a private link on a phone. It shows progress in plain steps, and only the documents a doctor has approved.",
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
    chapter: C5,
    text: "An optional explanation puts the same status in simple words. It is labelled as AI, and it can never say the patient is ready to leave.",
    visual: app(
      null,
      `/p/${TOKEN}`,
      async (h) => {
        await h.scroll(250, 600);
        await h.click(btn(h, /Explain my progress/), 400);
        await h.pause(2500);
        await h.scroll(250, 1500);
      },
      PHONE,
    ),
  },
  {
    chapter: C3,
    text: "With the checklist closed, the nurse submits nursing clearance.",
    visual: app(NURSE, `${CASE}/nursing`, async (h) => {
      await h.click(btn(h, "Submit nursing clearance"), 400);
      await saved(h, "Nursing clearance submitted.");
      await h.pause(1200);
    }),
  },
  {
    chapter: C6,
    text: "At the discharge desk, the case now reads ready for checkout. The workflow engine found nothing missing. Nobody typed it in, and the AI had no say.",
    visual: app(ADMIN, `${CASE}/checkout`, async (h) => {
      await h.hover(h.page.getByRole("heading", { name: "Ready for checkout" }));
      await h.pause(1500);
      await h.scroll(300, 1200);
    }),
  },
  {
    chapter: C6,
    text: "Only the discharge desk can confirm, in two deliberate steps, so a mis-click cannot discharge a patient.",
    visual: app(ADMIN, `${CASE}/checkout`, async (h) => {
      await h.click(btn(h, "Discharge Meera Nair…"), 700);
      await h.click(btn(h, "Confirm discharge of Meera Nair"), 500);
      await h.page.getByRole("heading", { name: "Discharged", exact: true }).waitFor({ timeout: 15000 });
      await h.pause(1500);
    }),
  },
  {
    chapter: C6,
    text: "The case is now discharged and locked. Reopening it needs a reason, and without one the server refuses.",
    visual: app(ADMIN, `${CASE}/checkout`, async (h) => {
      await h.click(btn(h, "Reopen this case…"), 500);
      await h.click(btn(h, "Reopen case"), 600);
      await h.page.getByRole("alert").filter({ hasText: "A reason is required" }).waitFor({ timeout: 10000 });
      await h.pause(1400);
    }),
  },
  {
    chapter: C6,
    text: "With a reason, the case goes back into progress, and both actions are recorded.",
    visual: app(ADMIN, `${CASE}/checkout`, async (h) => {
      await h.click(btn(h, "Reopen this case…"), 500);
      await h.type(h.page.getByLabel("Why is this case reopened?"), "Pharmacy refund was missed (demo)");
      await h.click(btn(h, "Reopen case"), 600);
      await h.pause(1600);
    }),
  },
  {
    chapter: C6,
    text: "Everything is in the history: who did it, when, and why. Entries are never edited or removed.",
    visual: app(ADMIN, `${CASE}/history`, async (h) => {
      await h.pause(900);
      await h.scroll(420, 1300);
      await h.scroll(420, 1300);
    }),
  },
  {
    chapter: C7,
    text: "If AI is switched off, every task above still works by hand. That is scenario E, and it is tested.",
    visual: card(`<h2>AI off? Nothing breaks.</h2><p class="sub">Every AI control says it is off. The doctor, nurse, billing and discharge desk finish the whole discharge by hand.</p><div style="margin-top:34px"><span class="pill">LLM_MODE unset = off</span><span class="pill o">tested end to end</span></div>`),
  },
  {
    chapter: C7,
    text: "All eight scenarios from the brief are covered by automated tests, from a successful discharge to an unverified payment.",
    visual: card(`<h2>Eight scenarios, all tested</h2><table><tr><td>A</td><td>Successful discharge</td></tr><tr><td>B · C</td><td>Nursing or financial clearance missing, so checkout is blocked</td></tr><tr><td>D</td><td>Unauthorized approval is refused</td></tr><tr><td>E</td><td>AI unavailable, the work continues</td></tr><tr><td>F</td><td>AI draft waits for a doctor</td></tr><tr><td>G · H</td><td>History is kept · unverified payment never counts</td></tr></table>`),
  },
  {
    chapter: C7,
    text: "CareFlow organises, assigns, tracks and coordinates. The final decision always stays with the people.",
    visual: card(`<h1 style="font-size:96px">Care<b>Flow</b></h1><p class="sub" style="margin-top:26px">Smarter coordination. Smoother discharge.</p><p class="sub" style="margin-top:40px;font-size:26px">Prototype · synthetic data only · not clinically validated</p>`),
  },
];

if (!TOKEN) throw new Error("set PATIENT_TOKEN (printed by the seed)");
await build({ name: "demo", segments, base: BASE, out: OUT, work: path.resolve(WORK) });
