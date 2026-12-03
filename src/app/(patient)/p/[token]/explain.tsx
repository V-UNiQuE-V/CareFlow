"use client";
import { useState, useTransition } from "react";
import { SampleModeNote } from "../../../../components/assist/missing-list";
import { AiDraftLabel } from "../../../../components/ui/badges";
import { Button } from "../../../../components/ui/button";
import { explainForPatientAction } from "../../../../server/actions";

/** FR-09: optional plain-language explanation from approved content only. Labelled AI; never stored. */
export function ExplainForPatient({ token, available, sample }: { token: string; available: boolean; sample: boolean }) {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!available) return null;

  return (
    <section aria-labelledby="explain" className="space-y-3 rounded-md border border-hairline bg-surface px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="explain" className="text-base font-medium">
          In plain words
        </h2>
        <Button
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError(null);
              try {
                const r = await explainForPatientAction(token);
                if (r.ok) setMessage(r.data.message);
                else setError(r.message);
              } catch {
                setError("We could not reach the server. The steps above show your progress.");
              }
            })
          }
        >
          {pending ? "Writing…" : message ? "Explain again" : "Explain my progress"}
        </Button>
      </div>
      {message ? (
        <div className="space-y-2" aria-live="polite">
          <AiDraftLabel />
          <p className="text-[15px] leading-relaxed">{message}</p>
          <p className="text-[13px] text-muted-foreground">Written by AI from your approved documents and the steps above. If anything differs, the steps and documents are correct.</p>
          {sample ? <SampleModeNote /> : null}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm">
          {error}
        </p>
      ) : null}
    </section>
  );
}
