// Sc-E / BUILD-PLAN 5.6: run the whole e2e suite with AI switched off (LLM_MODE=off on the e2e server).
import { spawnSync } from "node:child_process";

const r = spawnSync("npx", ["playwright", "test", ...process.argv.slice(2)], {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, E2E_LLM_MODE: "off" },
});
process.exit(r.status ?? 1);
