/**
 * Builds the engine's CaseSnapshot from the DB and writes an engine result back (D-17, D-21).
 * Always called inside the `audited()` transaction, so what the engine judges is what gets committed.
 */
import { and, asc, eq } from "drizzle-orm";
import type { Queryable, Tx } from "../db/client";
import {
  activities,
  adjustments,
  charges,
  clearances,
  dischargeCases,
  documents,
  insuranceStatus,
  payments,
  type Activity,
  type DischargeCase,
} from "../db/schema";
import { ActionFailure } from "./result";
import type { ActivityKind, CaseSnapshot } from "../lib/workflow";

export interface LoadedCase {
  row: DischargeCase;
  snapshot: CaseSnapshot;
  activityRows: Activity[];
}

export async function loadCase(tx: Queryable, caseId: string): Promise<LoadedCase> {
  const [row] = await tx.select().from(dischargeCases).where(eq(dischargeCases.id, caseId)).limit(1);
  if (!row) throw new ActionFailure("not_found", `Case ${caseId} not found.`);
  const [acts, clrs, docs, chs, adjs, pays, ins] = await Promise.all([
    tx.select().from(activities).where(eq(activities.caseId, caseId)).orderBy(asc(activities.sortOrder)),
    tx.select().from(clearances).where(eq(clearances.caseId, caseId)),
    tx.select().from(documents).where(eq(documents.caseId, caseId)),
    tx.select({ amountMinor: charges.amountMinor }).from(charges).where(eq(charges.caseId, caseId)),
    tx.select({ amountMinor: adjustments.amountMinor }).from(adjustments).where(eq(adjustments.caseId, caseId)),
    tx
      .select({ amountMinor: payments.amountMinor, verificationStatus: payments.verificationStatus })
      .from(payments)
      .where(eq(payments.caseId, caseId)),
    tx.select().from(insuranceStatus).where(eq(insuranceStatus.caseId, caseId)).limit(1),
  ]);
  return {
    row,
    activityRows: acts,
    snapshot: {
      id: row.id,
      status: row.status,
      statusReason: row.statusReason,
      activities: acts.map((a) => ({
        id: a.id,
        kind: a.kind,
        ownerDepartment: a.ownerDepartment,
        assigneeId: a.assigneeId,
        status: a.status,
        statusReason: a.statusReason,
        mandatory: a.mandatory,
      })),
      clearances: clrs.map((c) => ({ id: c.id, kind: c.kind, status: c.status, reason: c.reason })),
      documents: docs.map((d) => ({ kind: d.kind, approvedVersionId: d.approvedVersionId })),
      charges: chs,
      adjustments: adjs,
      payments: pays,
      insuranceStatus: ins[0]?.status ?? "none",
    },
  };
}

export function activityOf(s: CaseSnapshot, kind: ActivityKind) {
  const a = s.activities.find((x) => x.kind === kind);
  if (!a) throw new ActionFailure("not_found", `Case ${s.id} has no ${kind.replace(/_/g, " ")} activity.`);
  return a;
}

/**
 * Persist the parts of the snapshot the engine may change: activity status/assignee/reason, clearance status,
 * case status. Money and documents are written by their own modules (the engine never invents those rows).
 */
export async function persistSnapshot(tx: Tx, before: CaseSnapshot, after: CaseSnapshot, actorId: string): Promise<void> {
  const now = new Date().toISOString();

  for (const a of after.activities) {
    const b = before.activities.find((x) => x.id === a.id);
    if (!b || (b.status === a.status && b.assigneeId === a.assigneeId && b.statusReason === a.statusReason)) continue;
    const completion =
      a.status === "completed" && b.status !== "completed"
        ? { completedById: actorId, completedAt: now }
        : a.status !== "completed" && b.status === "completed"
          ? { completedById: null, completedAt: null }
          : {};
    await tx
      .update(activities)
      .set({ status: a.status, assigneeId: a.assigneeId, statusReason: a.statusReason, updatedAt: now, ...completion })
      .where(eq(activities.id, a.id));
  }

  for (const c of after.clearances) {
    const b = before.clearances.find((x) => x.kind === c.kind);
    if (b && b.status === c.status && (b.reason ?? null) === (c.reason ?? null)) continue;
    const decided = { status: c.status, reason: c.reason ?? null, decidedById: actorId, decidedAt: now };
    if (b?.id) {
      await tx.update(clearances).set(decided).where(eq(clearances.id, b.id));
    } else {
      // Engine names a new clearance `${caseId}:${kind}` in its audit event; use the same id.
      const id = `${after.id}:${c.kind}`;
      const [existing] = await tx
        .select({ id: clearances.id })
        .from(clearances)
        .where(and(eq(clearances.caseId, after.id), eq(clearances.kind, c.kind)))
        .limit(1);
      if (existing) await tx.update(clearances).set(decided).where(eq(clearances.id, existing.id));
      else await tx.insert(clearances).values({ id, caseId: after.id, kind: c.kind, ...decided });
    }
  }

  if (before.status !== after.status || before.statusReason !== after.statusReason) {
    await tx.update(dischargeCases).set({ status: after.status, statusReason: after.statusReason }).where(eq(dischargeCases.id, after.id));
  }
}
