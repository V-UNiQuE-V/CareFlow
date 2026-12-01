// FR-11 checkout + reopen (BUILD-PLAN 4.4), FR-03 clinical decision. Scenarios A, B, C, D through the server layer.
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { admissions } from "../../db/schema";
import { NURSING_CHECKLIST } from "../../lib/nursing/checklist";
import { grantFinancialClearance, markBillPrepared, recordCharge, recordPayment, verifyPayment } from "../billing";
import { confirmCheckout, recordClinicalDecision, reopenDischargedCase } from "../checkout";
import { approveDocumentVersion, saveDocumentDraft } from "../documents";
import { submitNursingClearance, updateChecklistItem } from "../nursing";
import { getCaseView } from "../views";
import { ADMIN, BILL, BILL2, CASE, activity, caseAudit, caseRow, DEMO_TOTAL, DOC, err, NURSE, ok, useDb } from "./helpers";

const { db } = useDb();

async function upToClearances(opts: { nursing?: boolean; financial?: boolean } = {}) {
  ok(await recordClinicalDecision(db(), DOC, { caseId: CASE }));
  for (const kind of ["discharge_summary", "patient_instructions"] as const) {
    const v = ok(await saveDocumentDraft(db(), DOC, { caseId: CASE, kind, body: `Synthetic ${kind}` })).value;
    ok(await approveDocumentVersion(db(), DOC, { caseId: CASE, versionId: v.id }));
  }
  for (const { key } of NURSING_CHECKLIST) ok(await updateChecklistItem(db(), NURSE, { caseId: CASE, key, status: "completed" }));
  if (opts.nursing !== false) ok(await submitNursingClearance(db(), NURSE, { caseId: CASE }));
  ok(await markBillPrepared(db(), BILL, { caseId: CASE }));
  ok(await verifyPayment(db(), BILL2, { caseId: CASE, paymentId: "pay-001", verdict: "verified" }));
  const p = ok(await recordPayment(db(), BILL, { caseId: CASE, amountMinor: DEMO_TOTAL - 500_000, method: "card" })).value;
  ok(await verifyPayment(db(), BILL2, { caseId: CASE, paymentId: p.id, verdict: "verified" }));
  if (opts.financial !== false) ok(await grantFinancialClearance(db(), BILL, { caseId: CASE }));
}

describe("FR-03 clinical decision", () => {
  it("only a doctor records it; it completes the activity", async () => {
    expect(err(await recordClinicalDecision(db(), NURSE, { caseId: CASE })).code).toBe("forbidden");
    ok(await recordClinicalDecision(db(), DOC, { caseId: CASE }));
    expect((await activity(db(), "clinical_decision")).status).toBe("completed");
    expect(err(await recordClinicalDecision(db(), DOC, { caseId: CASE })).code).toBe("invalid_transition");
  });
});

describe("FR-11 checkout (Sc-A, Sc-B, Sc-C, Sc-D)", () => {
  it("Sc-A: admin confirms a ready case; it is discharged, stamped, locked, history complete", async () => {
    await upToClearances();
    const r = ok(await confirmCheckout(db(), ADMIN, { caseId: CASE }));
    expect(r.case.status).toBe("discharged");
    const row = await caseRow(db());
    expect(row).toMatchObject({ status: "discharged", dischargedById: ADMIN });
    expect(row.dischargedAt).toBeTruthy();
    const [adm] = await db().select().from(admissions).where(eq(admissions.id, row.admissionId));
    expect(adm.status).toBe("discharged");
    expect((await activity(db(), "final_checkout")).status).toBe("completed");
    expect((await caseAudit(db(), "case.discharged")).at(-1)!.actorId).toBe(ADMIN);
    // Locked: billing cannot add a charge to a discharged case.
    expect(err(await recordCharge(db(), BILL, { caseId: CASE, description: "Late", amountMinor: 100 })).code).toBe("case_locked");
    const view = ok(await getCaseView(db(), ADMIN, CASE));
    expect(view.discharged?.by).toMatch(/Anita Sen/);
  });

  it("Sc-B: missing nursing clearance blocks checkout with the engine's reason", async () => {
    await upToClearances({ nursing: false });
    const e = err(await confirmCheckout(db(), ADMIN, { caseId: CASE }));
    expect(e.code).toBe("not_ready");
    expect(e.reasons!.map((x) => x.message)).toContain("Nursing clearance missing");
    expect(e.reasons!.find((x) => x.message === "Nursing clearance missing")!.owner).toBe("nursing");
    expect((await caseRow(db())).status).not.toBe("discharged");
  });

  it("Sc-C: missing financial clearance blocks checkout", async () => {
    await upToClearances({ financial: false });
    const e = err(await confirmCheckout(db(), ADMIN, { caseId: CASE }));
    expect(e.code).toBe("not_ready");
    expect(e.reasons!.map((x) => x.message)).toContain("Financial clearance missing");
  });

  it("Sc-D: only an admin confirms; refusal is logged and nothing changes", async () => {
    await upToClearances();
    for (const who of [DOC, NURSE, BILL]) expect(err(await confirmCheckout(db(), who, { caseId: CASE })).code).toBe("forbidden");
    expect((await caseRow(db())).status).toBe("ready_for_checkout");
    expect((await caseAudit(db(), "permission.denied")).length).toBeGreaterThanOrEqual(3);
  });

  it("reopen needs an admin, a discharged case and a reason; it keeps the trace (Q-12)", async () => {
    await upToClearances();
    expect(err(await reopenDischargedCase(db(), ADMIN, { caseId: CASE, reason: "x" })).code).toBe("invalid_transition");
    ok(await confirmCheckout(db(), ADMIN, { caseId: CASE }));
    expect(err(await reopenDischargedCase(db(), DOC, { caseId: CASE, reason: "Wrong bill" })).code).toBe("forbidden");
    expect(err(await reopenDischargedCase(db(), ADMIN, { caseId: CASE, reason: "  " })).code).toBe("reason_required");
    const r = ok(await reopenDischargedCase(db(), ADMIN, { caseId: CASE, reason: "Pharmacy refund missed" }));
    expect(r.case.status).not.toBe("discharged");
    const row = await caseRow(db());
    expect(row.dischargedAt).toBeNull();
    expect((await caseAudit(db(), "case.discharged")).length).toBe(1);
    expect((await caseAudit(db(), "case.reopened")).at(-1)!.details).toMatchObject({ reason: "Pharmacy refund missed" });
    expect((await activity(db(), "final_checkout")).status).toBe("in_progress");
  });
});
