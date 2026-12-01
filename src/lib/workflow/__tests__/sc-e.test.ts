// Scenario E (FR-08, B-05): the engine works with AI off. It has no LLM dependency at all.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { confirmDischarge } from "..";
import { must, progressToCheckout } from "./fixtures";

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

describe("sc-e AI unavailable", () => {
  it("full discharge completes with LLM_MODE=off", () => {
    const prev = process.env.LLM_MODE;
    process.env.LLM_MODE = "off";
    try {
      expect(must(confirmDischarge(progressToCheckout())).snapshot.status).toBe("discharged");
    } finally {
      process.env.LLM_MODE = prev;
    }
  });

  it("no engine source imports LLM, network, env or DB runtime code", () => {
    const files = readdirSync(dir).filter((n) => n.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(5);
    for (const f of files) {
      const src = readFileSync(path.join(dir, f), "utf8");
      expect(src, f).not.toMatch(/from\s+["'][^"']*(llm|anthropic|openai)[^"']*["']/i);
      expect(src, f).not.toMatch(/\bfetch\(|process\.env/);
      // DB modules may only be imported for types (erased at runtime).
      for (const m of src.matchAll(/^import\s+(type\s+)?[^;]*?from\s+["']([^"']+)["']/gm)) {
        if (m[2].includes("/db/")) expect(m[1], `${f} imports ${m[2]} at runtime`).toBe("type ");
      }
    }
  });
});
