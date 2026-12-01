// Scenario H (FR-07, Q-07): an unverified payment is not received; no financial clearance on that basis.
import { describe, expect, it } from "vitest";
import { balance, financialClearanceCheck, grantClearance, type CaseSnapshot } from "..";
import { completeActivity, must, newCase, payInFull } from "./fixtures";

const billed = (): CaseSnapshot => completeActivity(newCase(), "bill_preparation");

describe("sc-h unverified payment", () => {
  it("unverified payment does not reduce the outstanding balance", () => {
    expect(balance(payInFull(billed(), "unverified"))).toMatchObject({
      chargesMinor: 5_000_000,
      verifiedPaidMinor: 0,
      unverifiedMinor: 5_000_000,
      outstandingMinor: 5_000_000,
    });
  });

  it("financial clearance is refused with a plain reason", () => {
    const r = grantClearance(payInFull(billed(), "unverified"), "financial");
    expect(r).toMatchObject({ ok: false, code: "not_allowed" });
    if (!r.ok) {
      expect(r.reasons?.[0].message).toBe(
        "Outstanding balance ₹50,000.00 from verified payments (₹50,000.00 recorded but not verified, not counted)",
      );
    }
  });

  it("approved insurance never counts as payment", () => {
    expect(financialClearanceCheck({ ...billed(), insuranceStatus: "approved" }).allowed).toBe(false);
  });

  it("rejected payments do not count either", () => {
    const s: CaseSnapshot = { ...billed(), payments: [{ amountMinor: 5_000_000, verificationStatus: "rejected" }] };
    expect(balance(s).outstandingMinor).toBe(5_000_000);
  });

  it("bill must be prepared before clearance", () => {
    expect(financialClearanceCheck(payInFull(newCase())).reasons.map((r) => r.requirementId)).toEqual(["bill_prepared"]);
  });

  it("once verified and settled (incl. adjustments), clearance is granted", () => {
    const s: CaseSnapshot = {
      ...billed(),
      adjustments: [{ amountMinor: 1_000_000 }],
      payments: [{ amountMinor: 4_000_000, verificationStatus: "verified" }],
    };
    expect(must(grantClearance(s, "financial")).snapshot.clearances.find((c) => c.kind === "financial")?.status).toBe("granted");
  });
});
