/**
 * Scenario E (B-05, FR-08, BUILD-PLAN 5.6): with AI switched off, every AI control says so and nothing depends on it.
 * Runs only under `pnpm e2e:ai-off`. In that run the same command also runs discharge.spec.ts and p3-flows.spec.ts,
 * so Scenarios D, H, C, B and A (request → sign-offs → confirmed discharge) are completed with LLM_MODE=off.
 */
import { createClient } from "@libsql/client";
import { expect, test, type Page } from "@playwright/test";

test.skip(process.env.E2E_LLM_MODE !== "off", "Sc-E runs only with E2E_LLM_MODE=off (pnpm e2e:ai-off)");

async function as(page: Page, uid: string) {
  await page.context().clearCookies();
  await page.context().addCookies([{ name: "cf_uid", value: uid, url: "http://localhost:3100" }]);
}

test.describe.serial("Sc-E AI unavailable", () => {
  test("staff pages say AI is off and offer no AI action", async ({ page }) => {
    await as(page, "u-doc-mehta");
    await page.goto("/case/CF-DEMO-001");
    await expect(page.getByText("AI summaries are switched off.")).toBeVisible();
    await expect(page.getByRole("button", { name: /Summarise with AI/ })).toHaveCount(0);

    await as(page, "u-bill-rao");
    await page.goto("/case/CF-DEMO-001/billing");
    await expect(page.getByText("AI summaries are switched off.")).toBeVisible();
  });

  test("the patient page works without AI and offers no explanation button", async ({ page }) => {
    const db = createClient({ url: "file:data/e2e.db" });
    const { rows } = await db.execute({ sql: "select patient_access_token as t from discharge_cases where id = ?", args: ["CF-DEMO-001"] });
    db.close();
    await page.goto(`/p/${rows[0].t}`);
    await expect(page.getByRole("heading", { name: /Your discharge|You have been discharged/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Explain/ })).toHaveCount(0);
  });
});
