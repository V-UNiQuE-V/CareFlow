// FR-06/07/08/09 summaries: fixture happy paths + guards that stop the AI asserting decisions (B-02, B-03, AC-09.1).
import { describe, expect, it } from "vitest";
import {
  explainBilling,
  explainStatusToPatient,
  patientStatusInput,
  summariseCoordination,
  summariseNursingPending,
  type CallModel,
} from "..";
import { buildPrompt } from "../prompts";

const ref = "CF-DEMO-001";
const fake = (parsed: unknown): CallModel => async () => ({ parsed, stopReason: "end_turn", model: "claude-haiku-5-5" });

const billing = {
  caseRef: ref,
  charges: [
    { description: "Room charges (demo)", amountMinor: 1_200_000 },
    { description: "Pharmacy (demo)", amountMinor: 345_000 },
    { description: "Laboratory (demo)", amountMinor: 180_000 },
  ],
  payments: [{ amountMinor: 500_000, status: "unverified" as const }],
  insuranceStatus: "none" as const,
  outstandingMinor: 1_725_000,
  financialClearance: "pending" as const,
};

// Mirrors seeded CF-DEMO-001: six unmet requirements from the engine.
const coord = {
  caseRef: ref,
  caseStatus: "in_progress",
  activities: [{ title: "Nursing clearance", department: "nursing", status: "not_started" }],
  readiness: {
    ready: false,
    reasons: ["clinical", "clinical", "nursing", "billing", "clinical", "nursing"].map((owner, n) => ({ requirement: `r${n}`, owner })),
  },
};
const SEED_ITEMS = [
  "IV line / cannula removed",
  "Discharge vitals recorded",
  "Discharge medicines explained to patient",
  "Patient belongings returned",
  "Discharge instructions explained",
  "Follow-up appointment explained",
].map((label) => ({ label, status: "pending" as const }));

describe("FR-06 nursing pending summary", () => {
  it("fixture lists pending items; clearance claim without grant is rejected", async () => {
    const i = { caseRef: ref, clearance: "pending" as const, items: SEED_ITEMS };
    const ok = await summariseNursingPending(i);
    expect(ok.ok && ok.output.pendingItems.length).toBe(6);
    const bad = await summariseNursingPending(i, { mode: "live", callModel: fake({ summary: "Nursing clearance has been granted.", pendingItems: [], missing: [] }) });
    expect(bad).toMatchObject({ ok: false, reason: "invalid_output" });
  });
});

describe("record guards: stale or invented answers are rejected (B-01, AC-08.4)", () => {
  it("nursing: a stale fixture (one item since completed) is rejected", async () => {
    const items = SEED_ITEMS.map((it, n) => (n === 0 ? { ...it, status: "completed" as const } : it));
    expect(await summariseNursingPending({ caseRef: ref, clearance: "pending", items })).toMatchObject({ ok: false, reason: "invalid_output" });
  });

  it("nursing: an item that is not on the checklist is rejected", async () => {
    const r = await summariseNursingPending(
      { caseRef: ref, clearance: "pending", items: SEED_ITEMS.slice(0, 1) },
      { mode: "live", callModel: fake({ summary: "One item open.", pendingItems: ["Wound dressing changed"], missing: [] }) },
    );
    expect(r.ok).toBe(false);
  });

  it("coordination: blocker count must equal the engine's unmet requirements", async () => {
    const stale = { ...coord, readiness: { ready: false, reasons: coord.readiness.reasons.slice(0, 2) } };
    expect(await summariseCoordination(stale)).toMatchObject({ ok: false, reason: "invalid_output" });
  });

  it("billing: an amount that is not in the record is rejected", async () => {
    const r = await explainBilling(billing, { mode: "live", callModel: fake({ explanation: "Outstanding: ₹9,999.00.", missing: [] }) });
    expect(r).toMatchObject({ ok: false, reason: "invalid_output" });
  });
});

