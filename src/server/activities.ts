/**
 * Generic activity update (FR-04, BUILD-PLAN 3.3, WF-03): start, block / unblock, reject / rework, not applicable.
 *  - Only inside your own department or on a task assigned to you (`activity.update_own`, AC-04.4).
 *  - Blocked, rejected and not applicable need a reason (AC-04.3); the engine refuses without one.
 *  - N/A authority is the engine's (Q-06). Nursing clearance N/A is admin only and also marks the clearance
 *    record not applicable, so the two never disagree (D-21).
 *  - "Completed" is not offered here for tasks that mirror a record (document, checklist, clearance, bill,
 *    checkout): those complete when the record does (D-29), on their own page. The clinical decision has its
 *    own action (D-35).
 */
import type { Db } from "../db/client";
import { markClearanceNotApplicable, transitionActivity, type ActivityStatus } from "../lib/workflow";
import { failure } from "./result";
import { runCaseAction, unwrap } from "./run";

export const MANUAL_TARGETS = ["in_progress", "blocked", "rejected", "not_applicable"] as const;
export type ManualTarget = (typeof MANUAL_TARGETS)[number];

export interface UpdateActivityInput {
  caseId: string;
  activityId: string;
  to: ManualTarget;
  reason?: string;
}

export function updateActivity(db: Db, actorId: string, input: UpdateActivityInput) {
  return runCaseAction(db, actorId, input.caseId, async ({ actor, loaded, require }) => {
    if (!MANUAL_TARGETS.includes(input.to)) failure("invalid_input", `Tasks cannot be set to ${String(input.to)} here.`);
    const a = loaded.snapshot.activities.find((x) => x.id === input.activityId);
    if (!a) failure("not_found", "That task was not found on this case.");
    const resource = { ownerDepartment: a!.ownerDepartment, assigneeId: a!.assigneeId };

    let s = loaded.snapshot;
    const events = [];
    const step = (to: ActivityStatus, extra: { reason?: string; assigneeId?: string } = {}) => {
      const r = unwrap(transitionActivity(s, a!.id, { to, actorRole: actor.role, ...extra }));
      s = r.snapshot;
      events.push(...r.events);
    };

    if (input.to === "not_applicable") {
      if (a!.kind === "nursing_clearance") {
        require("clearance.mark_na");
        step("not_applicable", { reason: input.reason });
        const c = unwrap(markClearanceNotApplicable(s, "nursing", input.reason ?? "", actor.role));
        s = c.snapshot;
        events.push(...c.events);
      } else {
        require("activity.mark_na_own", resource);
        step("not_applicable", { reason: input.reason });
      }
    } else {
      require("activity.update_own", resource);
      if (a!.kind === "nursing_checklist" && a!.status === "blocked") {
        failure("invalid_transition", "This task is blocked by a checklist item that cannot be completed. Correct that item on the Nursing page.");
      }
      // Starting an unowned task assigns it to whoever starts it.
      if (input.to === "in_progress" && a!.status === "not_started") step("assigned", { assigneeId: actor.id });
      step(input.to, { reason: input.reason });
    }
    return { value: { activityId: a!.id, status: input.to }, snapshot: s, events };
  });
}
