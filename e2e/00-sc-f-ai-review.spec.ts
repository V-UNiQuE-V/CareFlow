/**
 * Scenario F (FR-05, AC-05.4, AC-05.5, B-01, B-02): an AI-assisted discharge summary stays a draft until an authorised
 * doctor reviews it. Runs first (file name) on the seeded case CF-DEMO-001, then rejects the draft so the later
 * discharge.spec.ts still has a clean official-version slate. Skipped when AI is off (that is Sc-E).
 */
import { expect, test, type Page } from "@playwright/test";

test.skip(process.env.E2E_LLM_MODE === "off", "AI is off in this run (Sc-E)");

const DOCS = "/case/CF-DEMO-001/documents";
async function as(page: Page, uid: string) {
  await page.context().clearCookies();
  await page.context().addCookies([{ name: "cf_uid", value: uid, url: "http://localhost:3100" }]);
}
const section = (page: Page, id: string) => page.locator(`section[aria-labelledby="${id}"]`);

test.describe.serial("Sc-F AI-assisted document review", () => {
  test("an AI draft is labelled, lists what is missing, and is not the official version", async ({ page }) => {
    await as(page, "u-doc-mehta");
    await page.goto(DOCS);
    await page.getByRole("button", { name: "Draft with AI as version 1" }).click();
    await expect(page.getByRole("status").filter({ hasText: "It is not official until a doctor approves it." })).toBeVisible();

    const review = section(page, "review");
    await expect(review).toContainText("drafted automatically");
    await expect(review).toContainText("Check every fact before approving");
    await expect(review.getByText(/missing/i).first()).toBeVisible(); // AC-05.5: gaps are listed, not invented
    await expect(section(page, "official")).not.toContainText("approved by"); // AC-05.4: still only a draft
  });

  test("a nurse cannot approve it; the doctor can reject it with a reason, and it stays in the history", async ({ page }) => {
    await as(page, "u-nurse-das");
    await page.goto(DOCS);
    await expect(page.getByRole("button", { name: /approve/i })).toHaveCount(0);

    await as(page, "u-doc-mehta");
    await page.goto(DOCS);
    await page.getByRole("button", { name: "Reject with a reason…" }).click();
    await page.getByLabel("Why is this draft rejected?").fill("Synthetic review: diagnoses and medicines must be entered by hand.");
    await page.getByRole("button", { name: "Reject version 1" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Version 1 rejected." })).toBeVisible();
    await expect(section(page, "official")).not.toContainText("approved by");
    await expect(section(page, "history")).toContainText("Synthetic review");
  });
});
