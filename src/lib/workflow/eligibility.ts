/**
 * Checkout eligibility (FR-08, FR-11, WF-06). The ONLY place checkout readiness is decided.
 * Interprets the requirement list from the policy. Two engine invariants apply regardless of policy (Q-12: no
 * policy or override can bypass them): the case must be in an evaluable status, and no activity may be in a
 * hold status (blocked / rejected, WF-02), so "ready" and "on hold" can never be true at once.
 */
import { balance, formatInr, invalidAmounts } from "./money";
import { activityTitle, DEFAULT_POLICY } from "./policy";
import type { ActivityKind, ActivitySnapshot, ActivityStatus, CaseSnapshot, CaseStatus, Eligibility, Requirement, UnmetReason, WorkflowPolicy } from "./types";

const CLOSED = new Set(["completed", "not_applicable"]);
/** Activity statuses that put a case on hold (WF-02). Shared with the case machine. */
export const HOLD_STATUSES: ReadonlySet<ActivityStatus> = new Set(["blocked", "rejected"]);
/** Statuses in which a case can be judged for checkout at all. */
const EVALUABLE: ReadonlySet<CaseStatus> = new Set(["in_progress", "on_hold", "ready_for_checkout"]);

function holdMessage(a: ActivitySnapshot, policy: WorkflowPolicy): string {
  return `${activityTitle(policy, a.kind)} is ${a.status.replace(/_/g, " ")}${a.statusReason ? `: ${a.statusReason}` : ""}`;
}

function activityNa(c: CaseSnapshot, kind: ActivityKind | undefined): boolean {
  return !!kind && c.activities.some((a) => a.kind === kind && a.status === "not_applicable");
}

function evaluate(c: CaseSnapshot, r: Requirement, policy: WorkflowPolicy): UnmetReason[] {
  const miss = (extra: Partial<UnmetReason> = {}): UnmetReason[] => [
    { requirementId: r.id, message: r.missingMessage, owner: r.owner, ...extra },
  ];
  const chk = r.check;
  switch (chk.type) {
    case "activity_done": {
      const a = c.activities.find((x) => x.kind === chk.activity);
      return a && CLOSED.has(a.status) ? [] : miss(a ? { activityId: a.id } : {});
    }
    case "clearance_granted": {
      if (activityNa(c, chk.orActivityNotApplicable)) return [];
      const status = c.clearances.find((x) => x.kind === chk.clearance)?.status ?? "pending";
      if (chk.acceptNotApplicable && status === "not_applicable") return [];
      if (status !== "granted") return miss();
      if (chk.requireSettledBalance) {
        if (invalidAmounts(c) > 0) return miss({ message: `${r.missingMessage}: invalid billing amounts` });
        const out = balance(c).outstandingMinor;
        if (out > 0) return miss({ message: `Financial clearance granted but ${formatInr(out)} is now outstanding` });
      }
      return [];
    }
    case "document_approved": {
      if (activityNa(c, chk.orActivityNotApplicable)) return [];
      const d = c.documents.find((x) => x.kind === chk.document);
      return d?.approvedVersionId ? [] : miss();
    }
    case "no_activity_in":
      return c.activities
        .filter((a) => chk.statuses.includes(a.status))
        .map((a) => ({
          requirementId: r.id,
          message: holdMessage(a, policy),
          owner: a.ownerDepartment,
          activityId: a.id,
        }));
    case "mandatory_activities_closed":
      return c.activities
        .filter((a) => a.mandatory && !chk.except.includes(a.kind) && !CLOSED.has(a.status) && !HOLD_STATUSES.has(a.status))
        .map((a) => ({
          requirementId: r.id,
          message: `${activityTitle(policy, a.kind)} ${r.missingMessage}`,
          owner: a.ownerDepartment,
          activityId: a.id,
        }));
    case "balance_settled": {
      if (invalidAmounts(c) > 0) return miss({ message: `${r.missingMessage}: invalid billing amounts` });
      const out = balance(c).outstandingMinor;
      return out > 0 ? miss({ message: `${r.missingMessage}: ${formatInr(out)} outstanding` }) : [];
    }
  }
}

/** `{ready, reasons[]}` for a case. `reasons` is empty iff `ready`. Every reason names an owner department. */
export function checkoutEligibility(c: CaseSnapshot, policy: WorkflowPolicy = DEFAULT_POLICY): Eligibility {
  if (!EVALUABLE.has(c.status)) {
    return {
      ready: false,
      reasons: [{ requirementId: "case_status", message: `Case is ${c.status.replace(/_/g, " ")}`, owner: "administration" }],
    };
  }
  const held: UnmetReason[] = c.activities
    .filter((a) => HOLD_STATUSES.has(a.status))
    .map((a) => ({ requirementId: "no_blocked_activity", message: holdMessage(a, policy), owner: a.ownerDepartment, activityId: a.id }));
  const reasons = [...held, ...policy.requirements.flatMap((r) => evaluate(c, r, policy))];
  return { ready: reasons.length === 0, reasons };
}
