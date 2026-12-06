/**
 * Visible walkthrough of a deployed CareFlow, with timings.
 *   SITE=https://care-flow-vv.vercel.app node tools/e2e-live-site.mjs
 * Walks CF-DEMO-001 role by role. Each step reports ok / failed and how long it took.
 * Changes the data of the site it points at (synthetic demo case): reset or re-seed the database to run it again.
 */
import { chromium } from "@playwright/test";

const SITE = (process.env.SITE ?? "").replace(/\/$/, "");
if (!SITE) throw new Error("set SITE=https://...");
const CASE = "/case/CF-DEMO-001";
const SLOW = Number(process.env.SLOWMO ?? 350);
const RECORD = process.env.RECORD; // directory: record a video of the walkthrough (fixed 1440x900 window)
const browser = await chromium.launch({ channel: process.env.CHANNEL ?? "msedge", headless: process.env.HEADLESS === "1", slowMo: SLOW, args: ["--start-maximized"] });
const ctx = await browser.newContext(
  RECORD ? { viewport: { width: 1440, height: 900 }, recordVideo: { dir: RECORD, size: { width: 1440, height: 900 } } } : { viewport: null },
);
const page = await ctx.newPage();
page.setDefaultTimeout(20000);

const results = [];
const as = (uid) => ctx.clearCookies().then(() => ctx.addCookies([{ name: "cf_uid", value: uid, url: SITE }]));
const btn = (name) => page.getByRole("button", { name });
const saw = (text, t = 20000) => page.getByRole("status").filter({ hasText: text }).first().waitFor({ timeout: t });
async function go(path) {
  const t = Date.now();
  await page.goto(SITE + path, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading").first().waitFor({ timeout: 30000 });
  return Date.now() - t;
}
async function step(name, fn) {
  const t = Date.now();
  try {
    const note = await fn();
    results.push({ name, ok: true, ms: Date.now() - t, note });
    console.log(`PASS  ${name}  ${((Date.now() - t) / 1000).toFixed(1)}s${note ? "  " + note : ""}`);
  } catch (e) {
    results.push({ name, ok: false, ms: Date.now() - t, note: e.message.split("\n")[0] });
    console.log(`FAIL  ${name}  ${((Date.now() - t) / 1000).toFixed(1)}s  ${e.message.split("\n")[0]}`);
  }
}

const DOC = "u-doc-mehta", NURSE = "u-nurse-das", BILL = "u-bill-rao", ADMIN = "u-admin-sen";

await step("Open site, sign-in list shows people", async () => {
  await ctx.clearCookies();
  const ms = await go("/");
  await page.getByText("Dr. Kavya Mehta (demo)").waitFor();
  return `page load ${ms}ms`;
});

await step("Doctor: dashboard", async () => { await as(DOC); return `load ${await go("/")}ms`; });
await step("Doctor: open the case", async () => { return `load ${await go(CASE)}ms`; });
await step("Doctor: record clinical decision", async () => {
  await go(CASE + "/documents");
  await btn("Record decision: fit for discharge").click({ timeout: 8000 });
  await saw("Clinical discharge decision recorded.");
});
await step("Doctor: AI draft (live)", async () => {
  await btn(/Draft with AI as version/).click({ timeout: 8000 });
  const t = Date.now();
  await saw("AI draft saved", 120000);
  await page.getByText(/AI draft, not approved/i).first().waitFor();
  return `AI took ${((Date.now() - t) / 1000).toFixed(1)}s, labelled as draft`;
});
await step("Doctor: reject the draft with a reason", async () => {
  await btn("Reject with a reason…").click({ timeout: 8000 });
  await page.getByLabel("Why is this draft rejected?").fill("Too many gaps. I will write it myself.");
  await btn(/^Reject version \d+$/).click();
  await page.getByText("Too many gaps").first().waitFor();
});
const approve = async (path, label, text) => {
  await go(path);
  await page.getByLabel(label, { exact: true }).fill(text);
  await btn(/^Save as draft version \d+$/).click();
  await btn(/^Approve version \d+ as official$/).waitFor();
  await btn(/^Approve version \d+ as official$/).click();
  await page.getByText(/approved by/).first().waitFor();
};
await step("Doctor: write and approve discharge summary", () =>
  approve(CASE + "/documents?doc=discharge_summary", "Discharge summary", "Synthetic demo summary: admitted with a chest infection, treated and stable."));
await step("Doctor: write and approve patient instructions", () =>
  approve(CASE + "/documents?doc=patient_instructions", "Patient instructions", "Synthetic demo instructions: rest, take medicines as prescribed."));

await step("Nurse: cannot approve documents", async () => {
  await as(NURSE);
  await go(CASE + "/documents");
  await page.getByText("Only a doctor can write, approve or reject discharge documents.").waitFor();
});
await step("Nurse: close the whole checklist", async () => {
  await go(CASE + "/nursing");
  const b = btn(/^Mark done: /);
  for (let left = await b.count(); left > 0; left--) {
    await b.first().click();
    await page.waitForFunction((n) => document.querySelectorAll('button[aria-label^="Mark done: "]').length === n, left - 1);
  }
});

await step("Billing: unverified payment is shown but not counted", async () => {
  await as(BILL);
  await go(CASE + "/billing");
  await page.getByText("recorded but not verified").first().waitFor();
});
await step("Billing: prepare final bill, verify Rs 5,000", async () => {
  await btn("Mark final bill prepared").click({ timeout: 8000 });
  await saw("Final bill marked prepared.");
  await btn("Verify ₹5,000.00 received").click();
  await saw("It now counts as paid");
});
await step("Billing: record and verify the balance, grant clearance", async () => {
  const pay = page.locator('section[aria-labelledby="payments"]');
  await pay.getByLabel("Amount (₹)").fill("12,250");
  await pay.getByLabel("Method").selectOption("card");
  await pay.getByRole("button", { name: "Record payment" }).click();
  await saw("recorded as not verified");
  await btn("Verify ₹12,250.00 received").click();
  await saw("It now counts as paid");
  await btn("Grant financial clearance").click();
  await saw("Financial clearance granted.");
});

await step("Checkout is NOT ready before nursing clearance", async () => {
  await as(ADMIN);
  await go(CASE + "/checkout");
  await page.getByRole("heading", { name: "Checkout is blocked" }).waitFor();
});
await step("Nurse: submit nursing clearance", async () => {
  await as(NURSE);
  await go(CASE + "/nursing");
  await btn("Submit nursing clearance").click({ timeout: 8000 });
  await saw("Nursing clearance submitted.");
});

await step("Desk: case reads Ready for checkout", async () => {
  await as(ADMIN);
  await go(CASE + "/checkout");
  await page.getByRole("heading", { name: "Ready for checkout" }).waitFor();
});
await step("Desk: confirm discharge (two steps)", async () => {
  await btn("Discharge Meera Nair…").click();
  await btn("Confirm discharge of Meera Nair").click();
  await page.getByRole("heading", { name: "Discharged", exact: true }).waitFor();
});
await step("Desk: reopen without a reason is refused", async () => {
  await btn("Reopen this case…").click();
  await btn("Reopen case").click();
  await page.getByRole("alert").filter({ hasText: "A reason is required" }).waitFor();
});
await step("Desk: reopen with a reason", async () => {
  await page.getByLabel("Why is this case reopened?").fill("Pharmacy refund was missed (demo)");
  await btn("Reopen case").click();
  await page.waitForTimeout(1500);
});
await step("History shows the whole trail", async () => {
  await go(CASE + "/history");
  await page.getByText(/Pharmacy refund|reopen/i).first().waitFor();
});

console.log("\n=== SUMMARY ===");
const bad = results.filter((r) => !r.ok);
console.log(`${results.length - bad.length}/${results.length} steps passed`);
for (const r of bad) console.log(` - ${r.name}: ${r.note}`);
const slow = [...results].sort((a, b) => b.ms - a.ms).slice(0, 4);
console.log("slowest:", slow.map((r) => `${r.name} ${(r.ms / 1000).toFixed(1)}s`).join(" | "));
await page.waitForTimeout(4000);
await ctx.close(); // finishes the video file
await browser.close();
