/**
 * Final checkout and reopen (FR-11, BUILD-PLAN 4.4, Scenarios A, B, C).
 *  - Only the engine decides readiness: `confirmDischarge` refuses with the engine's own reasons unless the case is
 *    `ready_for_checkout` and every requirement is met. There is no override (Q-12).
 *  - Only an admin confirms (`checkout.confirm`, Q-09 [ASSUMED]) and reopens (`case.reopen`, reason required, Q-12).
 *  - Discharge stamps the case and its admission with who and when; the case is then locked (isLocked).
 *  - Reopen clears the stamp on the case and returns the admission to active [ASSUMED]; the audit log keeps the
 *    earlier discharge (who, when) and the reopen reason, so the full trace stays (AC-11.3).
 */
import { eq } from "drizzle-orm";
import { admissions, dischargeCases } from "../db/schema";
import type { Db } from "../db/client";
import { confirmDischarge, isLocked, reopenCase, transitionActivity } from "../lib/workflow";
import { activityOf } from "./case-store";
import { failure, hasText } from "./result";
import { runCaseAction, unwrap } from "./run";

/** Admin confirms final discharge. Refused with the engine's reasons when anything is still open. */
export function confirmCheckout(db: Db, actorId: string, input: { caseId: string }) {
  return runCaseAction(db, actorId, input.caseId, async ({ tx, loaded, require }) => {
    require("checkout.confirm");
    const r = unwrap(confirmDischarge(loaded.snapshot));
    const now = new Date().toISOString();
    const [row] = await tx.select({ admissionId: dischargeCases.admissionId }).from(dischargeCases).where(eq(dischargeCases.id, input.caseId)).limit(1);
    await tx.update(dischargeCases).set({ dischargedById: actorId, dischargedAt: now }).where(eq(dischargeCases.id, input.caseId));
    await tx.update(admissions).set({ status: "discharged", dischargedAt: now }).where(eq(admissions.id, row!.admissionId));
    return { value: { status: "discharged" as const, dischargedAt: now }, snapshot: r.snapshot, events: r.events };
  });
}

/** Authorized reopen of a discharged case, with a reason (Q-12). The case goes back through the engine. */
export function reopenDischargedCase(db: Db, actorId: string, input: { caseId: string; reason: string }) {
  return runCaseAction(db, actorId, input.caseId, async ({ tx, loaded, require }) => {
    require("case.reopen");
    if (loaded.snapshot.status !== "discharged") failure("invalid_transition", `Only a discharged case can be reopened; this one is ${loaded.snapshot.status.replace(/_/g, " ")}.`);
    if (!hasText(input.reason)) failure("reason_required", "A reason is required to reopen a discharged case.");
    const r = unwrap(reopenCase(loaded.snapshot, input.reason));
    const [row] = await tx.select({ admissionId: dischargeCases.admissionId }).from(dischargeCases).where(eq(dischargeCases.id, input.caseId)).limit(1);
    await tx.update(dischargeCases).set({ dischargedById: null, dischargedAt: null }).where(eq(dischargeCases.id, input.caseId));
    await tx.update(admissions).set({ status: "active", dischargedAt: null }).where(eq(admissions.id, row!.admissionId));
    return { value: { status: r.snapshot.status, reason: input.reason.trim() }, snapshot: r.snapshot, events: r.events };
  });
}

/**
 * Doctor records the clinical discharge decision (FR-03, Sc-A). Moves `clinical_decision` to completed through
 * the engine's transition table. A doctor only, never AI (B-01).
 */
export function recordClinicalDecision(db: Db, actorId: string, input: { caseId: string }) {
  return runCaseAction(db, actorId, input.caseId, async ({ loaded, require }) => {
    require("clinical_decision.record");
    let s = loaded.snapshot;
    const a = activityOf(s, "clinical_decision");
    if (isLocked(s)) failure("case_locked", `Case is ${s.status}; it must be reopened before changes.`);
    if (a.status === "completed") failure("invalid_transition", "The clinical discharge decision is already recorded.");
    if (a.status === "not_applicable") failure("invalid_transition", "The clinical decision is marked not applicable on this case.");
    const events = [];
    const path: Parameters<typeof transitionActivity>[2][] = [];
    if (a.status === "not_started") path.push({ to: "assigned", assigneeId: actorId });
    if (a.status !== "in_progress") path.push({ to: "in_progress" });
    path.push({ to: "completed" });
    for (const to of path) {
      const r = unwrap(transitionActivity(s, a.id, to));
      s = r.snapshot;
      events.push(...r.events);
    }
    return { value: { activity: "clinical_decision" as const, status: "completed" as const }, snapshot: s, events };
  });
}
