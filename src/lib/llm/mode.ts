/**
 * LLM_MODE (D-06): off | fixture | record | live.
 * Unset or unknown → "off", so a misconfigured deploy degrades to manual work (B-05, Sc-E), never to a live call.
 * LLM_PROVIDER (D-44): anthropic (default) | groq | openrouter. The key is read from env only, per provider.
 */
export type Env = Record<string, string | undefined>;

export const LLM_MODES = ["off", "fixture", "record", "live"] as const;
export type LlmMode = (typeof LLM_MODES)[number];

export function getLlmMode(env: Env = process.env): LlmMode {
  const raw = (env.LLM_MODE ?? "").trim().toLowerCase();
  return (LLM_MODES as readonly string[]).includes(raw) ? (raw as LlmMode) : "off";
}

export const PROVIDERS = ["anthropic", "groq", "openrouter"] as const;
export type Provider = (typeof PROVIDERS)[number];

export const PROVIDER_KEY_VAR: Record<Provider, string> = {
  anthropic: "ANTHROPIC_API_KEY",
  groq: "GROQ_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
};

export function getProvider(env: Env = process.env): Provider {
  const raw = (env.LLM_PROVIDER ?? "").trim().toLowerCase();
  return (PROVIDERS as readonly string[]).includes(raw) ? (raw as Provider) : "anthropic";
}

/** The key is read from env only (never logged, never stored). Needed for record/live. */
export function providerKey(env: Env = process.env): string | undefined {
  return env[PROVIDER_KEY_VAR[getProvider(env)]]?.trim() || undefined;
}

export function hasApiKey(env: Env = process.env): boolean {
  return Boolean(providerKey(env));
}

/** What the UI may offer: "sample" = fixture responses (prototype), "live" = record/live with a key, else "off" (Sc-E). */
export function aiAvailability(env: Env = process.env): "off" | "sample" | "live" {
  const mode = getLlmMode(env);
  if (mode === "fixture") return "sample";
  if ((mode === "live" || mode === "record") && hasApiKey(env)) return "live";
  return "off";
}
