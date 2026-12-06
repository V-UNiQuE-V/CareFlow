/**
 * Read-only visual tour of a deployed CareFlow: opens each screen as each role, scrolls through it slowly, changes nothing.
 *   SITE=https://care-flow-vv.vercel.app node tools/tour-live-site.mjs
 * The browser opens maximised so the whole page fits your screen. Optional: PATIENT_TOKEN=<token> adds the patient page.
 */
import { chromium } from "@playwright/test";

const SITE = (process.env.SITE ?? "").replace(/\/$/, "");
if (!SITE) throw new Error("set SITE=https://...");
const CASE = "/case/CF-DEMO-001";
const browser = await chromium.launch({ channel: "msedge", headless: false, args: ["--start-maximized"] });
const ctx = await browser.newContext({ viewport: null }); // null = use the real window size
const page = await ctx.newPage();
page.setDefaultTimeout(30000);

const wait = (ms) => page.waitForTimeout(ms);
const as = async (uid) => { await ctx.clearCookies(); if (uid) await ctx.addCookies([{ name: "cf_uid", value: uid, url: SITE }]); };

async function show(label, path, hold = 1800) {
  const t = Date.now();
  await page.goto(SITE + path, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading").first().waitFor();
  const ms = Date.now() - t;
  console.log(`${label.padEnd(44)} ${(ms / 1000).toFixed(1)}s`);
  await wait(hold);
  // scroll down in steps, then back up
  const h = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  const steps = Math.min(6, Math.ceil(h / (await page.evaluate(() => innerHeight * 0.8))));
  for (let i = 1; i <= steps; i++) {
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: "smooth" }), (h * i) / steps);
    await wait(1100);
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
  await wait(700);
}

await as(null);
await show("Sign-in (who is signing in?)", "/", 2500);

await as("u-doc-mehta");
await show("Doctor: dashboard", "/");
await show("Doctor: case overview", CASE);
await show("Doctor: documents", CASE + "/documents");

await as("u-nurse-das");
await show("Nurse: nursing checklist", CASE + "/nursing");

await as("u-bill-rao");
await show("Billing: charges, payments, balance", CASE + "/billing");

await as("u-admin-sen");
await show("Discharge desk: checkout", CASE + "/checkout");
await show("Discharge desk: history", CASE + "/history");
await show("Patients lookup", "/patients");

if (process.env.PATIENT_TOKEN) {
  await as(null);
  await show("Patient page (read-only)", `/p/${process.env.PATIENT_TOKEN}`);
}

console.log("tour finished");
await wait(2500);
await browser.close();
