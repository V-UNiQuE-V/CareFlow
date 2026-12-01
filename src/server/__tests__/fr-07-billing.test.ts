// FR-07 billing + payment + financial clearance · Scenario C (financial clearance missing) · Scenario H (unverified payment).
import { describe, expect, it } from "vitest";
import {
  getBilling,
  grantFinancialClearance,
  markBillPrepared,
  recordAdjustment,
  recordCharge,
  recordPayment,
  revokeFinancialClearance,
  updateInsurance,
  verifyPayment,
} from "../billing";
import { activity, ADMIN, BILL, BILL2, CASE, caseAudit, clearance, DEMO_TOTAL, DOC, err, NURSE, ok, useDb } from "./helpers";

const { db } = useDb();
const SEEDED_UNVERIFIED = 500_000;

async function settleInFull() {
  ok(await markBillPrepared(db(), BILL, { caseId: CASE }));
  ok(await verifyPayment(db(), BILL2, { caseId: CASE, paymentId: "pay-001", verdict: "verified" }));
  const p = ok(await recordPayment(db(), BILL, { caseId: CASE, amountMinor: DEMO_TOTAL - SEEDED_UNVERIFIED, method: "card", reference: "SYN-CARD-1" })).value;
  ok(await verifyPayment(db(), BILL2, { caseId: CASE, paymentId: p.id, verdict: "verified" }));
}

describe("FR-07 money input rules (D-24)", () => {
  it("refuses zero, negative, fractional, NaN and huge amounts and writes nothing", async () => {
    for (const amountMinor of [0, -100, 10.5, Number.NaN, Number.MAX_SAFE_INTEGER + 2]) {
      expect(err(await recordCharge(db(), BILL, { caseId: CASE, description: "x", amountMinor })).code).toBe("invalid_input");
      expect(err(await recordPayment(db(), BILL, { caseId: CASE, amountMinor, method: "cash" })).code).toBe("invalid_input");
    }
    expect(ok(await getBilling(db(), BILL, CASE)).charges).toHaveLength(3);
  });

  it("only billing records money (Sc-D)", async () => {
    for (const who of [DOC, NURSE, ADMIN]) {
      expect(err(await recordCharge(db(), who, { caseId: CASE, description: "x", amountMinor: 100 })).code).toBe("forbidden");
      expect(err(await verifyPayment(db(), who, { caseId: CASE, paymentId: "pay-001", verdict: "verified" })).code).toBe("forbidden");
      expect(err(await grantFinancialClearance(db(), who, { caseId: CASE })).code).toBe("forbidden");
    }
  });
});

describe("FR-07 payments and Scenario H", () => {
  it("Sc-H: an unverified payment is shown separately and never reduces the outstanding amount", async () => {
    const b = ok(await getBilling(db(), BILL, CASE));
    expect(b.balance).toMatchObject({ chargesMinor: DEMO_TOTAL, verifiedPaidMinor: 0, unverifiedMinor: SEEDED_UNVERIFIED, outstandingMinor: DEMO_TOTAL });
    ok(await markBillPrepared(db(), BILL, { caseId: CASE }));
    ok(await recordPayment(db(), BILL, { caseId: CASE, amountMinor: DEMO_TOTAL - SEEDED_UNVERIFIED, method: "upi" }));
    const r = err(await grantFinancialClearance(db(), BILL, { caseId: CASE }));
    expect(r.code).toBe("not_allowed");
    expect(r.reasons!.map((x) => x.message).join(" ")).toMatch(/recorded but not verified, not counted/);
    expect((await clearance(db(), "financial")).status).toBe("pending");
  });

  it("verification is one-way, recorded with verifier + time, and a rejection needs a reason", async () => {
    expect(err(await verifyPayment(db(), BILL, { caseId: CASE, paymentId: "pay-001", verdict: "rejected" })).code).toBe("reason_required");
    const v = ok(await verifyPayment(db(), BILL2, { caseId: CASE, paymentId: "pay-001", verdict: "verified" })).value;
    expect(v).toMatchObject({ verificationStatus: "verified", verifiedById: BILL2 });
    expect(err(await verifyPayment(db(), BILL, { caseId: CASE, paymentId: "pay-001", verdict: "rejected", reason: "oops" })).code).toBe("invalid_transition");
    expect(ok(await getBilling(db(), BILL, CASE)).balance.verifiedPaidMinor).toBe(SEEDED_UNVERIFIED);
    expect(err(await verifyPayment(db(), BILL, { caseId: CASE, paymentId: "missing", verdict: "verified" })).code).toBe("not_found");
  });

  it("AC-07.3: insurance approval is not payment", async () => {
    ok(await updateInsurance(db(), BILL, { caseId: CASE, status: "approved", payer: "Synthetic Insurer" }));
    const b = ok(await getBilling(db(), BILL, CASE));
    expect(b.insurance).toMatchObject({ status: "approved", payer: "Synthetic Insurer" });
    expect(b.balance.outstandingMinor).toBe(DEMO_TOTAL);
  });
});

describe("FR-07 financial clearance (AC-07.4) · Scenario C", () => {
  it("Sc-C: refused until the bill is prepared and verified payments settle it, with each reason named", async () => {
    const r = err(await grantFinancialClearance(db(), BILL, { caseId: CASE }));
    expect(r.reasons!.map((x) => x.requirementId)).toEqual(["bill_prepared", "balance_settled"]);
    await settleInFull();
    const out = ok(await grantFinancialClearance(db(), BILL, { caseId: CASE }));
    expect(out.case.eligibility.reasons.map((x) => x.requirementId)).not.toContain("financial_clearance");
    expect(await clearance(db(), "financial")).toMatchObject({ status: "granted", decidedById: BILL });
    expect((await activity(db(), "bill_preparation")).status).toBe("completed");
    expect((await activity(db(), "payment_reconciliation")).status).toBe("completed");
  });

  it("an adjustment (with reason) reduces the bill; corrections are traceable", async () => {
    expect(err(await recordAdjustment(db(), BILL, { caseId: CASE, amountMinor: 100_000, reason: "" })).code).toBe("reason_required");
    ok(await recordAdjustment(db(), BILL, { caseId: CASE, amountMinor: 100_000, reason: "Duplicate lab charge" }));
    expect(ok(await getBilling(db(), BILL, CASE)).balance.outstandingMinor).toBe(DEMO_TOTAL - 100_000);
    const [ev] = await caseAudit(db(), "bill.adjustment_recorded");
    expect(ev).toMatchObject({ actorId: BILL, details: { amountMinor: 100_000, reason: "Duplicate lab charge" } });
  });

  it("a charge after clearance makes the clearance stale in the engine's eyes; revoke reopens reconciliation", async () => {
    await settleInFull();
    ok(await grantFinancialClearance(db(), BILL, { caseId: CASE }));
    const late = ok(await recordCharge(db(), BILL, { caseId: CASE, description: "Late pharmacy (demo)", amountMinor: 20_000 }));
    expect(late.case.eligibility.reasons.map((x) => x.message).join(" ")).toMatch(/outstanding/);
    ok(await revokeFinancialClearance(db(), BILL, { caseId: CASE, reason: "Late pharmacy charge" }));
    expect((await clearance(db(), "financial")).status).toBe("revoked");
    expect((await activity(db(), "payment_reconciliation")).status).toBe("in_progress");
  });

  it("the bill can't be marked prepared twice", async () => {
    ok(await markBillPrepared(db(), BILL, { caseId: CASE }));
    expect(err(await markBillPrepared(db(), BILL, { caseId: CASE })).code).toBe("invalid_transition");
  });
});
