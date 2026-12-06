/**
 * "Real screen recording" demo: opens a normal visible Edge window (tabs and address bar included) on the site, drives the whole
 * discharge role by role, records that window with ffmpeg (gdigrab), and lays an Indian-English voice-over on top.
 *   SITE=https://care-flow-vv.vercel.app PATIENT_TOKEN=<token> FFMPEG=<path> node tools/video/live-record.mjs
 * Windows only. Needs a freshly seeded database behind SITE. Do not touch the mouse, keyboard or other windows while it records,
 * and close notifications: it records the screen area where the browser window sits.
 * Voice: edge-tts (pip install --user edge-tts) sends the narration TEXT to Microsoft's speech service. EDGE_VOICE, EDGE_RATE override.
 * Env: OUT (default docs/demo/careflow-live-demo.mp4), WORK, W/H (output size, default 1280x720), PROBE=1 saves one frame and exits.
 */
import { chromium } from "@playwright/test";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const SITE = (process.env.SITE ?? "").replace(/\/$/, "");
if (!SITE) throw new Error("set SITE=https://...");
const TOKEN = process.env.PATIENT_TOKEN;
if (!TOKEN && !process.env.PROBE) throw new Error("set PATIENT_TOKEN (printed by the seed)");
const FFMPEG = process.env.FFMPEG || "ffmpeg";
const WORK = path.resolve(process.env.WORK ?? "data/video-work-live");
const OUT = path.resolve(process.env.OUT ?? "docs/demo/careflow-live-demo.mp4");
const VOICE = process.env.EDGE_VOICE || "en-IN-NeerjaNeural";
const RATE = process.env.EDGE_RATE ?? "+3%";
const OW = Number(process.env.W ?? 1280), OH = Number(process.env.H ?? 720);
const CASE = "/case/CF-DEMO-001";
const DOC = "u-doc-mehta", NURSE = "u-nurse-das", BILL = "u-bill-rao", ADMIN = "u-admin-sen";

