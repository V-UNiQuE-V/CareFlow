/**
 * Keeps an activity that mirrors a record (document, checklist, clearance, bill) in step with that record
 * (D-21 follow-up). Every step goes through the engine's transition table, so each one is legal and audited.
 * The engine still judges readiness from the record itself; this only keeps the activity list truthful.
 */
import type { AuditEvent } from "../db/audit";
import { transitionActivity, type ActivityKind, type CaseSnapshot } from "../lib/workflow";
import { unwrap } from "./run";

export interface Step {
  snapshot: CaseSnapshot;
  events: AuditEvent[];
}

type Target = "in_progress" | "completed" | "blocked";

/**
 * Move the `kind` activity towards `target` along legal transitions, assigning it to `actorId` if nobody holds it.
 * Returns the snapshot unchanged when the activity is already there, is N/A, or no legal path exists
 * (e.g. it is `rejected` by its owner: a record change does not overrule that).
 */
export function drive(s: CaseSnapshot, kind: ActivityKind, target: Target, actorId: string, reason?: string): Step {
  const events: AuditEvent[] = [];
  const step = (to: Parameters<typeof transitionActivity>[2]) => {
    const a = s.activities.find((x) => x.kind === kind)!;
    const r = unwrap(transitionActivity(s, a.id, to));
    s = r.snapshot;
    events.push(...r.events);
  };
  const status = () => s.activities.find((x) => x.kind === kind)?.status;

  if (!status() || status() === "not_applicable" || status() === target) return { snapshot: s, events };

  // Leave a closed activity only with a reason (completed → in_progress needs one).
  if (status() === "completed") {
    if (!reason) return { snapshot: s, events };
    step({ to: "in_progress", reason });
  }
  if (status() === "not_started") step({ to: "assigned", assigneeId: actorId });
  if (status() === "assigned") step({ to: "in_progress" });
  if (status() === "blocked" && target !== "blocked") step({ to: "in_progress" });
  if (status() !== "in_progress") return { snapshot: s, events };

  if (target === "completed") step({ to: "completed" });
  if (target === "blocked") step({ to: "blocked", reason: reason ?? "Cannot be completed" });
  return { snapshot: s, events };
}
