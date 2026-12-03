// Visual audit: screenshots every route at desktop and phone width into the given folder. Usage: node tools/video/audit-shots.mjs <outDir> <baseUrl> <patientToken>
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
const [out, base, token] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const CASE = "/case/CF-DEMO-001";
const shots = [
  ["signin", null, "/"],
  ["dash-admin", "u-admin-sen", "/"],
  ["dash-doc", "u-doc-mehta", "/"],
  ["patients", "u-doc-mehta", "/patients"],
  ["case", "u-admin-sen", CASE],
  ["history", "u-admin-sen", `${CASE}/history`],
  ["documents", "u-doc-mehta", `${CASE}/documents`],
  ["nursing", "u-nurse-das", `${CASE}/nursing`],
  ["billing", "u-bill-rao", `${CASE}/billing`],
  ["checkout", "u-admin-sen", `${CASE}/checkout`],
  ["patient", null, `/p/${token}`],
];
const sizes = { d: { width: 1440, height: 900 }, m: { width: 390, height: 844 } };
const browser = await chromium.launch({ channel: "chromium" });
for (const [sz, viewport] of Object.entries(sizes)) {
  for (const [name, uid, route] of shots) {
    const ctx = await browser.newContext({ viewport, colorScheme: "light" });
    if (uid) await ctx.addCookies([{ name: "cf_uid", value: uid, url: base }]);
    const page = await ctx.newPage();
    await page.goto(base + route, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading").first().waitFor();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/${sz}-${name}.png`, fullPage: false });
    await ctx.close();
  }
}
await browser.close();
console.log("done");
