/**
 * Plain screen recording of the end-to-end discharge, role by role, with a voice-over. No captions, titles or frames:
 * it looks like someone recorded their screen while talking.
 *   BASE=http://localhost:3304 PATIENT_TOKEN=<token> FFMPEG=<path> node tools/video/screen.mjs
 * Needs a freshly seeded database and LLM_MODE=fixture (see run-fresh.sh).
 * Voice: Indian-English female via the `edge-tts` Python package (sends the narration TEXT to Microsoft's speech service).
 *   EDGE_VOICE (default en-IN-NeerjaNeural), EDGE_RATE (default -4%).
 */
import { chromium } from "@playwright/test";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const BASE = process.env.BASE ?? "http://localhost:3304";
const TOKEN = process.env.PATIENT_TOKEN;
if (!TOKEN) throw new Error("set PATIENT_TOKEN (printed by the seed)");
const FFMPEG = process.env.FFMPEG || "ffmpeg";
const WORK = path.resolve(process.env.WORK ?? "data/video-work-screen");
const OUT = path.resolve(process.env.OUT ?? "docs/demo/careflow-walkthrough.mp4");
const VOICE = process.env.EDGE_VOICE || "en-IN-NeerjaNeural";
const RATE = process.env.EDGE_RATE ?? "-4%";
const VW = 1600, VH = 900;
const CASE = "/case/CF-DEMO-001";
const DOC = "u-doc-mehta", NURSE = "u-nurse-das", BILL = "u-bill-rao", ADMIN = "u-admin-sen";

rmSync(WORK, { recursive: true, force: true });
mkdirSync(path.join(WORK, "rec"), { recursive: true });

// ───────────── helpers ─────────────
const ffDuration = (file) => {
  const r = spawnSync(FFMPEG, ["-i", file], { encoding: "utf8" });
  const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(r.stderr);
  if (!m) throw new Error("no duration for " + file);
  return +m[1] * 3600 + +m[2] * 60 + +m[3];
};
function narrate(i, text) {
  const txt = path.join(WORK, `n${i}.txt`), mp3 = path.join(WORK, `n${i}.mp3`), wav = path.join(WORK, `n${i}.wav`);
  writeFileSync(txt, text, "utf8");
  execFileSync("python", ["-m", "edge_tts", "--voice", VOICE, `--rate=${RATE}`, "--file", txt, "--write-media", mp3], { stdio: "pipe" });
  execFileSync(FFMPEG, ["-loglevel", "error", "-y", "-i", mp3, "-ar", "48000", "-ac", "1", wav]);
  return { wav, dur: ffDuration(wav) };
}

const CURSOR_JS = `(() => {
  const mk = () => {
    if (document.getElementById("cf-cursor")) return;
    const c = document.createElement("div"); c.id = "cf-cursor";
    c.style.cssText = "position:fixed;z-index:2147483647;pointer-events:none;width:26px;height:26px;left:-50px;top:-50px";
    c.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M3 2l7 18 2.6-7.4L20 10z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.documentElement.appendChild(c);
    const r = document.createElement("div"); r.id = "cf-ripple";
    r.style.cssText = "position:fixed;z-index:2147483646;pointer-events:none;width:44px;height:44px;border-radius:50%;border:3px solid #3a8fb7;opacity:0;left:-50px;top:-50px";
    document.documentElement.appendChild(r);
    addEventListener("mousemove", (e) => { c.style.left = e.clientX - 3 + "px"; c.style.top = e.clientY - 2 + "px"; }, true);
    addEventListener("mousedown", (e) => { r.style.left = e.clientX - 22 + "px"; r.style.top = e.clientY - 22 + "px"; r.animate([{opacity:.9,transform:"scale(.4)"},{opacity:0,transform:"scale(1.5)"}],{duration:520}); }, true);
  };
  mk(); document.addEventListener("DOMContentLoaded", mk);
})();`;

const browser = await chromium.launch({ channel: "chromium" });
const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, recordVideo: { dir: path.join(WORK, "rec"), size: { width: VW, height: VH } } });
await ctx.addInitScript(CURSOR_JS);
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
const T0 = Date.now();
const now = () => (Date.now() - T0) / 1000;

