"use client";
import { useState } from "react";
import { ActionNotice, Field, FIELD, useCaseAction } from "../../../../../components/case/action-ui";
import { when } from "../../../../../components/case/format";
import { AiDraftRequest, type AiAvailability } from "../../../../../components/assist/ai-draft-request";
import { MissingList } from "../../../../../components/assist/missing-list";
import { ActivityStatusBadge, AiDraftLabel } from "../../../../../components/ui/badges";
import { Button } from "../../../../../components/ui/button";
import type { DocumentKind } from "../../../../../lib/workflow";
import { approveDocumentAction, recordClinicalDecisionAction, rejectDocumentAction, saveDocumentDraftAction } from "../../../../../server/actions";
import type { ActivityView } from "../../../../../server/view-types";

export interface VersionRow {
  id: string;
  version: number;
  status: "draft" | "approved" | "rejected" | "superseded";
  source: "manual" | "ai";
  body: string;
  author: string;
  createdAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  /** AI drafts only (Sc-F, AC-05.5). */
  missingFields: string[];
}

const STATUS_WORDS: Record<VersionRow["status"], string> = {
  draft: "Draft, waiting for a doctor",
  approved: "Approved, official",
  rejected: "Rejected",
  superseded: "Replaced by a later version",
};

/** FR-03: the doctor's own decision that the patient may go. Never AI (B-01). */
export function ClinicalDecision({ caseId, activity, asOf, canRecord }: { caseId: string; activity: ActivityView; asOf: string; canRecord: boolean }) {
  const act = useCaseAction();
  const done = activity.status === "completed";
  return (
    <section aria-labelledby="decision" className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-hairline bg-surface px-5 py-4">
      <div className="space-y-1">
        <h2 id="decision" className="text-base font-medium">
          Clinical discharge decision
        </h2>
        <p className="text-sm text-muted-foreground">
          {done && activity.completed ? (
            <>
              Recorded by <span className="signature">{activity.completed.by}</span> at{" "}
              <span className="font-mono text-[0.92em] tabular">{when(activity.completed.at, asOf)}</span>
            </>
          ) : (
            "The doctor confirms the patient is clinically fit to go home."
          )}
        </p>
        <ActionNotice outcome={act.outcome} className="mt-2" />
      </div>
      <div className="flex items-center gap-3">
        <ActivityStatusBadge status={activity.status} />
        {canRecord && !done && activity.status !== "not_applicable" ? (
          <Button variant="outline" disabled={act.pending} onClick={() => act.run(() => recordClinicalDecisionAction({ caseId }), "Clinical discharge decision recorded.")}>
            {act.pending ? "Recording…" : "Record decision: fit for discharge"}
          </Button>
        ) : null}
      </div>
    </section>
  );
}

