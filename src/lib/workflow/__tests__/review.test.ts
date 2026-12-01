// P2.6 review findings (FR-07, FR-08, WF-02): regression tests for holes found in the engine design review.
import { describe, expect, it } from "vitest";
import { DEFAULT_POLICY, checkoutEligibility, confirmDischarge, financialClearanceCheck, transitionActivity, type CaseSnapshot, type WorkflowPolicy } from "..";
import { id, must, progressToCheckout } from "./fixtures";

describe("review: on hold and ready never disagree", () => {
  it("a rejected mirror activity (record already approved) blocks readiness, not just the case status", () => {
    const ready = progressToCheckout();
    // discharge_document is completed and the summary is approved; a doctor now reopens and rejects the activity.
    let s = must(transitionActivity(ready, id("discharge_document"), { to: "in_progress", reason: "Recheck meds" })).snapshot;
    s = must(transitionActivity(s, id("discharge_document"), { to: "rejected", reason: "Wrong dose listed" })).snapshot;
    expect(s.status).toBe("on_hold");
    const e = checkoutEligibility(s);
    expect(e.ready).toBe(false);
    expect(e.reasons).toContainEqual(
      expect.objectContaining({ message: "Discharge summary is rejected: Wrong dose listed", owner: "clinical" }),
    );
    expect(confirmDischarge(s).ok).toBe(false);
  });
});

describe("review: money input is validated, failing closed", () => {
  const base = (): CaseSnapshot => progressToCheckout({ skipFinancialClearance: true });

  it.each([
    ["negative charge", (s: CaseSnapshot) => ({ ...s, charges: [...s.charges, { amountMinor: -6_000_000 }] })],
    ["fractional payment", (s: CaseSnapshot) => ({ ...s, payments: [{ amountMinor: 5_000_000.5, verificationStatus: "verified" as const }] })],
    ["NaN adjustment", (s: CaseSnapshot) => ({ ...s, adjustments: [{ amountMinor: Number.NaN }] })],
  ])("%s refuses financial clearance", (_label, mutate) => {
    const r = financialClearanceCheck(mutate(base()));
    expect(r.allowed).toBe(false);
    expect(r.reasons.map((x) => x.requirementId)).toContain("valid_amounts");
  });

  it("balance_settled requirement fails closed on NaN amounts", () => {
    const policy: WorkflowPolicy = {
      ...DEFAULT_POLICY,
      requirements: [...DEFAULT_POLICY.requirements, { id: "paid", missingMessage: "Balance not settled", owner: "billing", check: { type: "balance_settled" } }],
    };
    const s = progressToCheckout();
    expect(checkoutEligibility({ ...s, charges: [{ amountMinor: Number.NaN }] }, policy).ready).toBe(false);
  });
});
