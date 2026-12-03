/**
 * BUILD-PLAN 4.5: Scenarios D, H, C, B, A through the real UI and server, in the order a discharge really happens,
 * on the seeded case CF-DEMO-001 (charges ₹17,250; one unverified UPI payment of ₹5,000).
 * Server-side refusals for Sc-D are also covered in vitest (fr-05, fr-07, fr-11-checkout, permissions).
 */
import { expect, test, type Page } from "@playwright/test";

const CASE = "/case/CF-DEMO-001";
const DOC = "u-doc-mehta";
const NURSE = "u-nurse-das";
const BILL = "u-bill-rao";
const ADMIN = "u-admin-sen";

/** Demo sign-in (D-04): the role switcher sets this cookie; the server re-loads the user on every request. */
async function as(page: Page, uid: string) {
  await page.context().clearCookies();
  await page.context().addCookies([{ name: "cf_uid", value: uid, url: "http://localhost:3100" }]);
}

const section = (page: Page, id: string) => page.locator(`section[aria-labelledby="${id}"]`);
const saved = (page: Page, text: string | RegExp) => expect(page.getByRole("status").filter({ hasText: text })).toBeVisible();

test.describe.serial("Discharge of CF-DEMO-001", () => {
  test("Sc-D (FR-01, FR-05, FR-07, FR-11): roles are not offered actions they may not take", async ({ page }) => {
    await as(page, NURSE);
    await page.goto(`${CASE}/documents`);
    await expect(page.getByText("Only a doctor can write, approve or reject discharge documents.")).toBeVisible();
    await expect(page.getByRole("button", { name: /approve/i })).toHaveCount(0);

    await page.goto(`${CASE}/billing`);
    await expect(page.getByText("Only billing can change the bill.")).toBeVisible();
    await expect(page.getByRole("button", { name: /verify/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Grant financial clearance" })).toHaveCount(0);

    await as(page, DOC);
    await page.goto(`${CASE}/billing`);
    await expect(page.getByRole("button", { name: /verify/i })).toHaveCount(0);
    await page.goto(`${CASE}/nursing`);
    await expect(page.getByText("Only a nurse can update the checklist.")).toBeVisible();
  });

  test("Sc-H (FR-07): an unverified payment is not counted and does not allow financial clearance", async ({ page }) => {
    await as(page, BILL);
    await page.goto(`${CASE}/billing`);
    const summary = section(page, "summary");
    await expect(summary.getByText("Paid and verified")).toBeVisible();
    await expect(summary).toContainText("₹0.00");
    await expect(summary).toContainText("₹5,000.00 recorded but not verified. It is not counted above.");
    await expect(summary).toContainText("₹17,250.00");
    await expect(section(page, "payments").getByText("Not verified", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Grant financial clearance" })).toBeDisabled();

    // A messy or bad amount is refused before it is sent, and what was typed is kept (B-06).
    const pay = section(page, "payments");
    await pay.getByLabel("Amount (₹)").fill("-500");
    await pay.getByRole("button", { name: "Record payment" }).click();
    await expect(pay.getByRole("alert").filter({ hasText: "cannot be negative" })).toBeVisible();
    await expect(pay.getByLabel("Amount (₹)")).toHaveValue("-500");
  });

  test("Sc-C and Sc-B (FR-06, FR-07, FR-08, FR-11): checkout stays blocked while a clearance is missing", async ({ page }) => {
    // Doctor: clinical decision, then both documents written and approved (FR-03, FR-05).
    await as(page, DOC);
    await page.goto(`${CASE}/documents`);
    await page.getByRole("button", { name: "Record decision: fit for discharge" }).click();
    await saved(page, "Clinical discharge decision recorded.");
    for (const [kind, label] of [
      ["discharge_summary", "Discharge summary"],
      ["patient_instructions", "Patient instructions"],
    ]) {
      await page.goto(`${CASE}/documents?doc=${kind}`);
      await page.getByLabel(label, { exact: true }).fill(`Synthetic ${label.toLowerCase()} for the e2e run.`);
      // Version numbers are not fixed: Sc-F (00-sc-f-ai-review.spec.ts) may already have rejected an AI draft as version 1.
      await page.getByRole("button", { name: /^Save as draft version \d+$/ }).click();
      await saved(page, /Saved as version \d+/);
      await page.getByRole("button", { name: /^Approve version \d+ as official$/ }).click();
      await saved(page, /Version \d+ approved/);
      await expect(section(page, "official")).toContainText("approved by");
    }

    // Nurse: every checklist item done, clearance NOT submitted yet.
    await as(page, NURSE);
    await page.goto(`${CASE}/nursing`);
    const markDone = page.getByRole("button", { name: /^Mark done: / });
    for (let left = await markDone.count(); left > 0; left--) {
      await markDone.first().click();
      await expect(markDone).toHaveCount(left - 1);
    }
    await expect(page.getByText("6 of 6 closed")).toBeVisible();

    // Billing: bill prepared, seeded payment verified, balance paid and verified. Financial clearance not yet.
    await as(page, BILL);
    await page.goto(`${CASE}/billing`);
    await page.getByRole("button", { name: "Mark final bill prepared" }).click();
    await saved(page, "Final bill marked prepared.");
    await page.getByRole("button", { name: "Verify ₹5,000.00 received" }).click();
    await saved(page, "It now counts as paid");
    const pay = section(page, "payments");
    await pay.getByLabel("Amount (₹)").fill("12,250");
    await pay.getByLabel("Method").selectOption("card");
    await pay.getByRole("button", { name: "Record payment" }).click();
    await saved(page, "recorded as not verified");
    await page.getByRole("button", { name: "Verify ₹12,250.00 received" }).click();
    await saved(page, "It now counts as paid");

    // Sc-C + Sc-B: the desk sees checkout blocked, with the engine's reasons and who each waits on.
    await as(page, ADMIN);
    await page.goto(`${CASE}/checkout`);
    await expect(page.getByRole("heading", { name: "Checkout is blocked" })).toBeVisible();
    const blocked = page.getByRole("list", { name: "What is blocking checkout" });
    await expect(blocked.getByRole("listitem").filter({ hasText: "Financial clearance missing" })).toContainText("Waiting on Billing");
    await expect(blocked.getByRole("listitem").filter({ hasText: "Nursing clearance missing" })).toContainText("Waiting on Nursing");
    await expect(page.getByRole("button", { name: /^Discharge / })).toHaveCount(0);

    // Billing grants financial clearance: Sc-C resolved, Sc-B (nursing) still blocks.
    await as(page, BILL);
    await page.goto(`${CASE}/billing`);
    await page.getByRole("button", { name: "Grant financial clearance" }).click();
    await saved(page, "Financial clearance granted.");
    await as(page, ADMIN);
    await page.goto(`${CASE}/checkout`);
    await expect(blocked.getByRole("listitem").filter({ hasText: "Nursing clearance missing" })).toContainText("Waiting on Nursing");
    await expect(blocked.getByRole("listitem").filter({ hasText: "Financial clearance missing" })).toHaveCount(0);
  });

  test("Sc-A (FR-03, FR-04, FR-11): once every sign-off is in, the desk confirms discharge; the case locks; reopen needs a reason", async ({ page }) => {
    await as(page, NURSE);
    await page.goto(`${CASE}/nursing`);
    await page.getByRole("button", { name: "Submit nursing clearance" }).click();
    await saved(page, "Nursing clearance submitted.");

    await as(page, ADMIN);
    await page.goto(`${CASE}/checkout`);
    await expect(page.getByRole("heading", { name: "Ready for checkout" })).toBeVisible();
    await page.getByRole("button", { name: "Discharge Meera Nair…" }).click();
    await page.getByRole("button", { name: "Confirm discharge of Meera Nair" }).click();
    await expect(page.getByRole("heading", { name: "Discharged", exact: true })).toBeVisible();
    await expect(page.getByText(/Discharge confirmed by .*Anita Sen/)).toBeVisible();
    await expect(page.getByText(/This case is discharged and locked/)).toBeVisible();

    // Locked: billing is offered nothing to change.
    await as(page, BILL);
    await page.goto(`${CASE}/billing`);
    await expect(page.getByRole("button", { name: "Record charge" })).toHaveCount(0);

    // Reopen: reason required (server refusal shown, nothing changes), then reopened with a reason.
    await as(page, ADMIN);
    await page.goto(`${CASE}/checkout`);
    await page.getByRole("button", { name: "Reopen this case…" }).click();
    await page.getByRole("button", { name: "Reopen case" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "A reason is required" })).toBeVisible();
    await page.getByLabel("Why is this case reopened?").fill("Pharmacy refund was missed (e2e)");
    await page.getByRole("button", { name: "Reopen case" }).click();
    await expect(page.getByRole("heading", { name: "Discharged", exact: true })).toHaveCount(0);
    await expect(page.getByText(/This case is discharged and locked/)).toHaveCount(0);
  });
});