let pos = { x: 800, y: 450 };
const pause = (s) => page.waitForTimeout(s * 1000);
async function moveTo(loc) {
  await loc.first().scrollIntoViewIfNeeded();
  const b = await loc.first().boundingBox();
  if (!b) return;
  const x = b.x + Math.min(b.width / 2, 120), y = b.y + b.height / 2;
  await page.mouse.move(x, y, { steps: 28 });
  pos = { x, y };
}
const hover = async (loc, s = 0.8) => { await moveTo(loc); await pause(s); };
const click = async (loc, s = 0.5) => { await moveTo(loc); await pause(0.25); await loc.first().click(); await pause(s); };
const typeIn = async (loc, text) => { await moveTo(loc); await loc.first().click(); await loc.first().pressSequentially(text, { delay: 28 }); await pause(0.4); };
const scroll = async (dy, s = 1.1) => { await page.mouse.wheel(0, dy); await pause(s); };
const as = async (uid) => { await ctx.clearCookies(); if (uid) await ctx.addCookies([{ name: "cf_uid", value: uid, url: BASE }]); };
const go = async (p) => { await page.goto(BASE + p, { waitUntil: "domcontentloaded" }); await page.getByRole("heading").first().waitFor(); await pause(0.9); };
const btn = (name) => page.getByRole("button", { name });
const saved = (t) => page.getByRole("status").filter({ hasText: t }).first().waitFor({ timeout: 15000 });

const approveFlow = async (label, text) => {
  await typeIn(page.getByLabel(label, { exact: true }), text);
  await click(btn(/^Save as draft version \d+$/), 0.4);
  await btn(/^Approve version \d+ as official$/).waitFor();
  await pause(0.8);
  await click(btn(/^Approve version \d+ as official$/), 0.4);
  await page.getByText(/approved by/).first().waitFor();
  await pause(1.2);
};

