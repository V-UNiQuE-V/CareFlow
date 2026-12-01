import type { ReactNode } from "react";
import { DEPARTMENT_LABEL, formatInr } from "../../lib/workflow";
import { ActivityStatusBadge, AiDraftLabel, OverdueBadge } from "../ui/badges";
import { span, when } from "./format";
import { DEPARTMENTS_IN_ORDER, type ActivityView, type CaseView, type DocumentVersionView } from "../../server/view-types";

/** AC-08.1: every activity, its owner, its status, in one view, grouped by the department that owns it. */
/** `controls` renders per-task actions under each row (3.3); omitted, the lanes are read-only. */
export function ActivityLanes({ view, asOf, controls }: { view: CaseView; asOf: string; controls?: (a: ActivityView) => ReactNode }) {
  return (
    <section aria-labelledby="activities" className="space-y-4">
      <h2 id="activities" className="font-display text-[28px] leading-[1.1]">
        Tasks by department
      </h2>
      <div className="divide-y divide-hairline overflow-hidden rounded-md border border-hairline bg-surface">
        {DEPARTMENTS_IN_ORDER.map((dept) => {
          const acts = view.activities.filter((a) => a.ownerDepartment === dept);
          if (acts.length === 0) return null;
          const open = acts.filter((a) => a.status !== "completed" && a.status !== "not_applicable").length;
          return (
            <div key={dept} className="px-5 py-4">
              <h3 className="flex items-baseline justify-between text-base">
                <span>{DEPARTMENT_LABEL[dept]}</span>
                <span className="font-mono text-[12px] tabular font-normal text-muted-foreground">
                  {open === 0 ? "All done" : `${acts.length - open} of ${acts.length} done`}
                </span>
              </h3>
              <ul className="mt-2">
                {acts.map((a) => (
                  <ActivityRow key={a.id} a={a} asOf={asOf} controls={controls?.(a)} />
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function ActivityRow({ a, asOf, controls }: { a: ActivityView; asOf: string; controls?: ReactNode }) {
  return (
    <li className="grid gap-x-4 gap-y-1 py-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
      <div className="min-w-0">
        <p>{a.title}</p>
        <p className="text-sm text-muted-foreground">
          {a.completed ? (
            <>
              Completed by {a.completed.by} at <span className="font-mono text-[0.92em] tabular">{when(a.completed.at, asOf)}</span>
            </>
          ) : a.assignee ? (
            <>
              {a.assignee}
              {a.dueAt && !a.overdue ? <span className="font-mono text-[0.92em] tabular">, due {when(a.dueAt, asOf)}</span> : null}
            </>
          ) : (
            `${DEPARTMENT_LABEL[a.ownerDepartment]} queue, nobody assigned`
          )}
        </p>
        {a.statusReason ? (
          <p className="mt-1 text-sm">
            <span className="text-muted-foreground">Reason: </span>
            {a.statusReason}
          </p>
        ) : null}
        {controls}
      </div>
      <div className="flex flex-wrap gap-2 sm:justify-end">
        <ActivityStatusBadge status={a.status} />
        {a.overdue && a.dueAt ? <OverdueBadge detail={`by ${span(a.dueAt, asOf)}`} /> : null}
      </div>
    </li>
  );
}

const VERSION_STATUS: Record<DocumentVersionView["status"], string> = {
  draft: "Draft, waiting for a doctor",
  approved: "Approved",
  rejected: "Rejected",
  superseded: "Replaced by a later version",
};

/** FR-05 read view. An AI draft is labelled as such and never treated as official (AC-05.4, PRD §9). */
export function DocumentsPanel({ view, asOf }: { view: CaseView; asOf: string }) {
  return (
    <section aria-labelledby="documents" className="space-y-4">
      <h2 id="documents" className="font-display text-[28px] leading-[1.1]">
        Documents
      </h2>
      {view.documents.length === 0 ? (
        <p className="rounded-md border border-hairline bg-surface px-5 py-4 text-sm text-muted-foreground">
          No discharge summary or patient instructions drafted yet. The clinical team starts them.
        </p>
      ) : null}
      <ul className={view.documents.length ? "divide-y divide-hairline overflow-hidden rounded-md border border-hairline bg-surface" : "hidden"}>
        {view.documents.map((d) => {
          const v = d.versions[0];
          return (
            <li key={d.kind} className="space-y-2 px-5 py-4">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h3 className="text-base">{d.title}</h3>
                {v ? <span className="font-mono text-[12px] tabular text-muted-foreground">Version {v.versionNo}</span> : null}
              </div>
              {!v ? (
                <p className="text-sm text-muted-foreground">Not written yet. A doctor writes it by hand or starts from a draft.</p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    {v.source === "ai" ? <AiDraftLabel approved={v.status === "approved"} /> : null}
                    <span className="text-sm">{VERSION_STATUS[v.status]}</span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {v.source === "ai" ? "Drafted automatically" : `Written by ${v.author}`} at{" "}
                    <span className="font-mono text-[0.92em] tabular">{when(v.createdAt, asOf)}</span>
                    {v.decided ? (
                      <>
                        {v.status === "approved" ? "; approved by " : "; decided by "}
                        <span className="signature">{v.decided.by}</span> at <span className="font-mono text-[0.92em] tabular">{when(v.decided.at, asOf)}</span>
                      </>
                    ) : null}
                  </p>
                  {v.missingFields.length > 0 ? (
                    <div className="rounded-md bg-warn-soft px-3 py-2 text-sm">
                      <p className="font-semibold text-warn">The draft could not fill in:</p>
                      <ul className="mt-1 list-disc pl-5">
                        {v.missingFields.map((f) => (
                          <li key={f}>{f}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** FR-07 summary. Unverified money is shown and never counted (AC-07.3, Sc-H). */
export function MoneyPanel({ view }: { view: CaseView }) {
  const m = view.money;
  const rows: [string, string][] = [
    ["Charges", formatInr(m.chargesMinor)],
    ["Adjustments", formatInr(m.adjustmentsMinor)],
    ["Paid and verified", formatInr(m.verifiedPaidMinor)],
  ];
  return (
    <section aria-labelledby="money" className="space-y-4">
      <h2 id="money" className="font-display text-[28px] leading-[1.1]">
        Bill
      </h2>
      <div className="rounded-md border border-hairline bg-surface px-5 py-4">
        <dl className="divide-y divide-hairline">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 py-2 text-sm">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="font-mono text-[13px] tabular">{v}</dd>
            </div>
          ))}
          <div className="flex justify-between gap-4 py-2">
            <dt className="font-semibold">{m.outstandingMinor < 0 ? "Credit due to the patient" : "Still to pay"}</dt>
            <dd className="font-mono font-semibold tabular">{formatInr(Math.abs(m.outstandingMinor))}</dd>
          </div>
        </dl>
        {m.unverifiedMinor > 0 ? (
          <p className="mt-2 rounded-md bg-warn-soft px-3 py-2 text-sm">
            {formatInr(m.unverifiedMinor)} recorded but not verified yet. It does not count until billing verifies it.
          </p>
        ) : null}
      </div>
    </section>
  );
}
