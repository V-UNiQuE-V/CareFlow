import { defineConfig } from "vitest/config";

export default defineConfig({
  // tsconfig keeps jsx "preserve" for Next; tests that render components need JSX compiled (P3b render tests).
  oxc: { jsx: { runtime: "automatic" } },
  test: {
    // Only app tests. .claude/skills ships its own *.test.mjs that are not vitest suites.
    include: ["src/**/*.test.ts", "data/**/*.test.ts"],
    environment: "node",
    env: { LLM_MODE: "fixture" },
  },
});
