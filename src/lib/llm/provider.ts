/**
 * OpenAI-compatible chat adapter (D-44): Groq and OpenRouter (OpenCode-style gateways use the same wire format).
 * Raw HTTP is used because these providers have no Anthropic-SDK path; the Anthropic path stays in client.ts.
 * Output is still validated with zod and the guards in client.ts, so a weaker model cannot slip past them.
 */
import { z } from "zod";
import type { CallModel } from "./client";
import { providerKey, type Env, type Provider } from "./mode";

const BASE_URL: Record<Exclude<Provider, "anthropic">, string> = {
  groq: "https://api.groq.com/openai/v1",
  openrouter: "https://openrouter.ai/api/v1",
};

/** Models that support strict JSON-schema output on Groq (checked 2 Dec 2026). Override with LLM_MODEL. */
export const DEFAULT_COMPAT_MODEL = "openai/gpt-oss-20b";

/** Keywords strict-mode servers often reject. We re-check them with zod after the call, so dropping them is safe. */
const UNSUPPORTED = new Set(["$schema", "maxLength", "minLength", "maxItems", "minItems", "pattern", "format", "default"]);

function wireSchema(schema: z.ZodType): unknown {
  const strip = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(strip);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).filter(([k]) => !UNSUPPORTED.has(k)).map(([k, x]) => [k, strip(x)]));
    return v;
  };
  return strip(z.toJSONSchema(schema));
}

/** Models without strict output sometimes wrap JSON in a code fence or add a sentence. zod still validates the result. */
export function extractJson(text: string): string {
  const t = text.trim();
  const fenced = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();
  const i = t.indexOf("{");
  const j = t.lastIndexOf("}");
  return i >= 0 && j > i ? t.slice(i, j + 1) : t;
}

export function callOpenAICompat(provider: Exclude<Provider, "anthropic">, env: Env): CallModel {
  return async ({ model, system, user, schema }) => {
    const key = providerKey(env);
    if (!key) throw new Error("no key");
    const json = wireSchema(schema);

    // Three attempts, most to least structured: strict schema, non-strict schema, then no response_format at all
    // (schema in the prompt). Some models/gateways, e.g. free OpenRouter endpoints, reject or ignore response_format.
    const post = async (mode: "strict" | "loose" | "prompt") =>
      fetch(`${(env.LLM_BASE_URL?.trim() || BASE_URL[provider]).replace(/\/+$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model,
          temperature: 0,
          max_tokens: 12000, // reasoning models spend tokens thinking before the JSON
          ...(provider === "openrouter" ? { reasoning: { effort: "low" } } : {}),
          messages: [
            { role: "system", content: mode === "prompt" ? `${system}

Reply with ONLY a JSON object (no prose, no code fence) that matches this JSON Schema:
${JSON.stringify(json)}` : system },
            { role: "user", content: user },
          ],
          ...(mode === "prompt" ? {} : { response_format: { type: "json_schema", json_schema: { name: "careflow_output", strict: mode === "strict", schema: json } } }),
        }),
        signal: AbortSignal.timeout(180_000),
      });

    const attempt = async (mode: "strict" | "loose" | "prompt") => {
      let r = await post(mode);
      for (let i = 0; i < 2 && (r.status === 429 || r.status === 503); i++) {
        await new Promise((ok) => setTimeout(ok, 4000 * (i + 1))); // free tiers rate-limit; back off
        r = await post(mode);
      }
      return r;
    };
    let res = await attempt("strict");
    if (res.status === 400 || res.status === 404 || res.status === 422) res = await attempt("loose");
    if (res.status === 400 || res.status === 404 || res.status === 422) res = await attempt("prompt");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const body = (await res.json()) as {
      model?: string;
      choices?: { finish_reason?: string; message?: { content?: string | null; refusal?: string | null } }[];
    };
    const choice = body.choices?.[0];
    if (choice?.message?.refusal) return { stopReason: "refusal", parsed: null, model: body.model ?? model };
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(extractJson(choice?.message?.content ?? ""));
    } catch {
      parsed = null; // zod rejects it → "invalid_output"
    }
    return { stopReason: choice?.finish_reason ?? null, parsed, model: body.model ?? model };
  };
}
