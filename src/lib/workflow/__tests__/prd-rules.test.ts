// Q-27…Q-31 resolved from PRD-SOURCE (FR-04, FR-07, FR-08, FR-11): §10.1, §10.3 #6, §10.4, §12.
import { describe, expect, it } from "vitest";
import { checkoutEligibility, confirmDischarge, reopenCase, transitionActivity, type CaseSnapshot } from "..";
import { approveDoc, completeActivity, id, must, newCase, payInFull, progressToCheckout } from "./fixtures";

describe("Q-30 (§10.3 #6): N/A needs reason + authority, not an assignee", () => {
  it("an unassigned activity can be marked N/A by its owner with a reason", () => {
    const r = must(transitionActivity(newCase(), id("nursing_checklist"), { to: "not_applicable", reason: "Day-care stay", actorRole: "nurse" }));
    expect(r.snapshot.activities.find((a) => a.kind === "nursing_checklist")?.status).toBe("not_applicable");
  });

  it("still refused for kinds that can never be N/A, or without a reason", () => {
    expect(transitionActivity(newCase(), id("clinical_decision"), { to: "not_applicable", reason: "x", actorRole: "doctor" })).toMatchObject({ code: "not_allowed" });
    expect(transitionActivity(newCase(), id("nursing_checklist"), { to: "not_applicable", actorRole: "nurse" })).toMatchObject({ code: "reason_required" });
  });
});

describe("Q-31 (§10.4 'complete or validly marked not applicable')", () => {
  it("valid N/A of patient instructions satisfies the instructions requirement", () => {
    let s = progressToCheckout({ skipDocs: true });
    s = approveDoc(s, "discharge_summary");
    // instructions activity was completed in the fixture; build a fresh case instead to N/A it cleanly
    let t: CaseSnapshot = newCase();
    for (const k of ["clinical_decision", "discharge_document", "nursing_checklist", "nursing_clearance", "bill_preparation", "payment_reconciliation"] as const) {
      t = completeActivity(t, k);
    }
    t = must(transitionActivity(t, id("patient_instructions"), { to: "not_applicable", reason: "Transferred; receiving hospital issues instructions", actorRole: "doctor" })).snapshot;
    t = payInFull(approveDoc(t, "discharge_summary"));
    t = { ...t, clearances: t.clearances.map((c) => ({ ...c, status: "granted" as const })) };
    expect(checkoutEligibility(t).reasons.map((r) => r.requirementId)).not.toContain("patient_instructions_approved");
    expect(checkoutEligibility(s).reasons.map((r) => r.requirementId)).toContain("patient_instructions_approved");
  });

  it("admin N/A of the nursing clearance activity satisfies nursing clearance", () => {
    const s = progressToCheckout({ skipNursingClearance: true });
    const reopened = must(transitionActivity(s, id("nursing_clearance"), { to: "in_progress", reason: "Not required" })).snapshot;
    expect(transitionActivity(reopened, id("nursing_clearance"), { to: "not_applicable", reason: "x", actorRole: "admin" })).toMatchObject({ code: "invalid_transition" });
    // N/A is reachable from not_started/assigned only; use a fresh activity state
    const fresh: CaseSnapshot = {
      ...s,
      activities: s.activities.map((a) => (a.kind === "nursing_clearance" ? { ...a, status: "assigned" as const } : a)),
    };
    const r = must(transitionActivity(fresh, id("nursing_clearance"), { to: "not_applicable", reason: "Day-care, no ward stay", actorRole: "admin" }));
    expect(checkoutEligibility(r.snapshot).ready).toBe(true);
    expect(r.snapshot.status).toBe("ready_for_checkout");
  });
});

describe("Q-29 (§12 'financial and clearance information must remain consistent')", () => {
  it("a charge added after financial clearance drops readiness with a plain reason", () => {
    const ready = progressToCheckout();
    const s: CaseSnapshot = { ...ready, charges: [...ready.charges, { amountMinor: 250_000 }] };
    const e = checkoutEligibility(s);
    expect(e.ready).toBe(false);
    expect(e.reasons).toEqual([
      { requirementId: "financial_clearance", message: "Financial clearance granted but ₹2,500.00 is now outstanding", owner: "billing" },
    ]);
    expect(confirmDischarge(s)).toMatchObject({ ok: false, code: "not_ready" });
  });

  it("financial clearance marked N/A by admin is not affected by the balance", () => {
    const s = progressToCheckout({ skipFinancialClearance: true });
    const na: CaseSnapshot = {
      ...s,
      charges: [{ amountMinor: 999_00 }],
      clearances: s.clearances.map((c) => (c.kind === "financial" ? { ...c, status: "not_applicable" as const } : c)),
    };
    expect(checkoutEligibility(na).ready).toBe(true);
  });
});

describe("Q-28 (§10.1 'Ready = mandatory requirements satisfied')", () => {
  it("reopen is traced, and status is re-derived from the requirements", () => {
    const done = must(confirmDischarge(progressToCheckout())).snapshot;
    const r = must(reopenCase(done, "Correct follow-up date"));
    expect(r.events.map((e) => e.action)).toEqual(["case.reopened", "activity.reopened_for_correction", "case.status_changed"]);
    expect(r.snapshot.status).toBe("ready_for_checkout");
  });
});
