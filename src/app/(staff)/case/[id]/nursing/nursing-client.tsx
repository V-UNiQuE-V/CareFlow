"use client";
import { useState } from "react";
import { VoiceTextarea } from "../../../../../components/case/voice-textarea";
import { ActionNotice, Field, FIELD, useCaseAction } from "../../../../../components/case/action-ui";
import { ClearanceBlock } from "../../../../../components/case/clearance-block";
import { when } from "../../../../../components/case/format";
import { ItemStatusBadge } from "../../../../../components/ui/badges";
import { Button } from "../../../../../components/ui/button";
import type { ChecklistItem, SettableItemStatus } from "../../../../../lib/nursing/checklist";
import { updateChecklistItemAction } from "../../../../../server/actions";
import type { ClearanceView } from "../../../../../server/view-types";

type Row = ChecklistItem & { updatedBy: string | null };

const CHOICES: { value: SettableItemStatus; label: string }[] = [
  { value: "completed", label: "Done" },
  { value: "not_applicable", label: "Not applicable" },
  { value: "cannot_complete", label: "Cannot complete" },
];

export function NursingChecklist({ caseId, label, items, asOf, editable, lockedReason }: { caseId: string; label: string; items: Row[]; asOf: string; editable: boolean; lockedReason: string | null }) {
  const done = items.filter((i) => i.status === "completed" || i.status === "not_applicable").length;
  return (
    <section aria-labelledby="checklist" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="checklist" className="font-display text-[28px] leading-[1.1]">
          Discharge checklist
        </h2>
        <span className="font-mono text-[12px] tabular text-muted-foreground">
          {done} of {items.length} closed
        </span>
      </div>
      {/* Q-16: the item list is a placeholder until the hospital supplies its own. */}
      <p className="text-sm text-muted-foreground">{label}</p>
      {lockedReason ? <p className="text-sm">{lockedReason}</p> : null}
      <ul className="divide-y divide-hairline overflow-hidden rounded-md border border-hairline bg-surface">
        {items.map((i) => (
          <ItemRow key={i.key} caseId={caseId} item={i} asOf={asOf} editable={editable} />
        ))}
      </ul>
    </section>
  );
}

function ItemRow({ caseId, item, asOf, editable }: { caseId: string; item: Row; asOf: string; editable: boolean }) {
  const act = useCaseAction();
  const pending = item.status === "pending";
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<SettableItemStatus>(pending ? "not_applicable" : "completed");
  const [reason, setReason] = useState("");
  const needsReason = choice !== "completed" || !pending;

  const save = async (status: SettableItemStatus, why?: string) => {
    const words = CHOICES.find((c) => c.value === status)!.label.toLowerCase();
    const ok = await act.run(() => updateChecklistItemAction({ caseId, key: item.key, status, reason: why }), `"${item.title}" recorded as ${words}.`);
    if (ok) {
      setOpen(false);
      setReason("");
    }
  };

  return (
    <li className="space-y-2 px-5 py-3">
      <div className="grid gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
        <div className="min-w-0">
          <p>{item.title}</p>
          {item.updatedBy && item.updatedAt ? (
            <p className="text-sm text-muted-foreground">
              {item.updatedBy}, <span className="font-mono text-[0.92em] tabular">{when(item.updatedAt, asOf)}</span>
            </p>
          ) : null}
          {item.reason ? (
            <p className="text-sm">
              <span className="text-muted-foreground">Reason: </span>
              {item.reason}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <ItemStatusBadge status={item.status} />
        </div>
      </div>

      {editable && !open ? (
        <div className="flex flex-wrap gap-2">
          {pending ? (
            <Button size="sm" variant="outline" disabled={act.pending} onClick={() => save("completed")} aria-label={`Mark done: ${item.title}`}>
              {act.pending ? "Saving…" : "Mark done"}
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" disabled={act.pending} onClick={() => setOpen(true)} aria-label={pending ? `Not applicable or cannot complete: ${item.title}` : `Correct this: ${item.title}`}>
            {pending ? "Not applicable or cannot complete…" : "Correct this…"}
          </Button>
        </div>
      ) : null}

      {editable && open ? (
        <form
          className="space-y-3 rounded-md bg-surface-2 px-4 py-3"
          onSubmit={(e) => {
            e.preventDefault();
            save(choice, reason);
          }}
        >
          <fieldset>
            <legend className="text-[13px] font-medium">{pending ? "What happened?" : "Correct to"}</legend>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
              {CHOICES.filter((c) => !pending || c.value !== "completed").map((c) => (
                <label key={c.value} className="inline-flex items-center gap-2 text-sm">
                  <input type="radio" name={`choice-${item.key}`} value={c.value} checked={choice === c.value} onChange={() => setChoice(c.value)} />
                  {c.label}
                </label>
              ))}
            </div>
          </fieldset>
          {needsReason ? (
            <Field label="Reason" hint={pending ? "Required. It shows on the case and in its history." : "Required for a correction. The earlier value stays in the history."}>
              {(id) => <VoiceTextarea id={id} rows={2} className={FIELD} value={reason} onValueChange={setReason} />}
            </Field>
          ) : null}
          <div className="flex gap-2">
            <Button type="submit" size="sm" variant="outline" disabled={act.pending}>
              {act.pending ? "Saving…" : "Save"}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={act.pending} onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
      <ActionNotice outcome={act.outcome} />
    </li>
  );
}

export function NursingClearance({ caseId, clearance, asOf, open, canSubmit }: { caseId: string; clearance: ClearanceView; asOf: string; open: string[]; canSubmit: boolean }) {
  return <ClearanceBlock caseId={caseId} clearance={clearance} asOf={asOf} canAct={canSubmit} blockers={open.map((t) => `${t}: not done yet`)} />;
}
