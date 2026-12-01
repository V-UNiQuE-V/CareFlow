"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionNotice, Field, FIELD, useCaseAction } from "../../../components/case/action-ui";
import { Button } from "../../../components/ui/button";
import { createDischargeRequestAction } from "../../../server/actions";

/**
 * FR-03: a doctor starts the discharge request. Two steps, because it starts work in every department.
 * On success the doctor lands on the new case; on failure (e.g. someone else opened one first) the message shows.
 */
export function NewRequest({ admissionId, patient, admissionNo, flagged }: { admissionId: string; patient: string; admissionNo: string; flagged: boolean }) {
  const router = useRouter();
  const act = useCaseAction();
  const [open, setOpen] = useState(false);
  const [expected, setExpected] = useState("");

  if (!open) {
    return (
      <Button variant="outline" onClick={() => setOpen(true)}>
        Start discharge request…
      </Button>
    );
  }
  return (
    <form
      className="w-full space-y-3 rounded-md bg-surface-2 px-4 py-3 sm:max-w-md"
      onSubmit={async (e) => {
        e.preventDefault();
        let caseId: string | null = null;
        await act.run(async () => {
          // datetime-local is the browser's local time; send it as an absolute instant.
          const r = await createDischargeRequestAction({ admissionId, expectedDischargeAt: expected ? new Date(expected).toISOString() : null });
          if (r.ok) caseId = r.data.caseId;
          return r;
        }, `Discharge request created for ${patient}. Opening the case…`);
        if (caseId) router.push(`/case/${encodeURIComponent(caseId)}`);
      }}
    >
      <p className="text-sm">
        Start the discharge of <strong className="font-medium">{patient}</strong> from admission <span className="font-mono text-[13px]">{admissionNo}</span>. Every
        department gets its tasks. Nothing is discharged yet.
      </p>
      {flagged ? <p className="text-sm">This record is flagged. Check it is the right patient first.</p> : null}
      <Field label="Expected to leave (optional)" hint="Your local time. The desk can plan around it.">
        {(id) => <input id={id} type="datetime-local" className={FIELD} value={expected} onChange={(e) => setExpected(e.target.value)} />}
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={act.pending}>
          {act.pending ? "Creating…" : `Request discharge of ${patient}`}
        </Button>
        <Button type="button" variant="ghost" disabled={act.pending} onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
      <ActionNotice outcome={act.outcome} />
    </form>
  );
}