// ───────────── storyboard: spoken text + what happens on screen ─────────────
const S = [
  {
    say: "Hi. This is CareFlow, a prototype that helps a hospital coordinate a patient's discharge. Everything you see uses made-up patients. I'll follow one discharge from the doctor's first request to the patient leaving, and show what each person does.",
    run: async () => {
      await as(null);
      await go("/");
      await hover(page.getByText("Nurse Priya Das (demo)"), 0.6);
      await hover(page.getByText("Sneha Rao, Billing (demo)"), 0.6);
    },
  },
  {
    say: "There is no password here. A role switcher stands in for sign-in, and each person sees only their own department's work. Let's start as the doctor, Dr. Mehta.",
    run: async () => {
      await hover(page.getByText("Dr. Kavya Mehta (demo)"), 0.8);
      await as(DOC);
      await go("/");
      await hover(page.getByText("Clinical discharge decision").first(), 0.6);
    },
  },
  {
    say: "Her dashboard shows three clinical tasks waiting. Let's open the case for Meera Nair. Every task for this discharge is on one screen, with an owner, a status, and a plain list of why she is not ready yet.",
    run: async () => {
      await go(CASE);
      await scroll(300, 1.2);
      await scroll(-300, 0.8);
    },
  },
  {
    say: "First, the doctor records her clinical decision that the patient is fit for discharge. This is always the doctor's decision. The AI never makes it.",
    run: async () => {
      await go(CASE + "/documents");
      await click(btn("Record decision: fit for discharge"), 0.4);
      await saved("Clinical discharge decision recorded.");
      await pause(0.8);
    },
  },
  {
    say: "Next she can ask the AI for a first draft of the discharge summary. It's marked clearly as an AI draft, not approved, and anything the record doesn't contain is listed as missing instead of being made up.",
    run: async () => {
      await click(btn("Draft with AI as version 1"), 0.4);
      await saved("AI draft saved");
      await pause(1.2);
      await scroll(380, 1.5);
    },
  },
  {
    say: "This draft is mostly gaps, so she rejects it and gives a reason. The rejected draft stays in the history, and the AI can never approve its own work.",
    run: async () => {
      await click(btn("Reject with a reason…"), 0.5);
      await typeIn(page.getByLabel("Why is this draft rejected?"), "Too many gaps. I will write the summary myself.");
      await click(btn("Reject version 1"), 0.4);
      await page.getByText("Too many gaps").first().waitFor();
      await pause(1);
    },
  },
  {
    say: "She'll write it herself. And she doesn't have to type: there's a button to speak instead, which turns her voice into text in the box. It only fills the box. Nothing is saved until she presses save.",
    run: async () => {
      await go(CASE + "/documents?doc=discharge_summary");
      await hover(btn("Speak instead of typing"), 1.8);
    },
  },
  {
    say: "She writes the summary, saves it as a draft, and approves it. Only now is it the official version, and only a doctor can do this.",
    run: () => approveFlow("Discharge summary", "Synthetic demo summary: admitted with a chest infection, treated, and stable. Medicines and follow-up as written by the doctor."),
  },
  {
    say: "The patient's home-care instructions go the same way: written by the doctor, approved by the doctor.",
    run: async () => {
      await go(CASE + "/documents?doc=patient_instructions");
      await approveFlow("Patient instructions", "Synthetic demo instructions: rest, take medicines as prescribed, and return to the ward if you feel worse.");
    },
  },
  {
    say: "Now let's look from the discharge desk. Nobody has updated a status by hand. The system re-checked the whole case, and it lists exactly what is still missing and who owns each item. Checkout stays blocked.",
    run: async () => {
      await as(ADMIN);
      await go(CASE + "/checkout");
      await hover(page.getByRole("heading", { name: "Checkout is blocked" }), 1.2);
      await scroll(300, 1.4);
    },
  },
  {
    say: "Over to the nurse. The checklist has six items, and nursing clearance stays locked until every one is closed. She marks each item done, and every tick is recorded with her name and the time.",
    run: async () => {
      await as(NURSE);
      await go(CASE + "/nursing");
      const b = btn(/^Mark done: /);
      for (let left = await b.count(); left > 0; left--) {
        await click(b.first(), 0.3);
        await page.waitForFunction((n) => document.querySelectorAll('button[aria-label^="Mark done: "]').length === n, left - 1, { timeout: 15000 });
      }
      await pause(0.8);
    },
  },
  {
    say: "A nurse can't approve a clinical document. The button simply isn't offered, and the server would refuse it anyway.",
    run: async () => {
      await go(CASE + "/documents");
      await hover(page.getByText("Only a doctor can write, approve or reject discharge documents."), 1.5);
    },
  },
  {
    say: "Now billing. Sneha sees the charges, and a payment of five thousand rupees that was recorded but not verified. It's shown, but it is not counted as paid until she checks it.",
    run: async () => {
      await as(BILL);
      await go(CASE + "/billing");
      await hover(page.getByText("recorded but not verified").first(), 1);
      await scroll(420, 1);
    },
  },
  {
    say: "She prepares the final bill, then verifies the payment. Only now does it count. Then she records the remaining balance, verifies that too, and with nothing outstanding, grants financial clearance.",
    run: async () => {
      await click(btn("Mark final bill prepared"), 0.4);
      await saved("Final bill marked prepared.");
      await click(btn("Verify ₹5,000.00 received"), 0.4);
      await saved("It now counts as paid");
      const pay = page.locator('section[aria-labelledby="payments"]');
      await typeIn(pay.getByLabel("Amount (₹)"), "12,250");
      await pay.getByLabel("Method").selectOption("card");
      await click(pay.getByRole("button", { name: "Record payment" }), 0.4);
      await saved("recorded as not verified");
      await click(btn("Verify ₹12,250.00 received"), 0.4);
      await saved("It now counts as paid");
      await click(btn("Grant financial clearance"), 0.4);
      await saved("Financial clearance granted.");
      await pause(0.9);
    },
  },
  {
    say: "Meanwhile, the patient's family can open a private link. It shows progress in plain steps, and only the documents a doctor has approved. It can't be edited.",
    run: async () => {
      await as(null);
      await go(`/p/${TOKEN}`);
      await scroll(320, 1.3);
      await scroll(320, 1.3);
      await scroll(-640, 0.6);
    },
  },
  {
    say: "With the checklist closed and billing cleared, the nurse submits nursing clearance.",
    run: async () => {
      await as(NURSE);
      await go(CASE + "/nursing");
      await click(btn("Submit nursing clearance"), 0.4);
      await saved("Nursing clearance submitted.");
      await pause(1);
    },
  },
  {
    say: "Back at the discharge desk, the case now reads ready for checkout. The workflow engine found nothing missing. Nobody typed that in, and the AI had no say.",
    run: async () => {
      await as(ADMIN);
      await go(CASE + "/checkout");
      await hover(page.getByRole("heading", { name: "Ready for checkout" }), 1.6);
      await scroll(300, 1.2);
      await scroll(-300, 0.6);
    },
  },
  {
    say: "Only the discharge desk can confirm, in two deliberate steps, so a mis-click can't discharge a patient.",
    run: async () => {
      await click(btn("Discharge Meera Nair…"), 0.7);
      await click(btn("Confirm discharge of Meera Nair"), 0.5);
      await page.getByRole("heading", { name: "Discharged", exact: true }).waitFor();
      await pause(1.2);
    },
  },
  {
    say: "The case is now discharged and locked. Reopening it needs a reason. Without one, the system refuses. With a reason, the case goes back into progress, and both actions are recorded.",
    run: async () => {
      await click(btn("Reopen this case…"), 0.5);
      await click(btn("Reopen case"), 0.6);
      await page.getByRole("alert").filter({ hasText: "A reason is required" }).waitFor();
      await pause(1);
      await typeIn(page.getByLabel("Why is this case reopened?"), "Pharmacy refund was missed (demo)");
      await click(btn("Reopen case"), 1.4);
    },
  },
  {
    say: "And everything is in the history: who did it, when, and why. Entries are never edited or removed. That's the whole flow. People make every decision, and the system does the checking, the tracking and the record keeping. Thanks for watching.",
    run: async () => {
      await go(CASE + "/history");
      await scroll(420, 1.4);
      await scroll(420, 1.4);
      await scroll(-840, 1);
    },
  },
];