rmSync(WORK, { recursive: true, force: true });
mkdirSync(WORK, { recursive: true });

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
    c.style.cssText = "position:fixed;z-index:2147483647;pointer-events:none;width:24px;height:24px;left:-50px;top:-50px";
    c.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24"><path d="M3 2l7 18 2.6-7.4L20 10z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.documentElement.appendChild(c);
    addEventListener("mousemove", (e) => { c.style.left = e.clientX - 3 + "px"; c.style.top = e.clientY - 2 + "px"; }, true);
  };
  mk(); document.addEventListener("DOMContentLoaded", mk);
})();`;

const browser = await chromium.launch({
  channel: "msedge",
  headless: false,
  args: ["--window-position=0,0", `--window-size=${OW + 12},${OH + 12}`, "--force-device-scale-factor=1", "--disable-infobars", "--no-first-run"],
});
const ctx = await browser.newContext({ viewport: null });
await ctx.addInitScript(CURSOR_JS);
const page = await ctx.newPage();
page.setDefaultTimeout(30000);
await page.goto(SITE + "/", { waitUntil: "domcontentloaded" });
await page.bringToFront();
await page.waitForTimeout(1500);

// where is the window on the real screen (physical pixels)?
const geo = await page.evaluate(() => ({ x: screenX, y: screenY, w: outerWidth, h: outerHeight, dpr: devicePixelRatio, iw: innerWidth, ih: innerHeight }));
console.log("window", JSON.stringify(geo));
const gx = Math.max(0, Math.round(geo.x * geo.dpr)), gy = Math.max(0, Math.round(geo.y * geo.dpr));
const gw = Math.round(geo.w * geo.dpr) & ~1, gh = Math.round(geo.h * geo.dpr) & ~1;

function startCapture(file) {
  const p = spawn(FFMPEG, ["-loglevel", "error", "-y", "-f", "gdigrab", "-framerate", "30", "-draw_mouse", "0", "-offset_x", String(gx), "-offset_y", String(gy), "-video_size", `${gw}x${gh}`, "-i", "desktop", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "18", "-pix_fmt", "yuv420p", file], { stdio: ["pipe", "inherit", "inherit"] });
  return p;
}
const stopCapture = (p) => new Promise((res) => { p.on("close", res); p.stdin.write("q"); });

if (process.env.PROBE) {
  const f = path.join(WORK, "probe.mp4");
  const p = startCapture(f);
  await page.waitForTimeout(2500);
  await stopCapture(p);
  execFileSync(FFMPEG, ["-loglevel", "error", "-y", "-ss", "1", "-i", f, "-frames:v", "1", path.join(WORK, "probe.png")]);
  console.log("probe frame:", path.join(WORK, "probe.png"));
  await browser.close();
  process.exit(0);
}

const pause = (s) => page.waitForTimeout(s * 1000);
const hover = async (loc, s = 0.8) => { await moveTo(loc); await pause(s); };
async function moveTo(loc) {
  await loc.first().scrollIntoViewIfNeeded();
  const b = await loc.first().boundingBox();
  if (!b) return;
  await page.mouse.move(b.x + Math.min(b.width / 2, 110), b.y + b.height / 2, { steps: 30 });
}
const click = async (loc, s = 0.5) => { await moveTo(loc); await pause(0.25); await loc.first().click(); await pause(s); };
const typeIn = async (loc, text) => { await moveTo(loc); await loc.first().click(); await loc.first().pressSequentially(text, { delay: 30 }); await pause(0.4); };
const scroll = async (dy, s = 1.1) => { await page.mouse.wheel(0, dy); await pause(s); };
const as = async (uid) => { await ctx.clearCookies(); if (uid) await ctx.addCookies([{ name: "cf_uid", value: uid, url: SITE }]); };
const go = async (p) => { await page.goto(SITE + p, { waitUntil: "domcontentloaded" }); await page.getByRole("heading").first().waitFor(); await pause(0.9); };
const btn = (name) => page.getByRole("button", { name });
const saved = (t, ms = 90000) => page.getByRole("status").filter({ hasText: t }).first().waitFor({ timeout: ms });
const approveFlow = async (label, text) => {
  await typeIn(page.getByLabel(label, { exact: true }), text);
  await click(btn(/^Save as draft version \d+$/), 0.4);
  await btn(/^Approve version \d+ as official$/).waitFor();
  await pause(0.7);
  await click(btn(/^Approve version \d+ as official$/), 0.4);
  await page.getByText(/approved by/).first().waitFor();
  await pause(1);
};

const S = [
  { say: "Hi. This is CareFlow, a prototype that helps a hospital coordinate a patient's discharge. All patients here are made up. I'll follow one discharge, and show what each person does.",
    run: async () => { await as(null); await go("/"); await hover(page.getByText("Nurse Priya Das (demo)"), 0.5); await hover(page.getByText("Sneha Rao, Billing (demo)"), 0.5); } },
  { say: "There's no password. A role switcher stands in for sign-in. I'll start as the doctor, Dr. Mehta, and open her patient, Meera Nair.",
    run: async () => { await hover(page.getByText("Dr. Kavya Mehta (demo)"), 0.8); await as(DOC); await go("/"); await go(CASE); await scroll(300, 1.2); await scroll(-300, 0.5); } },
  { say: "Every task for this discharge is on one screen, with an owner and a plain list of what's still missing. First, the doctor records her decision that the patient is fit to go. That's always a person's call.",
    run: async () => { await go(CASE + "/documents"); await click(btn("Record decision: fit for discharge"), 0.4); await saved("Clinical discharge decision recorded."); await pause(0.6); } },
  { say: "She can ask the AI for a first draft. It's labelled as a draft, not approved, and anything missing is listed as missing, never invented.",
    run: async () => { await click(btn("Draft with AI as version 1"), 0.4); await saved("AI draft saved"); await pause(1); await scroll(380, 1.6); } },
  { say: "This one is mostly gaps, so she rejects it and gives a reason. The AI can't approve its own work.",
    run: async () => { await click(btn("Reject with a reason…"), 0.5); await typeIn(page.getByLabel("Why is this draft rejected?"), "Too many gaps. I will write the summary myself."); await click(btn("Reject version 1"), 0.4); await page.getByText("Too many gaps").first().waitFor(); await pause(0.8); } },
  { say: "She writes it herself. There's even a button to speak instead of typing. Then she saves it and approves it. Only now is it the official version, and only a doctor can do that.",
    run: async () => { await go(CASE + "/documents?doc=discharge_summary"); await hover(btn("Speak instead of typing"), 1.2); await approveFlow("Discharge summary", "Synthetic demo summary: admitted with a chest infection, treated, and stable. Medicines and follow-up as written by the doctor."); } },
  { say: "The patient's home-care instructions follow the same path: written and approved by the doctor.",
    run: async () => { await go(CASE + "/documents?doc=patient_instructions"); await approveFlow("Patient instructions", "Synthetic demo instructions: rest, take medicines as prescribed, and return to the ward if you feel worse."); } },
  { say: "Now the discharge desk. Nobody updated a status by hand. The system re-checked the whole case and lists exactly what's still missing and who owns it. Checkout stays blocked.",
    run: async () => { await as(ADMIN); await go(CASE + "/checkout"); await hover(page.getByRole("heading", { name: "Checkout is blocked" }), 1.2); await scroll(300, 1.4); } },
  { say: "Next, the nurse. She closes the checklist one item at a time, and each tick is recorded with her name and the time. She can't approve a document. That button simply isn't offered to her.",
    run: async () => {
      await as(NURSE); await go(CASE + "/nursing");
      const b = btn(/^Mark done: /);
      for (let left = await b.count(); left > 0; left--) { await click(b.first(), 0.3); await page.waitForFunction((n) => document.querySelectorAll('button[aria-label^="Mark done: "]').length === n, left - 1, { timeout: 20000 }); }
      await pause(0.6);
    } },
  { say: "Billing is next. A payment of five thousand rupees is shown as recorded but not verified, and it isn't counted as paid until billing checks it.",
    run: async () => { await as(BILL); await go(CASE + "/billing"); await hover(page.getByText("recorded but not verified").first(), 1); await scroll(420, 1); } },
  { say: "She prepares the final bill, verifies that payment, records and verifies the balance, and with nothing outstanding, grants financial clearance.",
    run: async () => {
      await click(btn("Mark final bill prepared"), 0.4); await saved("Final bill marked prepared.");
      await click(btn("Verify ₹5,000.00 received"), 0.4); await saved("It now counts as paid");
      const pay = page.locator('section[aria-labelledby="payments"]');
      await typeIn(pay.getByLabel("Amount (₹)"), "12,250"); await pay.getByLabel("Method").selectOption("card");
      await click(pay.getByRole("button", { name: "Record payment" }), 0.4); await saved("recorded as not verified");
      await click(btn("Verify ₹12,250.00 received"), 0.4); await saved("It now counts as paid");
      await click(btn("Grant financial clearance"), 0.4); await saved("Financial clearance granted."); await pause(0.7);
    } },
  { say: "Meanwhile the family has a private, read-only page. It shows progress in plain steps, and only the documents a doctor approved.",
    run: async () => { await as(null); await go(`/p/${TOKEN}`); await scroll(320, 1.2); await scroll(320, 1.2); await scroll(-640, 0.4); } },
  { say: "The nurse submits her clearance, and the moment the last item is in, the case reads ready for checkout. Nobody typed that in, and the AI had no say.",
    run: async () => {
      await as(NURSE); await go(CASE + "/nursing"); await click(btn("Submit nursing clearance"), 0.4); await saved("Nursing clearance submitted."); await pause(0.6);
      await as(ADMIN); await go(CASE + "/checkout"); await hover(page.getByRole("heading", { name: "Ready for checkout" }), 1.4);
    } },
  { say: "Only the discharge desk can confirm, in two deliberate steps, so a mis-click can't discharge anyone.",
    run: async () => { await click(btn("Discharge Meera Nair…"), 0.7); await click(btn("Confirm discharge of Meera Nair"), 0.5); await page.getByRole("heading", { name: "Discharged", exact: true }).waitFor(); await pause(1); } },
  { say: "The case is now locked. Reopening it needs a reason. Without one, the system refuses. With one, it goes back into progress.",
    run: async () => {
      await click(btn("Reopen this case…"), 0.5); await click(btn("Reopen case"), 0.6);
      await page.getByRole("alert").filter({ hasText: "A reason is required" }).waitFor(); await pause(0.8);
      await typeIn(page.getByLabel("Why is this case reopened?"), "Pharmacy refund was missed (demo)"); await click(btn("Reopen case"), 1.2);
    } },
  { say: "Everything is in the history: who did it, when, and why, and entries are never edited or removed. People make every decision, and the system does the checking and the record keeping. Thanks for watching.",
    run: async () => { await go(CASE + "/history"); await scroll(420, 1.3); await scroll(420, 1.3); await scroll(-840, 0.8); } },
];

// narrate everything first (so segment lengths are known), then record
const voice = S.map((s, i) => narrate(i, s.say));
const rawFile = path.join(WORK, "screen.mp4");
const cap = startCapture(rawFile);
await new Promise((r) => setTimeout(r, 1500)); // let the capture start
const T0 = Date.now() - 1000; // the capture's first frame is ~1s before this point
const now = () => (Date.now() - T0) / 1000;
await as(null); await go("/");
const marks = [];
for (let i = 0; i < S.length; i++) {
  const start = now() + 0.2;
  marks.push({ wav: voice[i].wav, start });
  try { await S[i].run(); } catch (e) { console.log(`!! segment ${i} step failed: ${e.message.split("\n")[0]}`); }
  const wait = start + voice[i].dur + 0.4 - now();
  if (wait > 0) await pause(wait);
  console.log(`  ${String(i).padStart(2, "0")} narration ${voice[i].dur.toFixed(1)}s, ended at ${now().toFixed(1)}s`);
}
await pause(1.5);
const total = now();
await stopCapture(cap);
await ctx.close();
await browser.close();

const inputs = ["-i", rawFile, ...marks.flatMap((m) => ["-i", m.wav])];
const delays = marks.map((m, i) => `[${i + 1}:a]adelay=${Math.round(m.start * 1000)}|${Math.round(m.start * 1000)}[a${i}]`);
const mix = `${delays.join(";")};${marks.map((_, i) => `[a${i}]`).join("")}amix=inputs=${marks.length}:normalize=0:dropout_transition=0,loudnorm=I=-18:TP=-2[a]`;
mkdirSync(path.dirname(OUT), { recursive: true });
execFileSync(FFMPEG, ["-loglevel", "error", "-y", ...inputs, "-filter_complex", `[0:v]crop=${OW}:${OH}:0:0,fps=30[v];${mix}`, "-map", "[v]", "-map", "[a]", "-t", total.toFixed(2), "-c:v", "libx264", "-crf", "21", "-preset", "medium", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", OUT]);
console.log(`wrote ${OUT} (${total.toFixed(0)}s)`);
