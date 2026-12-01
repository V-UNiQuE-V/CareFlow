/**
 * Role → action matrix (FR-01, Sc-D). Q-05 [ASSUMED] default until a stakeholder confirms.
 * Pure and synchronous: every server action calls `can()` (or `assertCan()`) before mutating.
 * Readiness/checkout *eligibility* is NOT decided here — only who may attempt an action.
 * That a case is ready is decided solely by src/lib/workflow (P2).
 */
import type { Role } from "../../db/schema";

export const ACTIONS = [
  // read
  "case.read",
  "patient.read",
  "audit.read",
  "document.read_approved",
  // clinical (doctor)
  "case.create",
  "clinical_decision.record",
  "document.write",
  "document.approve",
  "document.reject",
  "instructions.approve",
  // nursing (nurse)
  "nursing_item.update",
  "nursing_clearance.submit",
  // billing
  "charge.record",
  "payment.record",
  "payment.verify",
  "adjustment.record",
  "insurance.update",
  "financial_clearance.grant",
  // any department, inside its own responsibility (AC-04.4)
  "activity.update_own",
  "activity.mark_na_own",
  // admin
  "activity.reassign",
  "clearance.mark_na",
  "case.cancel",
  "case.reopen",
  "checkout.confirm",
  "user.manage",
] as const;
export type Action = (typeof ACTIONS)[number];

const STAFF_READ: Action[] = ["case.read", "patient.read", "audit.read", "document.read_approved"];
const OWN_ACTIVITY: Action[] = ["activity.update_own", "activity.mark_na_own"];

export const MATRIX: Record<Role, ReadonlySet<Action>> = {
  doctor: new Set<Action>([
    ...STAFF_READ,
    ...OWN_ACTIVITY,
    "case.create",
    "clinical_decision.record",
    "document.write",
    "document.approve",
    "document.reject",
    "instructions.approve",
  ]),
  nurse: new Set<Action>([...STAFF_READ, ...OWN_ACTIVITY, "nursing_item.update", "nursing_clearance.submit"]),
  billing: new Set<Action>([
    ...STAFF_READ,
    ...OWN_ACTIVITY,
    "charge.record",
    "payment.record",
    "payment.verify",
    "adjustment.record",
    "insurance.update",
    "financial_clearance.grant",
  ]),
  admin: new Set<Action>([
    ...STAFF_READ,
    "activity.reassign",
    "clearance.mark_na",
    "case.cancel",
    "case.reopen",
    "checkout.confirm",
    "user.manage",
  ]),
  // Patient view is read-only and limited to their own case (AC-09.3, AC-09.4).
  patient: new Set<Action>(["case.read", "document.read_approved"]),
};

/** The minimum a permission check needs to know about the caller. */
export interface Principal {
  id: string;
  role: Role;
  active: boolean;
  isSystem?: boolean;
  /** role=patient only */
  patientId?: string | null;
  department?: string | null;
}

/** What is being acted on. Only the fields relevant to the action need be supplied. */
export interface ResourceRef {
  /** Patient who owns the case/document being read. Required for patient-role reads. */
  patientId?: string;
  /** Department that owns the activity (for *_own actions). */
  ownerDepartment?: string;
  /** Named assignee of the activity, if any. */
  assigneeId?: string | null;
}

const ROLE_DEPARTMENT: Partial<Record<Role, string>> = {
  doctor: "clinical",
  nurse: "nursing",
  billing: "billing",
  admin: "administration",
};

export type Decision = { allowed: true } | { allowed: false; reason: string };

export function decide(user: Principal | null | undefined, action: Action, resource: ResourceRef = {}): Decision {
  if (!user) return { allowed: false, reason: "Not signed in." };
  if (user.isSystem) return { allowed: false, reason: "System accounts cannot act through the app." };
  if (!user.active) return { allowed: false, reason: "This account has been deactivated." }; // AC-01.2
  if (!MATRIX[user.role].has(action)) {
    return { allowed: false, reason: `Your role (${user.role}) is not allowed to ${action.replace(/[._]/g, " ")}.` };
  }
  if (user.role === "patient") {
    // AC-09.4: no cross-patient leakage. Missing resource info → deny, never default-allow.
    if (!user.patientId || !resource.patientId || resource.patientId !== user.patientId) {
      return { allowed: false, reason: "You can only view your own discharge." };
    }
  }
  if (action === "activity.update_own" || action === "activity.mark_na_own") {
    const ownDept = ROLE_DEPARTMENT[user.role];
    const isAssignee = resource.assigneeId != null && resource.assigneeId === user.id;
    if (!isAssignee && (!resource.ownerDepartment || resource.ownerDepartment !== ownDept)) {
      return { allowed: false, reason: "This activity belongs to another department." }; // AC-04.4
    }
  }
  return { allowed: true };
}

export function can(user: Principal | null | undefined, action: Action, resource?: ResourceRef): boolean {
  return decide(user, action, resource).allowed;
}

export class PermissionDenied extends Error {
  constructor(
    readonly action: Action,
    reason: string,
  ) {
    super(reason);
    this.name = "PermissionDenied";
  }
}

/** Throws PermissionDenied with a plain-language reason (Sc-D: refusal shown plainly). */
export function assertCan(user: Principal | null | undefined, action: Action, resource?: ResourceRef): void {
  const d = decide(user, action, resource);
  if (!d.allowed) throw new PermissionDenied(action, d.reason);
}
