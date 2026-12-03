"use client";
import { useState, useTransition } from "react";
import { ActionNotice, type Outcome } from "../case/action-ui";
import { AiDraftLabel } from "../ui/badges";
import { Button } from "../ui/button";
import { summariseForStaffAction } from "../../server/actions";
import type { StaffSummary, SummaryTopic } from "../../server/assist";
import type { AiAvailability } from "./ai-draft-request";
import { MissingList, SampleModeNote } from "./missing-list";

/**
 * BUILD-PLAN 5.3: on-demand AI summary for staff. Read-only: it is shown, never stored, and changes nothing.
 * Readiness on this page still comes from the engine (AC-08.4). AI off → says so (Sc-E).
 */
export function AiSummary({ caseId, topic, title, ai }: { caseId: string; topic: SummaryTopic; title: string; ai: AiAvailability }) {
  const [pending, start] = useTransition();
  const [summary, setSummary] = useState<StaffSummary | null>(null);
  const [failure, setFailure] = useState<Outcome | null>(null);
  const headingId = `ai-summary-${topic}`;

  const run = () =>
    start(async () => {
      setFailure(null);
      try {
        const r = await summariseForStaffAction({ caseId, topic });
        if (r.ok) setSummary(r.data);
        else setFailure({ ok: false, message: r.message });
      } catch {
        setFailure({ ok: false, message: "The server could not be reached. Continue manually, or try again." });
      }
    });

  return (
    <section aria-labelledby={headingId} className="space-y-3 rounded-md border border-hairline bg-surface px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} className="text-base font-medium">
          {title}
        </h2>
        {ai !== "off" ? (
          <Button variant="outline" size="sm" disabled={pending} onClick={run}>
            {pending ? "Summarising…" : summary ? "Summarise again" : "Summarise with AI"}
          </Button>
        ) : null}
      </div>
      {ai === "off" ? <p className="text-sm text-muted-foreground">AI summaries are switched off. Everything on this page is the record itself.</p> : null}
      {summary ? (
        <div className="space-y-2" aria-live="polite">
          <AiDraftLabel />
          <p className="text-[15px] leading-relaxed">{summary.text}</p>
          {summary.points.length > 0 ? (
            <ul className="list-disc pl-5 text-sm">
              {summary.points.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          ) : null}
          <MissingList items={summary.missing} title="The summary could not tell from the record:" />
          <p className="text-[13px] text-muted-foreground">Check it against the record on this page. This summary changes nothing and is not saved.</p>
          {summary.source === "fixture" ? <SampleModeNote /> : null}
        </div>
      ) : null}
      <ActionNotice outcome={failure} />
    </section>
  );
}
