import { defineConfig, devices } from "@playwright/test";

/**
 * e2e (BUILD-PLAN 4.5). Runs against its own database (data/e2e.db), reset and seeded on every run, so the
 * demo database is never touched. AI runs in fixture mode unless E2E_LLM_MODE says otherwise. Scenarios share one seeded case, so they run in order.
 */
const PORT = 3100;
// E2E_LLM_MODE=off runs the same suite with AI switched off (Sc-E, BUILD-PLAN 5.6): `pnpm e2e:ai-off`.
// A long run compiles every route in `next dev`; the default heap runs out around the 30th test, so give it more room.
const env = { DATABASE_URL: "file:data/e2e.db", LLM_MODE: process.env.E2E_LLM_MODE ?? "fixture", NODE_OPTIONS: "--max-old-space-size=6144" };

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure", ...devices["Desktop Chrome"], channel: "chromium" },
  webServer: {
    // A production build by default: `next dev` compiles every route on demand and ran out of memory partway through the suite.
    // E2E_DEV=1 keeps the old dev-server behaviour for quick local runs of one spec.
    command: process.env.E2E_DEV ? `npx tsx data/seed/seed.ts --reset && npx next dev -p ${PORT}` : `npx tsx data/seed/seed.ts --reset && npx next build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    env,
    reuseExistingServer: false,
    timeout: 360_000, // includes the production build
  },
});
