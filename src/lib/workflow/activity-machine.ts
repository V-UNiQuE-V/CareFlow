/**
 * Activity status lifecycle (WF-03, PRD §10.2, FR-04) and the activity template (Q-03).
 * Every change returns the reconciled case snapshot plus audit events; the caller persists both via `audited()`.
 * Role authority (`can()`) is checked by the caller; this module enforces state rules and the N/A policy (Q-06).
 */
import { fail, hasReason, isLocked, settle } from "./case-machine";
import { activityTitle, DEFAULT_POLICY } from "./policy";
import type { ActivitySnapshot, ActivityStatus, AuditEvent, CaseSnapshot, Department, EngineResult, Role, WorkflowPolicy } from "./types";

interface ActivityRule {
  action: string;
  reasonRequired: boolean;
}
const rule = (action: string, reasonRequired = false): ActivityRule => ({ action, reasonRequired });

export const ACTIVITY_TRANSITIONS: Record<ActivityStatus, Partial<Record<ActivityStatus, ActivityRule>>> = {
  // PRD §10.3 #6: N/A needs a reason + authority, not an assignee (Q-30).
  not_started: { assigned: rule("activity.assigned"), not_applicable: rule("activity.marked_not_applicable", true) },
  assigned: {
    assigned: rule("activity.reassigned"),
    in_progress: rule("activity.started"),
    not_applicable: rule("activity.marked_not_applicable", true),
  },
  in_progress: {
    blocked: rule("activity.blocked", true),
    completed: rule("activity.completed"),
    rejected: rule("activity.rejected", true),
  },
  blocked: { in_progress: rule("activity.unblocked") },
  rejected: { in_progress: rule("activity.rework_started") },
  completed: { in_progress: rule("activity.reopened_for_correction", true) },
  not_applicable: {},
};

/** Department each staff role acts for. Patients own nothing. */
export const ROLE_DEPARTMENT: Partial<Record<Role, Department>> = {
  doctor: "clinical",
  nurse: "nursing",
  billing: "billing",
  admin: "administration",
};

/** Activities created when a request is submitted (2.2). Ids are deterministic per case + kind. */
export function instantiateActivities(caseId: string, policy: WorkflowPolicy = DEFAULT_POLICY): ActivitySnapshot[] {
  return policy.template.map((t) => ({
    id: `${caseId}:${t.kind}`,
    kind: t.kind,
    ownerDepartment: t.ownerDepartment,
    assigneeId: null,
    status: "not_started",
    statusReason: null,
    mandatory: t.mandatory,
  }));
}

export interface ActivityChange {
  to: ActivityStatus;
  reason?: string;
  /** Required when moving to `assigned`. */
  assigneeId?: string;
  /** Required when marking not applicable (Q-06 authority). */
  actorRole?: Role;
}

function naAllowed(a: ActivitySnapshot, actorRole: Role | undefined, policy: WorkflowPolicy): string | null {
  const na = policy.template.find((t) => t.kind === a.kind)?.naPolicy ?? "never";
  const title = activityTitle(policy, a.kind);
  if (na === "never") return `${title} can never be marked not applicable.`;
  if (na === "admin" && actorRole !== "admin") return `Only an administrator can mark ${title} not applicable.`;
  if (na === "owner" && (!actorRole || ROLE_DEPARTMENT[actorRole] !== a.ownerDepartment)) {
    return `Only the owning department can mark ${title} not applicable.`;
  }
  return null;
}

export function transitionActivity(
  c: CaseSnapshot,
  activityId: string,
  change: ActivityChange,
  policy: WorkflowPolicy = DEFAULT_POLICY,
): EngineResult {
  if (isLocked(c)) return fail("case_locked", `Case is ${c.status}; it must be reopened before changes.`);
  const a = c.activities.find((x) => x.id === activityId);
  if (!a) return fail("not_found", `Activity ${activityId} not found on case ${c.id}.`);

  const r = ACTIVITY_TRANSITIONS[a.status][change.to];
  if (!r) return fail("invalid_transition", `${activityTitle(policy, a.kind)} cannot move from ${a.status} to ${change.to}.`);
  if (r.reasonRequired && !hasReason(change.reason)) return fail("reason_required", "A reason is required for this change.");

  let assigneeId = a.assigneeId;
  if (change.to === "assigned") {
    if (!change.assigneeId) return fail("assignee_required", "Choose who this activity is assigned to.");
    if (change.assigneeId === a.assigneeId) return fail("invalid_transition", "Activity is already assigned to that person.");
    assigneeId = change.assigneeId;
  }
  if (change.to === "not_applicable") {
    const denied = naAllowed(a, change.actorRole, policy);
    if (denied) return fail("not_allowed", denied);
  }

  const reason = hasReason(change.reason) ? change.reason.trim() : null;
  const event: AuditEvent = {
    action: r.action,
    entityType: "activity",
    entityId: a.id,
    caseId: c.id,
    details: {
      from: a.status,
      to: change.to,
      ...(reason ? { reason } : {}),
      ...(assigneeId !== a.assigneeId ? { assigneeFrom: a.assigneeId, assigneeTo: assigneeId } : {}),
    },
  };
  const next: ActivitySnapshot = { ...a, status: change.to, assigneeId, statusReason: reason };
  return settle({ ...c, activities: c.activities.map((x) => (x.id === a.id ? next : x)) }, [event], policy);
}

/**
 * Reassign the named person without changing status (WF-07 E6: staff unavailable). Allowed while the activity
 * is open. From `not_started` this is the normal assign transition.
 */
export function reassignActivity(
  c: CaseSnapshot,
  activityId: string,
  assigneeId: string,
  policy: WorkflowPolicy = DEFAULT_POLICY,
): EngineResult {
  const a = c.activities.find((x) => x.id === activityId);
  if (!a || isLocked(c) || a.status === "not_started" || a.status === "assigned") {
    return transitionActivity(c, activityId, { to: "assigned", assigneeId }, policy);
  }
  if (a.status === "completed" || a.status === "not_applicable") {
    return fail("invalid_transition", `${activityTitle(policy, a.kind)} is closed; it cannot be reassigned.`);
  }
  if (a.assigneeId === assigneeId) return fail("invalid_transition", "Activity is already assigned to that person.");
  const event: AuditEvent = {
    action: "activity.reassigned",
    entityType: "activity",
    entityId: a.id,
    caseId: c.id,
    details: { status: a.status, assigneeFrom: a.assigneeId, assigneeTo: assigneeId },
  };
  return settle({ ...c, activities: c.activities.map((x) => (x.id === a.id ? { ...a, assigneeId } : x)) }, [event], policy);
}
