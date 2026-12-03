/**
 * The one LLM wrapper (BUILD-PLAN 5.1, D-06).
 * - Mode from LLM_MODE; provider from LLM_PROVIDER (anthropic default; groq/openrouter via provider.ts, D-44); key from env only.
 * - Output validated with zod + deterministic guards; every success is tagged generated=true, status="draft".
 * - Pure read: no DB, no src/lib/workflow, no server actions. Callers decide what to persist, always as a draft
 *   (document_versions.source="ai", status="draft"); only a doctor's approval makes anything official (Sc-F).
 * - Never throws for AI problems: returns { ok:false } so every screen keeps working with AI off (B-05, Sc-E).
 */
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { getLlmMode, getProvider, hasApiKey, type Env, type LlmMode } from "./mode";
import { callOpenAICompat, DEFAULT_COMPAT_MODEL } from "./provider";
import { buildPrompt } from "./prompts";
import { FEATURE_SCHEMAS, type AiFeature, type FeatureInput, type FeatureOutput } from "./schemas";
import { claimViolations, mergeMissing, recordViolations, requiredMissing } from "./guards";
import { loadFixture, saveFixture } from "./fixtures";

/** D-06: Sonnet for discharge-summary drafts, Haiku for short summaries/explanations. */
export const FEATURE_MODEL: Record<AiFeature, string> = {
  discharge_summary_draft: "claude-sonnet-5-5",
  nursing_pending_summary: "claude-haiku-5-5",
  billing_explanation: "claude-haiku-5-5",
  patient_status: "claude-haiku-5-5",
  coordination_summary: "claude-haiku-5-5",
};

export type AiDraft<F extends AiFeature> = {
  ok: true;
  generated: true;
  status: "draft";
  feature: F;
  source: "fixture" | "live";
  model: string;
  output: FeatureOutput<F>;
  /** Code-detected gaps first, then the model's (AC-05.5). */
  missing: string[];
};

export type AiUnavailableReason = "ai_off" | "not_configured" | "no_fixture" | "invalid_input" | "invalid_output" | "refusal" | "api_error";
export type AiUnavailable = { ok: false; generated: false; feature: AiFeature; reason: AiUnavailableReason; message: string };
export type AiResult<F extends AiFeature> = AiDraft<F> | AiUnavailable;

export type ModelRequest = { model: string; system: string; user: string; schema: z.ZodType };
export type ModelResponse = { stopReason: string | null; parsed: unknown; model: string };
export type CallModel = (req: ModelRequest) => Promise<ModelResponse>;

/** Real call (live / record only). Not reached by tests or dev (LLM_MODE=fixture). */
const callAnthropic: CallModel = async ({ model, system, user, schema }) => {
  const client = new Anthropic(); // reads ANTHROPIC_API_KEY
  const useFallback = model.startsWith("claude-sonnet-5-5");
  const res = await client.beta.messages.parse({
    model,
    max_tokens: 8000,
    system,
    messages: [{ role: "user", content: user }],
    output_config: { format: betaZodOutputFormat(schema) },
    ...(useFallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
  });
  return { stopReason: res.stop_reason, parsed: res.parsed_output, model: res.model };
};

const MESSAGES: Record<AiUnavailableReason, string> = {
  ai_off: "AI assist is switched off. Continue manually.",
  not_configured: "AI assist is not configured. Continue manually.",
  no_fixture: "No AI draft is available for this case. Continue manually.",
  invalid_input: "The case data could not be prepared for AI assist. Continue manually.",
  invalid_output: "The AI draft was rejected by safety checks. Continue manually.",
  refusal: "The AI service declined this request. Continue manually.",
  api_error: "The AI service is unavailable. Continue manually.",
};

function unavailable(feature: AiFeature, reason: AiUnavailableReason, detail?: string): AiUnavailable {
  return { ok: false, generated: false, feature, reason, message: detail ? `${MESSAGES[reason]} (${detail})` : MESSAGES[reason] };
}

function allStrings(v: unknown): string {
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v.map(allStrings).join("\n");
  if (v && typeof v === "object") return Object.values(v).map(allStrings).join("\n");
  return "";
}

export async function generate<F extends AiFeature>(
  feature: F,
  rawInput: FeatureInput<F>,
  opts: { mode?: LlmMode; callModel?: CallModel; env?: Env } = {},
): Promise<AiResult<F>> {
  const env = opts.env ?? process.env;
  const mode = opts.mode ?? getLlmMode(env);
  if (mode === "off") return unavailable(feature, "ai_off");

  const schemas = FEATURE_SCHEMAS[feature];
  const parsedIn = schemas.input.safeParse(rawInput);
  if (!parsedIn.success) return unavailable(feature, "invalid_input");
  const input = parsedIn.data as FeatureInput<F> & { caseRef: string };
  const provider = getProvider(env);
  // D-06 models apply to Anthropic; other providers use one model (LLM_MODEL), set per run.
  const model = provider === "anthropic" ? FEATURE_MODEL[feature] : (env.LLM_MODEL?.trim() || DEFAULT_COMPAT_MODEL);

  let raw: unknown;
  let source: "fixture" | "live";
  let servedBy = model;

  if (mode === "fixture") {
    raw = await loadFixture(feature, input.caseRef);
    if (raw === undefined) return unavailable(feature, "no_fixture");
    source = "fixture";
  } else {
    if (!opts.callModel && !hasApiKey(env)) return unavailable(feature, "not_configured");
    const { system, user } = buildPrompt(feature, input);
    try {
      const call = opts.callModel ?? (provider === "anthropic" ? callAnthropic : callOpenAICompat(provider, env));
      const res = await call({ model, system, user, schema: schemas.output });
      if (res.stopReason === "refusal") return unavailable(feature, "refusal");
      raw = res.parsed;
      servedBy = res.model;
    } catch {
      // No error detail to the UI (may contain request data); the screen shows the manual path.
      return unavailable(feature, "api_error");
    }
    source = "live";
  }

  // A fixture entry may hold several candidates (one per demo state); the first that passes every check wins.
  const candidates = source === "fixture" && Array.isArray(raw) ? raw : [raw];
  const tagged = { feature, input } as Parameters<typeof claimViolations>[0];
  let output: FeatureOutput<F> | undefined;
  let problem = "shape";
  for (const c of candidates) {
    const out = schemas.output.safeParse(c);
    if (!out.success) {
      const i = out.error.issues[0];
      problem = `shape: ${i?.path.join(".") || "(root)"} ${i?.message ?? ""}`.trim(); // field + rule only, never the text
      continue;
    }
    const o = out.data as FeatureOutput<F>;
    const violations = [...claimViolations(tagged, allStrings(o)), ...recordViolations(tagged, o)];
    if (violations.length) {
      problem = violations.join("; ");
      continue;
    }
    output = o;
    break;
  }
  if (!output) return unavailable(feature, "invalid_output", problem);

  if (mode === "record") await saveFixture(feature, input.caseRef, output, { provider, model: servedBy });

  return {
    ok: true,
    generated: true,
    status: "draft",
    feature,
    source,
    model: servedBy,
    output,
    missing: mergeMissing(requiredMissing(tagged), output.missing),
  };
}
