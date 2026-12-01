/**
 * BUILD-PLAN 3.1, 3.3, 3.4, 3.6 through the UI on a fresh admission (Lakshmi Pillai, ADM-2026-1129):
 * lookup → doctor starts the request → admin assigns and reassigns with a reason → billing starts and blocks a
 * task (case goes on hold) → history shows each step with actor and reason (Sc-G). Failures keep input (B-06).
 */
import { expect, test, type Page } from "@playwright/test";

async function as(page: Page, uid: string) {
  await page.context().clearCookies();
  await page.context().addCookies([{ name: "cf_uid", value: uid, url: "http://localhost:3100" }]);
}
const saved = (page: Page, text: string | RegExp) => expect(page.getByRole("status").filter({ hasText: text })).toBeVisible();

test.describe.serial("P3: request, tasks, history", () => {
  let caseUrl = "";

  test("FR-02 / FR-03 (3.1): staff find the patient; only a doctor starts the request, which opens at Requested", async ({ page }) => {
    await as(page, "u-nurse-das");
    await page.goto("/patients?q=SYN-100004");
    await expect(page.getByRole("heading", { name: "Lakshmi Pillai" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Start discharge request/ })).toHaveCount(0);

    await page.goto("/patients?q=rohan");
    await expect(page.getByText("Possible duplicate").first()).toBeVisible();

    await as(page, "u-doc-mehta");
    await page.goto("/patients?q=ADM-2026-1129");
    await page.getByRole("button", { name: "Start discharge request…" }).click();
    await page.getByRole("button", { name: "Request discharge of Lakshmi Pillai" }).click();
    await page.waitForURL(/\/case\/CF-\d{4}-\d{4}$/);
    caseUrl = new URL(page.url()).pathname;
    await expect(page.getByRole("heading", { name: "Lakshmi Pillai" })).toBeVisible();
    await expect(page.getByText("Requested", { exact: true }).first()).toBeVisible();

    // AC-03.5: the same admission cannot get a second open request; the lookup links to the open case instead.
    await page.goto("/patients?q=ADM-2026-1129");
    await expect(page.getByRole("button", { name: "Start discharge request…" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: new RegExp(caseUrl.split("/").pop()!) })).toBeVisible();
  });

  test("FR-04 (3.3, 3.6): admin assigns then reassigns with a reason; billing blocks a task with a reason", async ({ page }) => {
    await as(page, "u-admin-sen");
    await page.goto(caseUrl);
    await page.getByRole("button", { name: "Assign Nursing discharge checklist" }).click();
    await page.getByLabel("Who takes nursing discharge checklist?").selectOption({ label: "Nurse Priya Das (demo)" });
    await page.getByRole("button", { name: "Assign", exact: true }).click();
    await saved(page, "Nursing discharge checklist assigned to Nurse Priya Das (demo).");

    await page.getByRole("button", { name: "Reassign Nursing discharge checklist" }).click();
    await page.getByLabel("Who takes nursing discharge checklist?").selectOption({ label: "Nurse Imran Khan (demo)" });
    await page.getByRole("button", { name: "Reassign", exact: true }).click();
    // No reason: refused by the server, the choice is kept (B-06).
    await expect(page.getByRole("alert").filter({ hasText: "A reason is required" })).toBeVisible();
    await expect(page.getByLabel("Who takes nursing discharge checklist?")).toHaveValue("u-nurse-khan");
    await page.getByLabel("Why is it moving?").fill("Shift change");
    await page.getByRole("button", { name: "Reassign", exact: true }).click();
    await saved(page, "assigned to Nurse Imran Khan (demo).");

    await as(page, "u-bill-rao");
    await page.goto(caseUrl);
    await expect(page.getByRole("button", { name: "Start Nursing discharge checklist" })).toHaveCount(0); // AC-04.4
    await page.getByRole("button", { name: "Start Final bill preparation" }).click();
    await saved(page, "Final bill preparation started.");
    await page.getByRole("button", { name: "Block Final bill preparation" }).click();
    await page.getByRole("button", { name: "Mark blocked" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "reason is required" })).toBeVisible();
    await page.getByLabel("What is blocking it?").fill("Pharmacy return pending");
    await page.getByRole("button", { name: "Mark blocked" }).click();
    await saved(page, "Final bill preparation blocked.");
    await expect(page.getByText("On hold", { exact: true }).first()).toBeVisible();
  });

  test("FR-12 (3.4): history lists each change with actor, words and reason; filters by area", async ({ page }) => {
    await as(page, "u-doc-mehta");
    await page.goto(`${caseUrl}/history`);
    const log = page.getByRole("list", { name: "Case history, newest first" });
    const reassign = log.getByRole("listitem").filter({ hasText: "Nursing discharge checklist reassigned from Nurse Priya Das (demo) to Nurse Imran Khan (demo)" });
    await expect(reassign).toContainText("Anita Sen");
    await expect(reassign).toContainText("Reason: Shift change");
    await expect(log.getByRole("listitem").filter({ has: page.getByText("Final bill preparation blocked", { exact: true }) })).toContainText("Pharmacy return pending");
    await expect(log.getByRole("listitem").filter({ hasText: "Discharge request created" })).toContainText("Kavya Mehta");

    await page.getByRole("link", { name: /^Tasks/ }).click();
    await expect(log.getByRole("listitem").filter({ hasText: "Discharge request created" })).toHaveCount(0);
    await expect(log.getByRole("listitem").filter({ hasText: "reassigned" })).toHaveCount(1);
  });
});
