// Scenario F / FR-05 (AC-05.2, AC-05.5): an AI discharge summary is a tagged DRAFT that lists missing facts.
import { describe, expect, it, vi } from "vitest";
import { draftDischargeSummary, type CallModel } from "..";

const input = {
  caseRef: "CF-DEMO-001",
  patient: { displayName: "Meera Nair", age: 68, sex: "F" },
  admission: { admittedOn: "2026-11-27", ward: "Ward 5", attendingDoctor: "Dr. Kavya Mehta (demo)" },
  diagnoses: ["Community-acquired pneumonia (synthetic)"],
  medications: [
    { name: "Amoxicillin-clavulanate", dose: "625 mg", frequency: "twice daily" },
    { name: "Paracetamol", frequency: "as needed" },
  ],
  clinicalNotes: ["IV antibiotics, switched to oral on day 3."],
};

const fake = (parsed: unknown, stopReason = "end_turn"): CallModel => vi.fn(async () => ({ parsed, stopReason, model: "claude-sonnet-5-5" }));

describe("sc-f discharge summary draft (FR-05)", () => {
  it("fixture result is tagged generated=true, status=draft, AI source", async () => {
    const r = await draftDischargeSummary(input);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.generated).toBe(true);
    expect(r.status).toBe("draft");
    expect(r.source).toBe("fixture");
    expect(r.model).toBe("claude-sonnet-5-5");
  });

  it("AC-05.5: missing dose and follow-up are listed, not invented", async () => {
    const r = await draftDischargeSummary(input);
    if (!r.ok) throw new Error(r.message);
    const gaps = r.missing.join(" | ").toLowerCase();
    expect(gaps).toMatch(/medication/); // dose gap listed (wording differs: hand-written vs recorded)
    expect(gaps).toMatch(/follow-up/);
    // The demo fixture holds only admission-record facts; every clinical section is a [missing] gap.
    expect(r.output.sections.filter((s) => s.text === "[missing]").length).toBeGreaterThanOrEqual(4);
  });

  it("AC-05.5: code-detected gaps are listed even when the model lists none", async () => {
    const r = await draftDischargeSummary(
      { caseRef: "CF-X", patient: {}, admission: {} },
      { mode: "live", callModel: fake({ sections: [{ heading: "Diagnoses", text: "[missing]" }], missing: [] }) },
    );
    if (!r.ok) throw new Error(r.message);
    expect(r.missing).toEqual(["admission date", "attending doctor", "diagnoses", "discharge medications", "follow-up plan"]);
  });

  it("B-04: a draft claiming to be approved is rejected, not shown", async () => {
    const r = await draftDischargeSummary(input, {
      mode: "live",
      callModel: fake({ sections: [{ heading: "Note", text: "This summary has been approved." }], missing: [] }),
    });
    expect(r).toMatchObject({ ok: false, generated: false, reason: "invalid_output" });
  });

  it("B-01: a draft asserting medical fitness is rejected", async () => {
    const r = await draftDischargeSummary(input, {
      mode: "live",
      callModel: fake({ sections: [{ heading: "Course", text: "Patient is medically fit for discharge." }], missing: [] }),
    });
    expect(r.ok).toBe(false);
  });

  it("malformed model output is rejected (zod)", async () => {
    const r = await draftDischargeSummary(input, { mode: "live", callModel: fake({ body: "free text" }) });
    expect(r).toMatchObject({ ok: false, reason: "invalid_output" });
  });

  it("refusal and API errors become 'AI unavailable', never a throw", async () => {
    expect(await draftDischargeSummary(input, { mode: "live", callModel: fake(null, "refusal") })).toMatchObject({ ok: false, reason: "refusal" });
    const boom: CallModel = async () => {
      throw new Error("network");
    };
    expect(await draftDischargeSummary(input, { mode: "live", callModel: boom })).toMatchObject({ ok: false, reason: "api_error" });
  });

  it("no fixture for a case → unavailable, never another case's text", async () => {
    const r = await draftDischargeSummary({ ...input, caseRef: "CF-NOPE-999" });
    expect(r).toMatchObject({ ok: false, reason: "no_fixture" });
  });
});
