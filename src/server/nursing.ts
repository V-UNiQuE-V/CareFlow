/**
 * Nursing checklist + nursing clearance (FR-06, BUILD-PLAN 4.2, Scenario B).
 *  - Items: completed / not applicable (reason) / cannot complete (reason) (AC-06.2). Corrections need a reason
 *    and keep the earlier value in history (AC-06.4) [ASSUMED: reason on correction].
 *  - The `nursing_checklist` activity follows its items: any "cannot complete" → blocked (case goes on hold);
 *    all closed → completed; otherwise in progress.
 *  - Clearance only by a nurse (AC-06.3) and only once the checklist is closed: PRD §13.2 "nursing clearance must
 *    reflect activities actually performed and recorded". Submitter + time are on the clearance row and audit row.
 *  - While clearance is granted the checklist cannot be changed: revoke first (fail closed, §13.2).
 */
import { and, eq } from "drizzle-orm";
import type { Db, Tx } from "../db/client";
import { auditLog } from "../db/schema";
import {
  blockReason,
  CHECKLIST_ENTITY,
  CHECKLIST_LABEL,
  checklistState,
  isChecklistKey,
  ITEM_ACTION,
  itemEntityId,
  summarize,
  type ChecklistItem,
  type ChecklistKey,
  type ItemEvent,
  type SettableItemStatus,
} from "../lib/nursing/checklist";
import { grantClearance, isLocked, revokeClearance, type CaseSnapshot, type UnmetReason } from "../lib/workflow";
import { drive, type Step } from "./activity-sync";
import { activityOf } from "./case-store";
import { failure, hasText } from "./result";
import { runCaseAction, runRead, unwrap } from "./run";

async function itemEvents(db: Db | Tx, caseId: string): Promise<ItemEvent[]> {
  return db
    .select({ seq: auditLog.seq, at: auditLog.at, actorId: auditLog.actorId, entityId: auditLog.entityId, details: auditLog.details })
    .from(auditLog)
    .where(and(eq(auditLog.caseId, caseId), eq(auditLog.entityType, CHECKLIST_ENTITY)));
}

const SETTABLE: SettableItemStatus[] = ["completed", "not_applicable", "cannot_complete"];

function nursingClearance(s: CaseSnapshot) {
  return s.clearances.find((c) => c.kind === "nursing")?.status ?? "pending";
}

/** Bring the nursing_checklist activity in line with the items. */
function syncChecklistActivity(s: CaseSnapshot, items: ChecklistItem[], actorId: string, changed: ChecklistItem): Step {
  const sum = summarize(items);
  const current = activityOf(s, "nursing_checklist");
  if (sum.cannotComplete.length) {
    const reason = blockReason(sum);
    if (current.status === "blocked" && current.statusReason !== reason) {
      // Reason changed (another item can't be done): unblock and re-block so the history says why.
      const un = drive(s, "nursing_checklist", "in_progress", actorId);
      const re = drive(un.snapshot, "nursing_checklist", "blocked", actorId, reason);
      return { snapshot: re.snapshot, events: [...un.events, ...re.events] };
    }
    return drive(s, "nursing_checklist", "blocked", actorId, reason);
  }
  if (sum.closed) return drive(s, "nursing_checklist", "completed", actorId);
  return drive(s, "nursing_checklist", "in_progress", actorId, `Checklist item corrected: ${changed.title}`);
}

export interface UpdateItemInput {
  caseId: string;
  key: ChecklistKey;
  status: SettableItemStatus;
  reason?: string;
}

