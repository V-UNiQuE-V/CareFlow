"use client";
import { useState } from "react";
import { VoiceTextarea } from "../case/voice-textarea";
import { ActionNotice, Field, FIELD, useCaseAction } from "../case/action-ui";
import { Button } from "../ui/button";
import { draftDischargeSummaryWithAiAction } from "../../server/actions";
import { SampleModeNote } from "./missing-list";

export type AiAvailability = "off" | "sample" | "live";

/**
 * BUILD-PLAN 5.2 / Sc-F: a doctor asks for an AI draft of the discharge summary. It is saved as a new DRAFT version,
 * labelled AI, with its missing facts listed. Approval stays a separate, human step. With AI off (Sc-E) this says so
 * and the hand-written editor is the path.
 */
export function AiDraftRequest({ caseId, nextVersion, ai }: { caseId: string; nextVersion: number; ai: AiAvailability }) {
  const act = useCaseAction();
  const [notes, setNotes] = useState("");

  return (
    <section aria-labelledby="ai-draft" className="space-y-3">
      <h2 id="ai-draft" className="text-base font-medium">
        Or start from an AI draft
      </h2>
      {ai === "off" ? (
        <p className="rounded-md border border-hairline bg-surface px-5 py-4 text-sm text-muted-foreground">
          AI drafting is switched off. Write the summary by hand above; everything else works as usual.
        </p>
      ) : (
        <form
          className="space-y-3 rounded-md border border-hairline bg-surface px-5 py-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await act.run(() => draftDischargeSummaryWithAiAction({ caseId, notes }), `AI draft saved as version ${nextVersion}. It is not official until a doctor approves it.`)) setNotes("");
          }}
        >
          <Field
            label="Notes for the draft (optional)"
            hint="Diagnoses, medicines with dose and frequency, follow-up. The draft uses only these notes and the admission record. Anything missing is listed, never guessed."
          >
            {(id) => <VoiceTextarea id={id} className={`${FIELD} min-h-24 leading-relaxed`} value={notes} onValueChange={setNotes} />}
          </Field>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="outline" disabled={act.pending}>
              {act.pending ? "Drafting…" : `Draft with AI as version ${nextVersion}`}
            </Button>
          </div>
          {ai === "sample" ? <SampleModeNote /> : null}
          <ActionNotice outcome={act.outcome} />
        </form>
      )}
    </section>
  );
}