// ───────────── record ─────────────
const GAP = 0.5;
const marks = [];
for (let i = 0; i < S.length; i++) {
  const { wav, dur } = narrate(i, S[i].say);
  const start = now() + 0.2;
  marks.push({ wav, start });
  try {
    await S[i].run();
  } catch (e) {
    console.log(`!! segment ${i} step failed: ${e.message.split("\n")[0]}`);
  }
  const wait = start + dur + GAP - now();
  if (wait > 0) await pause(wait);
  console.log(`  ${String(i).padStart(2, "0")} ${dur.toFixed(1)}s narration, ended at ${now().toFixed(1)}s`);
}
await pause(1.5);
const total = now();
await ctx.close();
await browser.close();

// ───────────── mix ─────────────
const webm = (await import("node:fs")).readdirSync(path.join(WORK, "rec")).filter((f) => f.endsWith(".webm"))[0];
if (!webm) throw new Error("no video was recorded");
const inputs = ["-i", path.join(WORK, "rec", webm), ...marks.flatMap((m) => ["-i", m.wav])];
const delays = marks.map((m, i) => `[${i + 1}:a]adelay=${Math.round(m.start * 1000)}|${Math.round(m.start * 1000)}[a${i}]`);
const mix = `${delays.join(";")};${marks.map((_, i) => `[a${i}]`).join("")}amix=inputs=${marks.length}:normalize=0:dropout_transition=0[a]`;
mkdirSync(path.dirname(OUT), { recursive: true });
execFileSync(FFMPEG, [
  "-loglevel", "error", "-y", ...inputs,
  "-filter_complex", `[0:v]fps=30,format=yuv420p[v];${mix}`,
  "-map", "[v]", "-map", "[a]", "-t", total.toFixed(2),
  "-c:v", "libx264", "-crf", "22", "-preset", "medium", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", OUT,
]);
console.log(`wrote ${OUT} (${total.toFixed(0)}s)`);