export function updateChecklistItem(db: Db, actorId: string, input: UpdateItemInput) {
  return runCaseAction(db, actorId, input.caseId, async ({ tx, loaded, require }) => {
    require("nursing_item.update");
    const s = loaded.snapshot;
    if (isLocked(s)) failure("case_locked", `Case is ${s.status}; it must be reopened before changes.`);
    if (!isChecklistKey(input.key)) failure("invalid_input", `Unknown checklist item ${String(input.key)}.`);
    if (!SETTABLE.includes(input.status)) failure("invalid_input", `Unknown item status ${String(input.status)}.`);
    if (activityOf(s, "nursing_checklist").status === "not_applicable") {
      failure("invalid_transition", "The nursing checklist is marked not applicable for this case.");
    }
    if (nursingClearance(s) === "granted") {
      failure("invalid_transition", "Nursing clearance is already submitted. Revoke it (with a reason) before changing the checklist.");
    }

    const before = checklistState(input.caseId, await itemEvents(tx, input.caseId));
    const item = before.find((i) => i.key === input.key)!;
    const reason = hasText(input.reason) ? input.reason.trim() : null;
    if (input.status !== "completed" && !reason) failure("reason_required", "A reason is required for not applicable or cannot complete.");
    if (item.status !== "pending" && !reason) failure("reason_required", `"${item.title}" is already ${item.status.replace(/_/g, " ")}; give a reason for the correction.`);
    if (item.status === input.status && item.reason === reason) failure("invalid_transition", `"${item.title}" is already ${item.status.replace(/_/g, " ")}.`);

    const updated: ChecklistItem = { ...item, status: input.status, reason, updatedById: actorId, updatedAt: new Date().toISOString() };
    const items = before.map((i) => (i.key === input.key ? updated : i));
    const event = {
      action: item.status === "pending" ? ITEM_ACTION[input.status] : "nursing_item.corrected",
      entityType: CHECKLIST_ENTITY,
      entityId: itemEntityId(input.caseId, input.key),
      caseId: input.caseId,
      details: { item: input.key, from: item.status, to: input.status, ...(reason ? { reason } : {}), ...(item.reason ? { previousReason: item.reason } : {}) },
    };
    const step = syncChecklistActivity(s, items, actorId, updated);
    return { value: { label: CHECKLIST_LABEL, items, summary: summarize(items) }, snapshot: step.snapshot, events: [event, ...step.events] };
  });
}

/** Nurse submits nursing clearance (AC-06.3). Refused while any checklist item is open. */
export function submitNursingClearance(db: Db, actorId: string, input: { caseId: string }) {
  return runCaseAction(db, actorId, input.caseId, async ({ tx, loaded, require }) => {
    require("nursing_clearance.submit");
    const s = loaded.snapshot;
    const checklist = activityOf(s, "nursing_checklist");
    if (checklist.status !== "completed" && checklist.status !== "not_applicable") {
      const sum = summarize(checklistState(input.caseId, await itemEvents(tx, input.caseId)));
      const reasons: UnmetReason[] = [
        ...sum.cannotComplete.map((i) => ({ requirementId: `checklist:${i.key}`, message: `${i.title}: cannot be completed (${i.reason})`, owner: "nursing" as const, activityId: checklist.id })),
        ...sum.pending.map((k) => ({ requirementId: `checklist:${k}`, message: `${checklistState(input.caseId, []).find((i) => i.key === k)!.title}: not recorded`, owner: "nursing" as const, activityId: checklist.id })),
      ];
      failure("not_allowed", "Nursing clearance needs every checklist item completed or marked not applicable.", reasons);
    }
    const granted = unwrap(grantClearance(s, "nursing"));
    const step = drive(granted.snapshot, "nursing_clearance", "completed", actorId);
    return { value: { clearance: "nursing" as const, status: "granted" as const }, snapshot: step.snapshot, events: [...granted.events, ...step.events] };
  });
}

/** Withdraw nursing clearance with a reason (correction path, AC-06.4). */
export function revokeNursingClearance(db: Db, actorId: string, input: { caseId: string; reason: string }) {
  return runCaseAction(db, actorId, input.caseId, async ({ loaded, require }) => {
    require("nursing_clearance.submit");
    const revoked = unwrap(revokeClearance(loaded.snapshot, "nursing", input.reason));
    const step = drive(revoked.snapshot, "nursing_clearance", "in_progress", actorId, input.reason.trim());
    return { value: { clearance: "nursing" as const, status: "revoked" as const }, snapshot: step.snapshot, events: [...revoked.events, ...step.events] };
  });
}

export function getNursingChecklist(db: Db, actorId: string, caseId: string) {
  return runRead(db, actorId, "case.read", undefined, async (actor) => {
    if (actor.role === "patient") failure("forbidden", "The nursing checklist is staff-only.");
    const items = checklistState(caseId, await itemEvents(db, caseId));
    return { label: CHECKLIST_LABEL, items, summary: summarize(items) };
  });
}
