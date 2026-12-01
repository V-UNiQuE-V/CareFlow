/**
 * Assign / reassign an activity's named owner (FR-04, BUILD-PLAN 3.3, WF-07 E6, Scenario G).
 *  - Administrator only (`activity.reassign`, Q-05).
 *  - The new assignee must be an active staff member of the department that owns the activity [ASSUMED]:
 *    PRD §10.3 #4 "each activity must have an accountable person or department".
 *  - Replacing an existing assignee needs a reason [ASSUMED], kept in the audit row ("reassignment must be traceable").
 *  - Status is unchanged for an open activity; a closed one cannot be reassigned (engine, D-22).
 *  - The new assignee is notified (AC-10.1) via the notification feed derived from this audit row.
 */
import type { Db } from "../db/client";
import { findUser } from "../lib/auth/users";
import { reassignActivity, ROLE_DEPARTMENT } from "../lib/workflow";
import { failure, hasText } from "./result";
import { runCaseAction, unwrap } from "./run";

export interface AssignInput {
  caseId: string;
  activityId: string;
  assigneeId: string;
  reason?: string;
}

export function assignActivity(db: Db, actorId: string, input: AssignInput) {
  return runCaseAction(db, actorId, input.caseId, async ({ tx, loaded, require }) => {
    require("activity.reassign");
    const a = loaded.snapshot.activities.find((x) => x.id === input.activityId);
    if (!a) failure("not_found", "That activity was not found on this case.");

    const who = await findUser(tx, input.assigneeId);
    if (!who || who.isSystem || who.role === "patient") failure("invalid_input", "Choose a staff member.");
    if (!who!.active) failure("invalid_input", `${who!.name} is deactivated and cannot take work.`);
    if (ROLE_DEPARTMENT[who!.role] !== a!.ownerDepartment) {
      failure("invalid_input", `${who!.name} is not in the ${a!.ownerDepartment} department that owns this activity.`);
    }
    const reason = hasText(input.reason) ? input.reason.trim() : null;
    if (a!.assigneeId && !reason) failure("reason_required", "A reason is required to reassign work from one person to another.");

    const r = unwrap(reassignActivity(loaded.snapshot, a!.id, who!.id));
    const events = r.events.map((e, i) => (i === 0 && reason ? { ...e, details: { ...e.details, reason } } : e));
    return { value: { activityId: a!.id, assigneeId: who!.id, assigneeName: who!.name }, snapshot: r.snapshot, events };
  });
}
