// D-44: Groq / OpenRouter adapter (OpenAI-compatible). No network: fetch is stubbed. Guards still apply (B-01…B-03).
import { afterEach, describe, expect, it, vi } from "vitest";
import { generate } from "../client";
import { getProvider, hasApiKey, aiAvailability } from "../mode";

const ENV = { LLM_PROVIDER: "groq", GROQ_API_KEY: "test-key", LLM_MODEL: "openai/gpt-oss-20b" };
const input = { caseRef: "CF-X", patient: {}, admission: { admittedOn: "2026-11-27", attendingDoctor: "Dr A" }, diagnoses: ["d"], medications: [{ name: "m", dose: "1", frequency: "daily" }], followUp: "f" };
const reply = (content: unknown, status = 200) => new Response(JSON.stringify({ model: "openai/gpt-oss-20b", choices: [{ finish_reason: "stop", message: { content: JSON.stringify(content) } }] }), { status });

afterEach(() => vi.unstubAllGlobals());

describe("provider selection (D-44)", () => {
  it("defaults to anthropic; unknown values fall back to it; keys are per provider", () => {
    expect(getProvider({})).toBe("anthropic");
    expect(getProvider({ LLM_PROVIDER: "nope" })).toBe("anthropic");
    expect(hasApiKey({ LLM_PROVIDER: "groq", ANTHROPIC_API_KEY: "x" })).toBe(false);
    expect(hasApiKey({ LLM_PROVIDER: "groq", GROQ_API_KEY: "x" })).toBe(true);
    expect(aiAvailability({ LLM_MODE: "live", LLM_PROVIDER: "openrouter" })).toBe("off");
  });
});

describe("OpenAI-compatible call", () => {
  it("LLM_BASE_URL overrides the provider's default endpoint (gateways)", async () => {
    const fetchMock = vi.fn(async () => reply({ sections: [], missing: [] }));
    vi.stubGlobal("fetch", fetchMock);
    await generate("discharge_summary_draft", input, { mode: "live", env: { ...ENV, LLM_PROVIDER: "openrouter", OPENROUTER_API_KEY: "k", LLM_BASE_URL: "https://gw.example/v1/" } });
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe("https://gw.example/v1/chat/completions");
  });

  it("sends bearer key + JSON-schema format without length keywords; result is a validated draft", async () => {
    const fetchMock = vi.fn(async () => reply({ sections: [{ heading: "Diagnoses", text: "d" }], missing: [] }));
    vi.stubGlobal("fetch", fetchMock);
    const r = await generate("discharge_summary_draft", input, { mode: "live", env: ENV });
    expect(r).toMatchObject({ ok: true, generated: true, status: "draft", source: "live", model: "openai/gpt-oss-20b" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer test-key");
    const body = JSON.parse(init.body as string);
    expect(body.response_format.json_schema.strict).toBe(true);
    expect(JSON.stringify(body.response_format.json_schema.schema)).not.toMatch(/maxLength|maxItems|\$schema/);
    expect(body.messages[1].content).toContain("<case_record>");
    expect(JSON.stringify(body)).not.toContain("test-key");
  });

  it("retries once without strict mode on HTTP 400", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("bad", { status: 400 }))
      .mockResolvedValueOnce(reply({ sections: [], missing: [] }));
    vi.stubGlobal("fetch", fetchMock);
    const r = await generate("discharge_summary_draft", input, { mode: "live", env: ENV });
    expect(r.ok).toBe(true);
    expect(JSON.parse((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body as string).response_format.json_schema.strict).toBe(false);
  });

  it("model that rejects response_format: falls back to schema-in-prompt and accepts a fenced JSON reply", async () => {
    const fenced = new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: 'Here: ```json {"sections":[],"missing":[]} ```' } }] }), { status: 200 });
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response("no", { status: 400 })).mockResolvedValueOnce(new Response("no", { status: 400 })).mockResolvedValueOnce(fenced);
    vi.stubGlobal("fetch", fetchMock);
    const r = await generate("discharge_summary_draft", input, { mode: "live", env: { ...ENV, LLM_PROVIDER: "openrouter", OPENROUTER_API_KEY: "k" } });
    expect(r.ok).toBe(true);
    const last = JSON.parse((fetchMock.mock.calls[2] as unknown as [string, RequestInit])[1].body as string);
    expect(last.response_format).toBeUndefined();
    expect(last.messages[0].content).toContain("JSON Schema");
    expect(last.reasoning).toEqual({ effort: "low" });
  });

  it("guards apply to a non-Claude model too: a claimed approval is rejected", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ sections: [{ heading: "x", text: "This summary has been approved." }], missing: [] })));
    expect(await generate("discharge_summary_draft", input, { mode: "live", env: ENV })).toMatchObject({ ok: false, reason: "invalid_output" });
  });

  it("non-JSON content, HTTP errors and a missing key all end as 'continue manually', never a throw", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: "not json" } }] }), { status: 200 })));
    expect(await generate("discharge_summary_draft", input, { mode: "live", env: ENV })).toMatchObject({ ok: false, reason: "invalid_output" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 500 })));
    expect(await generate("discharge_summary_draft", input, { mode: "live", env: ENV })).toMatchObject({ ok: false, reason: "api_error" });
    expect(await generate("discharge_summary_draft", input, { mode: "live", env: { LLM_PROVIDER: "groq" } })).toMatchObject({ ok: false, reason: "not_configured" });
  });
});
