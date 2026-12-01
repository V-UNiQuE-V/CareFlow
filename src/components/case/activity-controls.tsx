"use client";
/**
 * Per-task controls on the case overview (FR-04, BUILD-PLAN 3.3). The page only offers what the viewer's role
 * could do; the server re-checks everything (`updateActivityAction`, `assignActivityAction`).
 * Reasons are required for block / reject / not applicable / replacing an assignee (AC-04.3), so those open a
 * small form first. Input is kept on failure (B-06).
 */
import Link from "next/link";
import { useState } from "react";
import { assignActivityAction, updateActivityAction } from "../../server/actions";
import { Button } from "../ui/button";
import { ActionNotice, Field, FIELD, useCaseAction } from "./action-ui";

export interface ActivityOptions {
  start: boolean;
  unblock: boolean;
  rework: boolean;
  block: boolean;
  reject: boolean;
  notApplicable: boolean;
  /** Where this task is completed, when it follows a record (documents, nursing, billing, checkout). */
  completeAt: { href: string; label: string } | null;
  /** Admin only: staff of the owning department. */
  reassign: { staff: { id: string; name: string }[]; currentAssigneeId: string | null } | null;
}

type Mode = null | "blocked" | "rejected" | "not_applicable" | "assign";
const REASON_LABEL: Record<Exclude<Mode, null | "assign">, string> = {
  blocked: "What is blocking it?",
  rejected: "Why is it rejected?",
  not_applicable: "Why does this case not need it?",
};
const CONFIRM: Record<Exclude<Mode, null | "assign">, string> = { blocked: "Mark blocked", rejected: "Reject task", not_applicable: "Mark not applicable" };

export function ActivityControls({ caseId, activityId, title, options }: { caseId: string; activityId: string; title: string; options: ActivityOptions }) {
  const act = useCaseAction();
  const [mode, setMode] = useState<Mode>(null);
  const [reason, setReason] = useState("");
  const [assignee, setAssignee] = useState("");
  const o = options;

  const move = async (to: "in_progress" | "blocked" | "rejected" | "not_applicable", success: string, why?: string) => {
    if (await act.run(() => updateActivityAction({ caseId, activityId, to, reason: why }), success)) {
      setMode(null);
      setReason("");
    }
  };

  const any = o.start || o.unblock || o.rework || o.block || o.reject || o.notApplicable || o.completeAt || o.reassign;
  if (!any) return null;

  return (
    <div className="mt-2 space-y-2">
      {mode === null ? (
        <div className="flex flex-wrap items-center gap-2">
          {o.start ? (
            <Button size="sm" variant="outline" disabled={act.pending} onClick={() => move("in_progress", `${title} started.`)} aria-label={`Start ${title}`}>
              Start
            </Button>
          ) : null}
          {o.unblock ? (
            <Button size="sm" variant="outline" disabled={act.pending} onClick={() => move("in_progress", `${title} unblocked.`)} aria-label={`Unblock ${title}`}>
              Unblock
            </Button>
          ) : null}
          {o.rework ? (
            <Button size="sm" variant="outline" disabled={act.pending} onClick={() => move("in_progress", `${title} back in progress.`)} aria-label={`Rework ${title}`}>
              Rework
            </Button>
          ) : null}
          {o.completeAt ? (
            <Link href={o.completeAt.href} className="text-sm underline underline-offset-2">
              {o.completeAt.label}
            </Link>
          ) : null}
          {o.block ? (
            <Button size="sm" variant="ghost" disabled={act.pending} onClick={() => setMode("blocked")} aria-label={`Block ${title}`}>
              Block…
            </Button>
          ) : null}
          {o.reject ? (
            <Button size="sm" variant="ghost" disabled={act.pending} onClick={() => setMode("rejected")} aria-label={`Reject ${title}`}>
              Reject…
            </Button>
          ) : null}
          {o.notApplicable ? (
            <Button size="sm" variant="ghost" disabled={act.pending} onClick={() => setMode("not_applicable")} aria-label={`Mark ${title} not applicable`}>
              Not applicable…
            </Button>
          ) : null}
          {o.reassign ? (
            <Button size="sm" variant="ghost" disabled={act.pending} onClick={() => setMode("assign")} aria-label={`${o.reassign.currentAssigneeId ? "Reassign" : "Assign"} ${title}`}>
              {o.reassign.currentAssigneeId ? "Reassign…" : "Assign…"}
            </Button>
          ) : null}
        </div>
      ) : mode === "assign" && o.reassign ? (
        <form
          className="space-y-2 rounded-md bg-surface-2 px-4 py-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!assignee) return act.refuse("Choose who takes this task.");
            const name = o.reassign!.staff.find((s) => s.id === assignee)?.name ?? "them";
            if (await act.run(() => assignActivityAction({ caseId, activityId, assigneeId: assignee, reason }), `${title} assigned to ${name}.`)) {
              setMode(null);
              setReason("");
            }
          }}
        >
          <Field label={`Who takes ${title.toLowerCase()}?`}>
            {(id) => (
              <select id={id} className={FIELD} value={assignee} onChange={(e) => setAssignee(e.target.value)}>
                <option value="">Choose a person</option>
                {o.reassign!.staff
                  .filter((s) => s.id !== o.reassign!.currentAssigneeId)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            )}
          </Field>
          {o.reassign.currentAssigneeId ? (
            <Field label="Why is it moving?" hint="Required when work moves from one person to another.">
              {(id) => <input id={id} className={FIELD} value={reason} onChange={(e) => setReason(e.target.value)} />}
            </Field>
          ) : null}
          <div className="flex gap-2">
            <Button type="submit" size="sm" variant="outline" disabled={act.pending}>
              {act.pending ? "Saving…" : o.reassign.currentAssigneeId ? "Reassign" : "Assign"}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={act.pending} onClick={() => setMode(null)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : mode !== "assign" && mode !== null ? (
        <form
          className="space-y-2 rounded-md bg-surface-2 px-4 py-3"
          onSubmit={(e) => {
            e.preventDefault();
            const words = mode === "blocked" ? "blocked" : mode === "rejected" ? "rejected" : "marked not applicable";
            move(mode, `${title} ${words}.`, reason);
          }}
        >
          <Field label={REASON_LABEL[mode]} hint="Required. It shows on the case and in its history.">
            {(id) => <input id={id} className={FIELD} value={reason} onChange={(e) => setReason(e.target.value)} />}
          </Field>
          <div className="flex gap-2">
            <Button type="submit" size="sm" variant="outline" disabled={act.pending}>
              {act.pending ? "Saving…" : CONFIRM[mode]}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={act.pending} onClick={() => setMode(null)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
      <ActionNotice outcome={act.outcome} />
    </div>
  );
}