describe("FR-07 / Sc-H billing explanation", () => {
  it("fixture explains unverified payment as not paid", async () => {
    const r = await explainBilling(billing);
    if (!r.ok) throw new Error(r.message);
    // Wording differs between hand-written and recorded fixtures; the property is: outstanding shown, no payment claimed.
    expect(r.output.explanation).toMatch(/outstanding|not yet verified/i);
    expect(r.output.explanation).not.toMatch(/paid|payment (was |has been )?received/i);
    expect(r.status).toBe("draft");
  });

  it("Sc-H: 'payment received' with only an unverified payment is rejected", async () => {
    const r = await explainBilling(billing, { mode: "live", callModel: fake({ explanation: "Payment of ₹5,000.00 has been received.", missing: [] }) });
    expect(r).toMatchObject({ ok: false, reason: "invalid_output" });
  });

  it("'fully paid' while an amount is outstanding is rejected", async () => {
    const r = await explainBilling(billing, { mode: "live", callModel: fake({ explanation: "The bill is fully paid.", missing: [] }) });
    expect(r.ok).toBe(false);
  });
});

describe("FR-08 coordination summary (AC-08.4)", () => {
  it("fixture restates engine readiness", async () => {
    const r = await summariseCoordination(coord);
    if (!r.ok) throw new Error(r.message);
    expect(r.output.summary).toMatch(/not ready for checkout/);
  });

  it("AI cannot contradict the engine: 'ready for checkout' when engine says no is rejected", async () => {
    const r = await summariseCoordination(coord, { mode: "live", callModel: fake({ summary: "The case is ready for checkout.", blockers: [], missing: [] }) });
    expect(r).toMatchObject({ ok: false, reason: "invalid_output" });
  });

  it("restating 'ready for checkout' is allowed only when the engine said ready", async () => {
    const r = await summariseCoordination(
      { ...coord, readiness: { ready: true, reasons: [] } },
      { mode: "live", callModel: fake({ summary: "The rules engine reports the case is ready for checkout.", blockers: [], missing: [] }) },
    );
    expect(r.ok).toBe(true);
  });
});

describe("FR-09 patient status: approved content only (AC-09.1, AC-05.4)", () => {
  const docs = [
    {
      kind: "discharge_summary" as const,
      approvedVersionId: "v2",
      versions: [
        { id: "v1", status: "superseded", body: "OLD DRAFT TEXT" },
        { id: "v2", status: "approved", body: "Approved summary text." },
      ],
    },
    { kind: "patient_instructions" as const, approvedVersionId: null, versions: [{ id: "v3", status: "draft", body: "SECRET DRAFT INSTRUCTIONS" }] },
  ];

  it("patientStatusInput keeps only the approved version", () => {
    const i = patientStatusInput(ref, [{ step: "Doctor's summary", state: "done" }], docs);
    expect(i.approvedDocuments).toEqual([{ kind: "discharge_summary", text: "Approved summary text." }]);
    const { user } = buildPrompt("patient_status", i);
    expect(user).not.toContain("SECRET DRAFT");
    expect(user).not.toContain("OLD DRAFT");
  });

  it("fixture message is plain-language and a draft", async () => {
    const r = await explainStatusToPatient(patientStatusInput(ref, [], docs));
    if (!r.ok) throw new Error(r.message);
    expect(r.generated).toBe(true);
    expect(r.output.message.length).toBeGreaterThan(20); // wording differs per fixture; readiness claims are blocked by the guard (next test)
    expect(r.output.message).not.toMatch(/you (are|can) (now )?(ready|go home now)|has been discharged/i);
  });

  it("telling the patient they are discharged / ready to leave is rejected", async () => {
    for (const message of ["You have been discharged.", "You are ready to go home now."]) {
      const r = await explainStatusToPatient(patientStatusInput(ref, [], docs), { mode: "live", callModel: fake({ message, missing: [] }) });
      expect(r.ok).toBe(false);
    }
  });

  it("no approved documents → listed as missing", async () => {
    const r = await explainStatusToPatient({ caseRef: ref, progress: [], approvedDocuments: [] });
    if (!r.ok) throw new Error(r.message);
    expect(r.missing).toContain("approved discharge documents (none approved yet)");
  });
});
