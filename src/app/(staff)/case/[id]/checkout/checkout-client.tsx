"use client";
import { useState } from "react";
import { VoiceTextarea } from "../../../../../components/case/voice-textarea";
import { ActionNotice, Field, FIELD, useCaseAction } from "../../../../../components/case/action-ui";
import { Button } from "../../../../../components/ui/button";
import { confirmCheckoutAction, reopenCaseAction } from "../../../../../server/actions";

/** Two steps, because discharge is official and locks the case (DESIGN-SYSTEM §1.11). */
export function ConfirmDischarge({ caseId, patient }: { caseId: string; patient: string }) {
  const act = useCaseAction();
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="space-y-3 rounded-md border border-hairline bg-surface px-5 py-4">
      {confirming ? (
        <>
          <p className="text-[15px]">
            Confirm that {patient} has left with their documents and the bill settled. This is recorded with your name and the time.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={act.pending} onClick={() => act.run(() => confirmCheckoutAction({ caseId }), `${patient} is discharged. The case is now locked.`)}>
              {act.pending ? "Confirming…" : `Confirm discharge of ${patient}`}
            </Button>
            <Button variant="ghost" disabled={act.pending} onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </div>
        </>
      ) : (
        <Button onClick={() => setConfirming(true)}>Discharge {patient}…</Button>
      )}
      <ActionNotice outcome={act.outcome} />
    </div>
  );
}

/** Q-12: an administrator reopens a discharged case with a reason; the earlier discharge stays in the history. */
export function ReopenCase({ caseId }: { caseId: string }) {
  const act = useCaseAction();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  if (!open) {
    return (
      <div className="space-y-2">
        <Button variant="outline" onClick={() => setOpen(true)}>
          Reopen this case…
        </Button>
        <ActionNotice outcome={act.outcome} />
      </div>
    );
  }
  return (
    <form
      className="space-y-3 rounded-md border border-hairline bg-surface px-5 py-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await act.run(() => reopenCaseAction({ caseId, reason }), "Case reopened. It goes back through the sign-offs before checkout.")) {
          setOpen(false);
          setReason("");
        }
      }}
    >
      <Field label="Why is this case reopened?" hint="Required. Kept in the case history with your name and the time.">
        {(id) => <VoiceTextarea id={id} rows={3} className={FIELD} value={reason} onValueChange={setReason} />}
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="outline" disabled={act.pending}>
          {act.pending ? "Reopening…" : "Reopen case"}
        </Button>
        <Button type="button" variant="ghost" disabled={act.pending} onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
      <ActionNotice outcome={act.outcome} />
    </form>
  );
}
