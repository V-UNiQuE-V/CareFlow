/**
 * Takes the README screenshots from a running, freshly seeded production server (LLM_MODE=fixture), moving the demo case through
 * the flow so each screen is captured in a meaningful state. Viewport-sized (no tall full-page shots), no dev overlay.
 *   BASE=http://localhost:3306 PATIENT_TOKEN=<token> node tools/readme-shots.mjs   → docs/screens/readme/*.png
 */
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:3306";
const TOKEN = process.env.PATIENT_TOKEN;
if (!TOKEN) throw new Error("set PATIENT_TOKEN");
const OUT = "docs/screens/readme";
mkdirSync(OUT, { recursive: true });
const CASE = "/case/CF-DEMO-001";
const DOC = "u-doc-mehta", NURSE = "u-nurse-das", BILL = "u-bill-rao", ADMIN = "u-admin-sen";

const browser = await chromium.launch({ channel: "chromium" });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 2, colorScheme: "light" });
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
const as = async (uid) => { await ctx.clearCookies(); if (uid) await ctx.addCookies([{ name: "cf_uid", value: uid, url: BASE }]); };
const go = async (p) => { await page.goto(BASE + p, { waitUntil: "domcontentloaded" }); await page.getByRole("heading").first().waitFor(); await page.waitForTimeout(700); };
const btn = (n) => page.getByRole("button", { name: n });
const saved = (t) => page.getByRole("status").filter({ hasText: t }).first().waitFor();
const shot = async (name) => { await page.waitForTimeout(400); await page.screenshot({ path: `${OUT}/${name}.png` }); console.log("shot", name); };

// 1. overview: not ready, eight tasks
await as(ADMIN); await go(CASE); await shot("case-overview");

// 2. AI draft waiting for a doctor
await as(DOC); await go(CASE + "/documents");
await btn("Record decision: fit for discharge").click(); await saved("Clinical discharge decision recorded.");
await btn(/Draft with AI as version/).click(); await saved("AI draft saved");
await page.getByText(/AI draft, not approved/i).first().scrollIntoViewIfNeeded();
await page.evaluate(() => window.scrollBy(0, -140));
await shot("ai-draft");
await btn("Reject with a reason…").click();
await page.getByLabel("Why is this draft rejected?").fill("Too many gaps. I will write the summary myself.");
await btn("Reject version 1").click();
await page.getByText("Too many gaps").first().waitFor();

// doctor writes and approves both documents (so billing and checkout states are realistic)
const approve = async (path, label, text) => {
  await go(path);
  await page.getByLabel(label, { exact: true }).fill(text);
  await btn(/^Save as draft version \d+$/).click();
  await btn(/^Approve version \d+ as official$/).click();
  await page.getByText(/approved by/).first().waitFor();
};
await approve(CASE + "/documents?doc=discharge_summary", "Discharge summary", "Synthetic demo summary: admitted with a chest infection, treated, and stable.");
await approve(CASE + "/documents?doc=patient_instructions", "Patient instructions", "Synthetic demo instructions: rest, take medicines as prescribed.");

// 3. nursing: checklist half done
await as(NURSE); await go(CASE + "/nursing");
for (let i = 0; i < 3; i++) {
  const left = await btn(/^Mark done: /).count();
  await btn(/^Mark done: /).first().click();
  await page.waitForFunction((n) => document.querySelectorAll('button[aria-label^="Mark done: "]').length === n, left - 1);
}
await shot("nursing");

// 4. billing: an unverified payment is not counted
await as(BILL); await go(CASE + "/billing");
await page.getByText("recorded but not verified").first().scrollIntoViewIfNeeded();
await page.evaluate(() => window.scrollBy(0, -120));
await shot("billing");

// finish the flow
await btn("Mark final bill prepared").click(); await saved("Final bill marked prepared.");
await btn("Verify ₹5,000.00 received").click(); await saved("It now counts as paid");
const pay = page.locator('section[aria-labelledby="payments"]');
await pay.getByLabel("Amount (₹)").fill("12,250"); await pay.getByLabel("Method").selectOption("card");
await pay.getByRole("button", { name: "Record payment" }).click(); await saved("recorded as not verified");
await btn("Verify ₹12,250.00 received").click(); await saved("It now counts as paid");
await btn("Grant financial clearance").click(); await saved("Financial clearance granted.");
await as(NURSE); await go(CASE + "/nursing");
while (await btn(/^Mark done: /).count()) {
  const left = await btn(/^Mark done: /).count();
  await btn(/^Mark done: /).first().click();
  await page.waitForFunction((n) => document.querySelectorAll('button[aria-label^="Mark done: "]').length === n, left - 1);
}
await btn("Submit nursing clearance").click(); await saved("Nursing clearance submitted.");

// 5. checkout: ready
await as(ADMIN); await go(CASE + "/checkout");
await page.getByRole("heading", { name: "Ready for checkout" }).waitFor();
await shot("checkout");

// 6. patient view (phone-width, as families see it)
await as(null);
const phone = await browser.newContext({ viewport: { width: 400, height: 820 }, deviceScaleFactor: 2 });
const pp = await phone.newPage();
await pp.goto(`${BASE}/p/${TOKEN}`, { waitUntil: "domcontentloaded" });
await pp.getByRole("heading").first().waitFor(); await pp.waitForTimeout(600);
await pp.screenshot({ path: `${OUT}/patient-view.png` }); console.log("shot patient-view");
await browser.close();
