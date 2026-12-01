import Link from "next/link";
import { DEPARTMENT_LABEL } from "../../lib/workflow";
import { ActivityStatusBadge, AiDraftLabel, CaseStatusBadge, OverdueBadge } from "../ui/badges";
import { Icon } from "../ui/icons";
import { when, span } from "./format";
import type { CaseRow, Dashboard, OverviewView, PatientRef, WorkItem } from "./mock/contract";

/** Bed and ward, read the way a ward board is read: bed first. */
export function BedTag({ patient }: { patient: PatientRef }) {
  return (
    <span className="tabular inline-flex min-w-16 flex-col self-start rounded-md border border-hairline bg-surface-2 px-2 py-1 leading-tight">
      <span className="text-base font-semibold">{patient.bed}</span>
      <span className="text-xs text-ink-muted">{patient.ward}</span>
    </span>
  );
}

function Due({ item, asOf }: { item: WorkItem; asOf: string }) {
  const { overdue, dueAt } = item.activity;
  if (overdue && dueAt) return <OverdueBadge detail={`by ${span(dueAt, asOf)}`} />;
  if (dueAt) return <span className="tabular text-sm text-ink-muted">Due {when(dueAt, asOf)}</span>;
  return <span className="text-sm text-ink-muted">No due time</span>;
}

