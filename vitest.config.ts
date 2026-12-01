import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Only app tests. .claude/skills ships its own *.test.mjs that are not vitest suites.
    include: ["src/**/*.test.ts", "data/**/*.test.ts"],
    environment: "node",
    env: { LLM_MODE: "fixture" },
  },
});
