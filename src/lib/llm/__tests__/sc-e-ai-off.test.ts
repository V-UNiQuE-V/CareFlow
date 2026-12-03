// Scenario E / B-05: with AI off (or unconfigured) every feature degrades to "continue manually" without throwing.
import { describe, expect, it, vi } from "vitest";
import {
  draftDischargeSummary,
  explainBilling,
  explainStatusToPatient,
  getLlmMode,
  summariseCoordination,
  summariseNursingPending,
} from "..";
import { generate } from "../client";

const ref = "CF-DEMO-001";

describe("sc-e AI unavailable", () => {
  it("LLM_MODE unset or unknown resolves to off (safe default)", () => {
    expect(getLlmMode({})).toBe("off");
    expect(getLlmMode({ LLM_MODE: "banana" })).toBe("off");
    expect(getLlmMode({ LLM_MODE: " Fixture " })).toBe("fixture");
  });

  it("off: all five features return ai_off and never call the model", async () => {
    const callModel = vi.fn();
    const o = { mode: "off" as const, callModel };
    const results = await Promise.all([
      draftDischargeSummary({ caseRef: ref, patient: {}, admission: {} }, o),
      summariseNursingPending({ caseRef: ref, clearance: "pending", items: [] }, o),
      explainBilling({ caseRef: ref, charges: [], payments: [], insuranceStatus: "none", outstandingMinor: 0, financialClearance: "pending" }, o),
      explainStatusToPatient({ caseRef: ref, progress: [], approvedDocuments: [] }, o),
      summariseCoordination({ caseRef: ref, caseStatus: "in_progress", activities: [], readiness: { ready: false, reasons: [] } }, o),
    ]);
    for (const r of results) {
      expect(r).toMatchObject({ ok: false, generated: false, reason: "ai_off" });
      if (!r.ok) expect(r.message).toMatch(/continue manually/i);
    }
    expect(callModel).not.toHaveBeenCalled();
  });

  it("live without ANTHROPIC_API_KEY → not_configured (no network)", async () => {
    const r = await generate("patient_status", { caseRef: ref, progress: [], approvedDocuments: [] }, { mode: "live", env: {} });
    expect(r).toMatchObject({ ok: false, reason: "not_configured" });
  });

  it("invalid input → invalid_input, not a throw", async () => {
    // @ts-expect-error deliberately wrong shape
    const r = await generate("billing_explanation", { caseRef: ref }, { mode: "fixture" });
    expect(r).toMatchObject({ ok: false, reason: "invalid_input" });
  });
});