export function WorkQueue({ data }: { data: Dashboard }) {
  const { myWork, asOf, viewer } = data;
  const dept = DEPARTMENT_LABEL[viewer.department!];
  if (myWork.length === 0) {
    return (
      <p className="rounded-[14px] border border-hairline bg-surface p-6 text-ink-muted">
        Nothing is waiting on {dept} right now. New tasks appear here as soon as a doctor requests a discharge.
      </p>
    );
  }
  return (
    <ol className="divide-y divide-hairline overflow-hidden rounded-[14px] border border-hairline bg-surface">
      {myWork.map((w) => (
        <li key={w.activity.id}>
          <Link
            href={`/case/${w.caseId}`}
            className="row-link grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 px-4 py-4 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center sm:px-5"
          >
            <BedTag patient={w.patient} />
            <span className="min-w-0">
              <span className="block font-semibold">{w.activity.title}</span>
              <span className="block text-sm text-ink-muted">
                {w.patient.name}. {w.activity.assignee ? `Assigned to ${w.activity.assignee}` : `In the ${dept} queue, nobody assigned`}
              </span>
              {w.activity.statusReason ? <span className="mt-1 block text-sm">{w.activity.statusReason}</span> : null}
            </span>
            <span className="col-span-2 flex flex-wrap items-center gap-2 sm:col-span-1 sm:justify-end">
              {w.aiDraft ? <AiDraftLabel /> : null}
              <ActivityStatusBadge status={w.activity.status} />
              <Due item={w} asOf={asOf} />
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

export function overviewLabel(view: OverviewView, data: Dashboard): string {
  const dept = DEPARTMENT_LABEL[data.viewer.department!];
  return {
    active: "Active",
    waiting: `Waiting on ${dept}`,
    overdue: "With overdue tasks",
    ready: "Ready for checkout",
    completed: "Discharged",
  }[view];
}

export const OVERVIEW_ORDER: OverviewView[] = ["active", "waiting", "overdue", "ready", "completed"];

/** Counts that are also the filters (AC-13.1): the number sits on what it counts. */
export function OverviewTabs({ data, current }: { data: Dashboard; current: OverviewView }) {
  return (
    <nav aria-label="Filter discharges" className="-mx-1 flex gap-1 overflow-x-auto pb-1 [scrollbar-width:none]">
      {OVERVIEW_ORDER.map((v) => {
        const on = v === current;
        return (
          <Link
            key={v}
            href={v === "active" ? "/" : `/?view=${v}`}
            scroll={false}
            aria-current={on ? "page" : undefined}
            className={`flex shrink-0 items-baseline gap-2 rounded-[10px] border px-3 py-2 text-sm ${
              on ? "border-ink bg-surface font-semibold" : "border-transparent text-ink-muted hover:bg-surface"
            }`}
          >
            <span>{overviewLabel(v, data)}</span>
            <span className="tabular font-semibold text-ink">{data.counts[v]}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function CaseTable({ rows, asOf }: { rows: CaseRow[]; asOf: string }) {
  if (rows.length === 0) return <p className="px-1 py-6 text-ink-muted">No discharges in this view.</p>;
  return (
    <div className="overflow-hidden rounded-[14px] border border-hairline bg-surface">
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">Discharge cases</caption>
        <thead className="hidden bg-surface-2 text-sm text-ink-muted md:table-header-group">
          <tr>
            <th scope="col" className="px-5 py-2 font-normal">Bed</th>
            <th scope="col" className="px-3 py-2 font-normal">Patient and case</th>
            <th scope="col" className="px-3 py-2 font-normal">Status</th>
            <th scope="col" className="px-3 py-2 font-normal">Waiting on</th>
            <th scope="col" className="px-5 py-2 text-right font-normal">Expected out</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-hairline">
          {rows.map((r) => (
            <tr key={r.case.id} className="row-link relative grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 px-4 py-4 md:table-row md:p-0">
              <td className="md:px-5 md:py-3">
                <BedTag patient={r.patient} />
              </td>
              <td className="md:px-3 md:py-3">
                <Link href={`/case/${r.case.id}`} className="font-semibold after:absolute after:inset-0">
                  {r.patient.name}
                </Link>
                <span className="tabular block text-sm text-ink-muted">{r.case.id}</span>
              </td>
              <td className="col-span-2 md:col-span-1 md:px-3 md:py-3">
                <span className="flex flex-wrap gap-2">
                  <CaseStatusBadge status={r.case.status} />
                  {r.overdueCount > 0 ? <OverdueBadge detail={`(${r.overdueCount})`} /> : null}
                </span>
              </td>
              <td className="col-span-2 text-sm md:col-span-1 md:px-3 md:py-3">
                {r.case.status === "discharged" ? (
                  <span className="text-ink-muted">Nobody</span>
                ) : r.case.status === "requested" ? (
                  <span className="text-ink-muted">Not started by any department</span>
                ) : (
                  <>
                    <span className="text-ink-muted md:hidden">Waiting on </span>
                    {r.waitingOn.map((d) => DEPARTMENT_LABEL[d]).join(", ") || "Nobody"}
                  </>
                )}
              </td>
              <td className="tabular col-span-2 text-sm md:col-span-1 md:px-5 md:py-3 md:text-right">
                <span className="text-ink-muted md:hidden">Expected out </span>
                {r.expectedDischargeAt ? when(r.expectedDischargeAt, asOf) : "Not set"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** AC-13.2: where delays sit, by owning department. */
export function DelayList({ data }: { data: Dashboard }) {
  const total = data.overdueByDepartment.reduce((s, d) => s + d.count, 0);
  return (
    <section aria-labelledby="delays" className="rounded-[14px] border border-hairline bg-surface p-5">
      <h2 id="delays" className="text-base">Where tasks are late</h2>
      {total === 0 ? (
        <p className="mt-2 text-sm text-ink-muted">No task is past its due time.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {data.overdueByDepartment.map((d) => (
            <li key={d.department} className="flex items-center justify-between gap-4 text-sm">
              <span className="flex items-center gap-2">
                <Icon name="clock-alert" size={16} className="text-blocked" />
                {DEPARTMENT_LABEL[d.department]}
              </span>
              <span className="tabular">
                {d.count} overdue {d.count === 1 ? "task" : "tasks"}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-xs text-ink-muted">Due times are placeholders until the hospital sets its targets (Q-18).</p>
    </section>
  );
}
