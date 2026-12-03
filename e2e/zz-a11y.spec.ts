/**
 * BUILD-PLAN 6.1 / 6.2: axe on every route, desktop and mobile (WCAG 2.x A/AA), plus B-07 (status never by colour alone)
 * and the mobile layout never scrolling sideways. Runs last (file name) on the finished demo case.
 */
import AxeBuilder from "@axe-core/playwright";
import { createClient } from "@libsql/client";
import { expect, test, type Page } from "@playwright/test";

const CASE = "/case/CF-DEMO-001";
const SIZES = { desktop: { width: 1280, height: 800 }, mobile: { width: 390, height: 844 } };
const STAFF_ROUTES = ["/", "/patients", CASE, `${CASE}/history`, `${CASE}/documents`, `${CASE}/nursing`, `${CASE}/billing`, `${CASE}/checkout`];

async function as(page: Page, uid: string | null) {
  await page.context().clearCookies();
  if (uid) await page.context().addCookies([{ name: "cf_uid", value: uid, url: "http://localhost:3100" }]);
}
async function patientRoute(): Promise<string> {
  const db = createClient({ url: "file:data/e2e.db" });
  const { rows } = await db.execute({ sql: "select patient_access_token as t from discharge_cases where id = ?", args: ["CF-DEMO-001"] });
  db.close();
  return `/p/${rows[0].t}`;
}
/** Not "networkidle": the dev server keeps a hot-reload connection open, so the network is never idle. A visible heading means the page is drawn. */
async function settle(page: Page, route: string) {
  await page.goto(route, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await expect(page.getByRole("heading").first()).toBeVisible({ timeout: 45_000 });
}
async function expectClean(page: Page, route: string) {
  await settle(page, route);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.length} node(s) e.g. ${v.nodes[0]?.target.join(" ")}`), `axe on ${route}`).toEqual([]);
}

for (const [label, size] of Object.entries(SIZES)) {
  test.describe(`axe, ${label}`, () => {
    test.use({ viewport: size });

    test("sign-in screen (no session)", async ({ page }) => {
      await as(page, null);
      await expectClean(page, "/");
    });

    for (const route of STAFF_ROUTES) {
      test(`staff ${route}`, async ({ page }) => {
        await as(page, "u-admin-sen");
        await expectClean(page, route);
      });
    }

    test("doctor's documents page and nurse's checklist", async ({ page }) => {
      await as(page, "u-doc-mehta");
      await expectClean(page, `${CASE}/documents`);
      await as(page, "u-nurse-das");
      await expectClean(page, `${CASE}/nursing`);
    });

    test("patient page", async ({ page }) => {
      await as(page, null);
      await expectClean(page, await patientRoute());
    });

    test("no sideways scrolling", async ({ page }) => {
      await as(page, "u-admin-sen");
      for (const route of [...STAFF_ROUTES.slice(1), await patientRoute()]) {
        await settle(page, route);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(over, `horizontal overflow on ${route}`).toBeLessThanOrEqual(1);
      }
    });
  });
}

test.describe("B-07 status is never colour alone", () => {
  test("every status chip on the case and dashboard carries text", async ({ page }) => {
    await as(page, "u-admin-sen");
    for (const route of ["/", CASE]) {
      await page.goto(route);
      const chips = page.locator(".status");
      const n = await chips.count();
      expect(n, `status pills on ${route}`).toBeGreaterThan(0);
      for (let i = 0; i < n; i++) {
        const chip = chips.nth(i);
        expect((await chip.innerText()).trim().length, `status pill ${i} on ${route} has no text`).toBeGreaterThan(0); // the words carry the meaning
        expect(await chip.locator("svg").count(), `status pill ${i} on ${route} has no icon`).toBeGreaterThan(0); // shape, not only colour
      }
    }
  });
});
