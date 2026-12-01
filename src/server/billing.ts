/**
 * Billing, payments and financial clearance (FR-07, BUILD-PLAN 4.3, Scenarios C, H).
 *  - Money is whole paise, positive, validated at input (D-24). No row is ever edited or deleted: corrections are
 *    adjustments with a reason (Q-21), so every change stays traceable (AC-07.4).
 *  - Payments start `unverified`; only billing can verify or reject them; only `verified` counts (AC-07.2, Sc-H).
 *  - Insurance status is a separate field and never payment (AC-07.3).
 *  - Financial clearance is decided by the engine (`grantClearance`: bill prepared + nothing outstanding from
 *    verified payments). Granting it completes `payment_reconciliation` [ASSUMED]. Every money change re-runs the
 *    engine, so a later charge takes a ready case back out of "ready" (D-25).
 */
import { asc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { Db } from "../db/client";
import { adjustments, charges, insuranceStatus, INSURANCE_STATUSES, payments } from "../db/schema";
import { balance, financialClearanceCheck, grantClearance, isLocked, revokeClearance, type CaseSnapshot, type InsuranceStatus } from "../lib/workflow";
import { drive } from "./activity-sync";
import { activityOf, loadCase } from "./case-store";
import { assertAmount, failure, hasText } from "./result";
import { runCaseAction, runRead, unwrap } from "./run";

function assertOpen(s: CaseSnapshot) {
  if (isLocked(s)) failure("case_locked", `Case is ${s.status}; it must be reopened before changes.`);
}

export function recordCharge(db: Db, actorId: string, input: { caseId: string; description: string; amountMinor: number }) {
  return runCaseAction(db, actorId, input.caseId, async ({ tx, loaded, require }) => {
    require("charge.record");
    assertOpen(loaded.snapshot);
    const amountMinor = assertAmount(input.amountMinor, "Charge amount");
    if (!hasText(input.description)) failure("invalid_input", "Describe the charge.");
    const row = { id: randomUUID(), caseId: input.caseId, description: input.description.trim(), amountMinor, recordedById: actorId };
    await tx.insert(charges).values(row);
    return {
      value: row,
      events: [{ action: "bill.charge_recorded", entityType: "charge", entityId: row.id, caseId: input.caseId, details: { amountMinor, description: row.description } }],
      reload: true,
    };
  });
}

/** Q-21 [ASSUMED]: discount / write-off / correction, recorded by billing with a reason; no approval flow. Reduces the bill. */
export function recordAdjustment(db: Db, actorId: string, input: { caseId: string; amountMinor: number; reason: string }) {
  return runCaseAction(db, actorId, input.caseId, async ({ tx, loaded, require }) => {
    require("adjustment.record");
    assertOpen(loaded.snapshot);
    const amountMinor = assertAmount(input.amountMinor, "Adjustment amount");
    if (!hasText(input.reason)) failure("reason_required", "A reason is required for an adjustment.");
    const row = { id: randomUUID(), caseId: input.caseId, amountMinor, reason: input.reason.trim(), recordedById: actorId };
    await tx.insert(adjustments).values(row);
    return {
      value: row,
      events: [{ action: "bill.adjustment_recorded", entityType: "adjustment", entityId: row.id, caseId: input.caseId, details: { amountMinor, reason: row.reason } }],
      reload: true,
    };
  });
}

/** Records a payment as `unverified`. It does not reduce the balance until verified (§13.3, Sc-H). */
export function recordPayment(db: Db, actorId: string, input: { caseId: string; amountMinor: number; method: string; reference?: string }) {
  return runCaseAction(db, actorId, input.caseId, async ({ tx, loaded, require }) => {
    require("payment.record");
    assertOpen(loaded.snapshot);
    const amountMinor = assertAmount(input.amountMinor, "Payment amount");
    if (!hasText(input.method)) failure("invalid_input", "Choose a payment method.");
    const row = {
      id: randomUUID(),
      caseId: input.caseId,
      amountMinor,
      method: input.method.trim(),
      reference: hasText(input.reference) ? input.reference.trim() : null,
      verificationStatus: "unverified" as const,
      recordedById: actorId,
    };
    await tx.insert(payments).values(row);
    return {
      value: row,
      events: [{ action: "payment.recorded", entityType: "payment", entityId: row.id, caseId: input.caseId, details: { amountMinor, method: row.method, verificationStatus: "unverified" } }],
      reload: true,
    };
  });
}

/** unverified → verified | rejected. A verdict is final; a wrong one is corrected with an adjustment or a new payment. */
export function verifyPayment(db: Db, actorId: string, input: { caseId: string; paymentId: string; verdict: "verified" | "rejected"; reason?: string }) {
  return runCaseAction(db, actorId, input.caseId, async ({ tx, loaded, require }) => {
    require("payment.verify");
    assertOpen(loaded.snapshot);
    if (input.verdict !== "verified" && input.verdict !== "rejected") failure("invalid_input", "Verdict must be verified or rejected.");
    const [p] = await tx.select().from(payments).where(eq(payments.id, input.paymentId)).limit(1);
    if (!p || p.caseId !== input.caseId) failure("not_found", "That payment was not found on this case.");
    if (p!.verificationStatus !== "unverified") failure("invalid_transition", `This payment is already ${p!.verificationStatus}.`);
    if (input.verdict === "rejected" && !hasText(input.reason)) failure("reason_required", "A reason is required to reject a payment.");

    const now = new Date().toISOString();
    await tx.update(payments).set({ verificationStatus: input.verdict, verifiedById: actorId, verifiedAt: now }).where(eq(payments.id, p!.id));
    const reason = hasText(input.reason) ? input.reason.trim() : null;
    return {
      value: { ...p!, verificationStatus: input.verdict, verifiedById: actorId, verifiedAt: now },
      events: [
        {
          action: input.verdict === "verified" ? "payment.verified" : "payment.rejected",
          entityType: "payment",
          entityId: p!.id,
          caseId: input.caseId,
          details: { from: "unverified", to: input.verdict, amountMinor: p!.amountMinor, ...(reason ? { reason } : {}) },
        },
      ],
      reload: true,
    };
  });
}

/** Insurance processing status (AC-07.3). Informational only: it never changes the balance. */
export function updateInsurance(db: Db, actorId: string, input: { caseId: string; status: InsuranceStatus; payer?: string; note?: string }) {
  return runCaseAction(db, actorId, input.caseId, async ({ tx, loaded, require }) => {
    require("insurance.update");
    assertOpen(loaded.snapshot);
    if (!INSURANCE_STATUSES.includes(input.status)) failure("invalid_input", `Unknown insurance status ${String(input.status)}.`);
    const row = {
      caseId: input.caseId,
      status: input.status,
      payer: hasText(input.payer) ? input.payer.trim() : null,
      note: hasText(input.note) ? input.note.trim() : null,
      updatedAt: new Date().toISOString(),
    };
    await tx.insert(insuranceStatus).values(row).onConflictDoUpdate({ target: insuranceStatus.caseId, set: row });
    return {
      value: row,
      events: [{ action: "insurance.updated", entityType: "insurance", entityId: input.caseId, caseId: input.caseId, details: { from: loaded.snapshot.insuranceStatus ?? "none", to: input.status, payer: row.payer } }],
      reload: true,
    };
  });
}

/** Billing marks the final bill prepared (completes `bill_preparation`). Needs at least one charge [ASSUMED]. */
export function markBillPrepared(db: Db, actorId: string, input: { caseId: string }) {
  return runCaseAction(db, actorId, input.caseId, async ({ loaded, require }) => {
    const s = loaded.snapshot;
    const bill = activityOf(s, "bill_preparation");
    require("activity.update_own", { ownerDepartment: bill.ownerDepartment, assigneeId: bill.assigneeId });
    assertOpen(s);
    if (s.charges.length === 0) failure("not_allowed", "Record the itemized charges before marking the bill prepared.");
    const step = drive(s, "bill_preparation", "completed", actorId);
    if (step.events.length === 0) failure("invalid_transition", "The bill is already prepared, or its activity is on hold or not applicable.");
    return { value: { activity: "bill_preparation" as const, status: "completed" as const }, snapshot: step.snapshot, events: step.events };
  });
}

/** Financial clearance by billing (AC-07.4). Refused with plain reasons until verified payments settle the bill (Sc-C, Sc-H). */
export function grantFinancialClearance(db: Db, actorId: string, input: { caseId: string }) {
  return runCaseAction(db, actorId, input.caseId, async ({ loaded, require }) => {
    require("financial_clearance.grant");
    const granted = unwrap(grantClearance(loaded.snapshot, "financial"));
    const step = drive(granted.snapshot, "payment_reconciliation", "completed", actorId);
    return { value: { clearance: "financial" as const, status: "granted" as const }, snapshot: step.snapshot, events: [...granted.events, ...step.events] };
  });
}

export function revokeFinancialClearance(db: Db, actorId: string, input: { caseId: string; reason: string }) {
  return runCaseAction(db, actorId, input.caseId, async ({ loaded, require }) => {
    require("financial_clearance.grant");
    const revoked = unwrap(revokeClearance(loaded.snapshot, "financial", input.reason));
    const step = drive(revoked.snapshot, "payment_reconciliation", "in_progress", actorId, input.reason.trim());
    return { value: { clearance: "financial" as const, status: "revoked" as const }, snapshot: step.snapshot, events: [...revoked.events, ...step.events] };
  });
}

/** Itemized bill for staff: charges, adjustments, payments with status, and the engine's balance + clearance check. */
export function getBilling(db: Db, actorId: string, caseId: string) {
  return runRead(db, actorId, "case.read", undefined, async () => {
    const { snapshot } = await loadCase(db, caseId);
    const [chs, adjs, pays, ins] = await Promise.all([
      db.select().from(charges).where(eq(charges.caseId, caseId)).orderBy(asc(charges.createdAt)),
      db.select().from(adjustments).where(eq(adjustments.caseId, caseId)).orderBy(asc(adjustments.createdAt)),
      db.select().from(payments).where(eq(payments.caseId, caseId)).orderBy(asc(payments.createdAt)),
      db.select().from(insuranceStatus).where(eq(insuranceStatus.caseId, caseId)).limit(1),
    ]);
    return {
      charges: chs,
      adjustments: adjs,
      payments: pays,
      insurance: ins[0] ?? { caseId, status: "none" as const, payer: null, note: null, updatedAt: null },
      /** Outstanding counts verified payments only; unverified is shown separately (AC-07.1, AC-07.2). */
      balance: balance(snapshot),
      /** Why financial clearance can't be granted yet (bill not prepared, outstanding, invalid amounts). */
      clearanceCheck: financialClearanceCheck(snapshot),
    };
  });
}
