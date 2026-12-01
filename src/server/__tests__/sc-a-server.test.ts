// Scenario A (FR-03…FR-08, FR-10, FR-12) through the server layer: CF-DEMO-001 goes from requested to
// ready_for_checkout using only P3a operations, every step audited, desk notified when ready.
import { describe, expect, it } from "vitest";
import { NURSING_CHECKLIST } from "../../lib/nursing/checklist";
import { grantFinancialClearance, markBillPrepared, recordPayment, verifyPayment } from "../billing";
import { approveDocumentVersion, saveDocumentDraft } from "../documents";
import { listNotifications, markNotificationsRead } from "../notifications";
import { submitNursingClearance, updateChecklistItem } from "../nursing";
import { ADMIN, BILL, BILL2, CASE, caseAudit, caseRow, DEMO_TOTAL, DOC, err, NURSE, ok, PATIENT, recordClinicalDecision, useDb } from "./helpers";

const { db } = useDb();

describe("Sc-A happy path via server operations", () => {
  it("reaches ready_for_checkout only when every requirement is met, and notifies the desk", async () => {
    await recordClinicalDecision(db());
    for (const kind of ["discharge_summary", "patient_instructions"] as const) {
      const v = ok(await saveDocumentDraft(db(), DOC, { caseId: CASE, kind, body: `Synthetic ${kind}` })).value;
      ok(await approveDocumentVersion(db(), DOC, { caseId: CASE, versionId: v.id }));
    }
    for (const { key } of NURSING_CHECKLIST) ok(await updateChecklistItem(db(), NURSE, { caseId: CASE, key, status: "completed" }));
    ok(await submitNursingClearance(db(), NURSE, { caseId: CASE }));
    ok(await markBillPrepared(db(), BILL, { caseId: CASE }));
    ok(await verifyPayment(db(), BILL2, { caseId: CASE, paymentId: "pay-001", verdict: "verified" }));
    const p = ok(await recordPayment(db(), BILL, { caseId: CASE, amountMinor: DEMO_TOTAL - 500_000, method: "card" })).value;
    const v = ok(await verifyPayment(db(), BILL2, { caseId: CASE, paymentId: p.id, verdict: "verified" }));
    expect(v.case.status).not.toBe("ready_for_checkout"); // financial clearance still missing
    // Financial clearance is missing; payment reconciliation closes when that clearance is granted.
    expect(v.case.eligibility.reasons.map((r) => r.message)).toEqual(["Financial clearance missing", "Payment reconciliation is still open"]);

    const last = ok(await grantFinancialClearance(db(), BILL, { caseId: CASE }));
    expect(last.case).toMatchObject({ status: "ready_for_checkout", eligibility: { ready: true, reasons: [] } });
    expect((await caseRow(db())).status).toBe("ready_for_checkout");

    // Requested ≠ ready ≠ discharged: nothing here discharges.
    expect((await caseRow(db())).dischargedAt).toBeNull();

    const statuses = (await caseAudit(db(), "case.status_changed")).map((e) => (e.details as { to: string }).to);
    expect(statuses).toEqual(["in_progress", "ready_for_checkout"]);

    const feed = ok(await listNotifications(db(), ADMIN));
    expect(feed.items.map((n) => n.key)).toContain(`ready:${CASE}`);
    const marked = ok(await markNotificationsRead(db(), ADMIN, [`ready:${CASE}`]));
    expect(marked.marked).toEqual([`ready:${CASE}`]);
    const again = ok(await listNotifications(db(), ADMIN));
    expect(again.items.find((n) => n.key === `ready:${CASE}`)!.read).toBe(true);
    expect(err(await markNotificationsRead(db(), ADMIN, [`ready:${CASE}`])).code).toBe("invalid_input");
  });

  it("patients cannot use staff operations or the staff feed (FR-09, AC-09.4)", async () => {
    expect(err(await listNotifications(db(), PATIENT)).code).toBe("forbidden");
    expect(err(await updateChecklistItem(db(), PATIENT, { caseId: CASE, key: "vitals_recorded", status: "completed" })).code).toBe("forbidden");
  });

  it("an unknown case is not found and nothing is written", async () => {
    const before = (await caseAudit(db())).length;
    expect(err(await markBillPrepared(db(), BILL, { caseId: "CF-NOPE" })).code).toBe("not_found");
    expect((await caseAudit(db())).length).toBe(before);
  });
});
