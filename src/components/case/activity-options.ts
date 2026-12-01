/**
 * Which task controls to offer one viewer (FR-04, BUILD-PLAN 3.3). Pure. It only hides what the role could never
 * do; the server and engine still decide every change (D-33). Mirrors the engine's transition table and N/A policy.
 */
import { decide, type Principal } from "../../lib/auth/permissions";
import { DEFAULT_POLICY, type ActivityKind } from "../../lib/workflow";
import type { ActivityView } from "../../server/view-types";
import type { ActivityOptions } from "./activity-controls";

/** Tasks that complete when their record does (D-29), and where that happens. */
const COMPLETED_AT: Partial<Record<ActivityKind, { path: string; label: string }>> = {
  clinical_decision: { path: "/documents", label: "Record on Documents" },
  discharge_document: { path: "/documents", label: "Write and approve on Documents" },
  patient_instructions: { path: "/documents?doc=patient_instructions", label: "Write and approve on Documents" },
  nursing_checklist: { path: "/nursing", label: "Fill in on Nursing" },
  nursing_clearance: { path: "/nursing", label: "Submit on Nursing" },
  bill_preparation: { path: "/billing", label: "Mark prepared on Billing" },
  payment_reconciliation: { path: "/billing", label: "Clear on Billing" },
  final_checkout: { path: "/checkout", label: "Confirm on Checkout" },
};

export function activityOptions(
  a: Pick<ActivityView, "kind" | "status" | "ownerDepartment">,
  viewer: (Principal & { id: string }) | null,
  ctx: { caseId: string; locked: boolean; staff: { id: string; name: string; department: string }[]; assigneeId: string | null },
): ActivityOptions {
  const none: ActivityOptions = { start: false, unblock: false, rework: false, block: false, reject: false, notApplicable: false, completeAt: null, reassign: null };
  if (!viewer || ctx.locked) return none;
  const res = { ownerDepartment: a.ownerDepartment, assigneeId: ctx.assigneeId };
  const own = decide(viewer, "activity.update_own", res).allowed;
  const open = a.status !== "completed" && a.status !== "not_applicable";
  const na = DEFAULT_POLICY.template.find((t) => t.kind === a.kind)?.naPolicy ?? "never";
  const naAllowed =
    (a.status === "not_started" || a.status === "assigned") &&
    (na === "owner" ? decide(viewer, "activity.mark_na_own", res).allowed : na === "admin" ? viewer.role === "admin" && decide(viewer, "clearance.mark_na").allowed : false);
  const at = COMPLETED_AT[a.kind];
  return {
    start: own && (a.status === "not_started" || a.status === "assigned"),
    unblock: own && a.status === "blocked" && a.kind !== "nursing_checklist",
    rework: own && a.status === "rejected",
    block: own && a.status === "in_progress",
    reject: own && a.status === "in_progress",
    notApplicable: naAllowed,
    completeAt: own && open && at ? { href: `/case/${encodeURIComponent(ctx.caseId)}${at.path}`, label: at.label } : null,
    reassign:
      open && decide(viewer, "activity.reassign").allowed
        ? { staff: ctx.staff.filter((s) => s.department === a.ownerDepartment), currentAssigneeId: ctx.assigneeId }
        : null,
  };
}