export function DocumentWorkspace(props: {
  caseId: string;
  kind: DocumentKind;
  title: string;
  versions: VersionRow[];
  asOf: string;
  canWrite: boolean;
  canApprove: boolean;
  canReject: boolean;
  /** Offered for the discharge summary only (BUILD-PLAN 5.2). */
  ai: AiAvailability | null;
}) {
  const { caseId, kind, title, versions, asOf, canWrite, canApprove, canReject, ai } = props;
  const latest = versions[0];
  const draft = versions.find((v) => v.status === "draft") ?? null;
  const official = versions.find((v) => v.status === "approved") ?? null;
  const reviewable = draft && (canApprove || canReject);

  return (
    <div className="grid gap-8 lg:grid-cols-12">
      <div className="min-w-0 space-y-8 lg:col-span-7">
        {draft ? <DraftReview caseId={caseId} draft={draft} asOf={asOf} canApprove={canApprove} canReject={canReject} /> : null}
        {canWrite ? <Editor key={latest?.id ?? "new"} caseId={caseId} kind={kind} title={title} nextVersion={(latest?.version ?? 0) + 1} start={latest?.body ?? ""} fromAi={latest?.source === "ai"} primary={!reviewable} /> : null}
        {canWrite && ai ? <AiDraftRequest caseId={caseId} nextVersion={(latest?.version ?? 0) + 1} ai={ai} /> : null}
        {!draft && !canWrite ? (
          <p className="rounded-md border border-hairline bg-surface px-5 py-4 text-sm text-muted-foreground">No draft is waiting for review.</p>
        ) : null}
      </div>
      <div className="min-w-0 space-y-8 lg:col-span-5">
        <section aria-labelledby="official" className="space-y-3">
          <h2 id="official" className="font-display text-[28px] leading-[1.1]">
            Official version
          </h2>
          {official ? (
            <div className="sign-line space-y-2 rounded-md border border-hairline bg-surface px-5 py-4">
              <p className="text-sm">
                Version <span className="font-mono tabular">{official.version}</span>, approved by <span className="signature">{official.reviewedBy}</span> at{" "}
                <span className="font-mono text-[0.92em] tabular">{official.reviewedAt ? when(official.reviewedAt, asOf) : ""}</span>
              </p>
              {official.source === "ai" ? <AiDraftLabel approved /> : null}
              <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{official.body}</p>
            </div>
          ) : (
            <p className="rounded-md border border-hairline bg-surface px-5 py-4 text-sm text-muted-foreground">
              None yet. Nothing is shared with the patient until a doctor approves a version.
            </p>
          )}
        </section>
        <section aria-labelledby="history" className="space-y-3">
          <h2 id="history" className="font-display text-[28px] leading-[1.1]">
            All versions
          </h2>
          {versions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No versions yet.</p>
          ) : (
            <ol className="divide-y divide-hairline overflow-hidden rounded-md border border-hairline bg-surface">
              {versions.map((v) => (
                <li key={v.id} className="space-y-1 px-5 py-3 text-sm">
                  <p className="flex flex-wrap items-baseline justify-between gap-2">
                    <span>
                      Version <span className="font-mono tabular">{v.version}</span>: {STATUS_WORDS[v.status]}
                    </span>
                    <span className="font-mono text-[12px] tabular text-muted-foreground">{when(v.createdAt, asOf)}</span>
                  </p>
                  <p className="text-muted-foreground">
                    {v.source === "ai" ? "Drafted automatically" : `Written by ${v.author}`}
                    {v.reviewedBy && v.status !== "superseded" ? `; ${v.status === "approved" ? "approved" : "rejected"} by ${v.reviewedBy}` : ""}
                  </p>
                  {v.status === "rejected" && v.reviewNote ? (
                    <p>
                      <span className="text-muted-foreground">Reason: </span>
                      {v.reviewNote}
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}

function DraftReview({ caseId, draft, asOf, canApprove, canReject }: { caseId: string; draft: VersionRow; asOf: string; canApprove: boolean; canReject: boolean }) {
  const act = useCaseAction();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <section aria-labelledby="review" className="space-y-3">
      <h2 id="review" className="font-display text-[28px] leading-[1.1]">
        Draft waiting for review
      </h2>
      <div className="space-y-3 rounded-md border border-hairline bg-surface px-5 py-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {draft.source === "ai" ? <AiDraftLabel /> : null}
          <span>
            Version <span className="font-mono tabular">{draft.version}</span>, {draft.source === "ai" ? "drafted automatically" : `written by ${draft.author}`} at{" "}
            <span className="font-mono text-[0.92em] tabular">{when(draft.createdAt, asOf)}</span>
          </span>
        </div>
        <p className="whitespace-pre-wrap rounded-md bg-surface-2 px-4 py-3 text-[15px] leading-relaxed">{draft.body}</p>
        <MissingList items={draft.missingFields} />
        {draft.source === "ai" ? <p className="text-[13px] text-muted-foreground">Written by AI from the admission record and the doctor&rsquo;s notes. Check every fact before approving.</p> : null}
        {rejecting ? (
          <Field label="Why is this draft rejected?" hint="The author sees this reason. The draft is kept in the history.">
            {(id) => <textarea id={id} className={FIELD} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />}
          </Field>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          {canApprove && !rejecting ? (
            <Button disabled={act.pending} onClick={() => act.run(() => approveDocumentAction({ caseId, versionId: draft.id }), `Version ${draft.version} approved. It is now the official version.`)}>
              {act.pending ? "Approving…" : `Approve version ${draft.version} as official`}
            </Button>
          ) : null}
          {canReject ? (
            rejecting ? (
              <>
                <Button
                  variant="outline"
                  disabled={act.pending}
                  onClick={async () => {
                    if (await act.run(() => rejectDocumentAction({ caseId, versionId: draft.id, reason }), `Version ${draft.version} rejected.`)) setRejecting(false);
                  }}
                >
                  {act.pending ? "Rejecting…" : `Reject version ${draft.version}`}
                </Button>
                <Button variant="ghost" disabled={act.pending} onClick={() => setRejecting(false)}>
                  Cancel
                </Button>
              </>
            ) : (
              <Button variant="outline" disabled={act.pending} onClick={() => setRejecting(true)}>
                Reject with a reason…
              </Button>
            )
          ) : null}
        </div>
        <ActionNotice outcome={act.outcome} />
      </div>
    </section>
  );
}

function Editor({ caseId, kind, title, nextVersion, start, fromAi, primary }: { caseId: string; kind: DocumentKind; title: string; nextVersion: number; start: string; fromAi: boolean; primary: boolean }) {
  const act = useCaseAction();
  const [body, setBody] = useState(start);
  const unchanged = body.trim() === start.trim() && start !== "";
  return (
    <section aria-labelledby="write" className="space-y-3">
      <h2 id="write" className="font-display text-[28px] leading-[1.1]">
        {nextVersion === 1 ? `Write the ${title.toLowerCase()}` : `Revise as version ${nextVersion}`}
      </h2>
      <form
        className="space-y-3 rounded-md border border-hairline bg-surface px-5 py-4"
        onSubmit={(e) => {
          e.preventDefault();
          act.run(() => saveDocumentDraftAction({ caseId, kind, body }), `Saved as version ${nextVersion}, a draft waiting for a doctor's approval.`);
        }}
      >
        <Field label={title} hint={nextVersion === 1 ? "Write by hand. It is saved as a draft." : fromAi ? "Starts from the AI draft. Your revision is saved as your own version; the AI version stays in the history." : "Starts from the latest version. Saving keeps every earlier version."}>
          {(id) => <textarea id={id} className={`${FIELD} min-h-48 leading-relaxed`} value={body} onChange={(e) => setBody(e.target.value)} />}
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant={primary ? "default" : "outline"} disabled={act.pending || unchanged}>
            {act.pending ? "Saving…" : `Save as draft version ${nextVersion}`}
          </Button>
          {unchanged ? <span className="text-sm text-muted-foreground">Edit the text to save a new version.</span> : null}
        </div>
        <ActionNotice outcome={act.outcome} />
      </form>
    </section>
  );
}
