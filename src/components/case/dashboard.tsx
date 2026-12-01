import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { DEPARTMENT_LABEL } from "../../lib/workflow";
import { cn } from "@/lib/utils";
import { ActivityStatusBadge, AiDraftLabel, CaseStatusBadge, OverdueBadge } from "../ui/badges";
import { Icon } from "../ui/icons";
import { span, when } from "./format";
import type { CaseRow, Dashboard, OverviewView, PatientRef, WorkItem } from "./mock/contract";

/** Bed and ward, read the way a ward board is read: bed first. */
export function BedTag({ patient, className }: { patient: PatientRef; className?: string }) {
  return (
    <span className={cn("inline-flex min-w-14 flex-col self-start rounded-md border border-hairline bg-surface-2 px-2 py-1 leading-tight", className)}>
      <span className="font-mono text-[13px] font-medium tabular">{patient.bed}</span>
      <span className="text-[11px] text-muted-foreground">{patient.ward}</span>
    </span>
  );
}

function Due({ item, asOf }: { item: WorkItem; asOf: string }) {
  const { overdue, dueAt } = item.activity;
  if (overdue && dueAt) return <OverdueBadge detail={`by ${span(dueAt, asOf)}`} />;
  if (dueAt) return <span className="font-mono text-[12px] text-muted-foreground tabular">Due {when(dueAt, asOf)}</span>;
  return <span className="text-[13px] text-muted-foreground">No due time</span>;
}

export function WorkQueue({ data }: { data: Dashboard }) {
  const { myWork, asOf, viewer } = data;
  const dept = DEPARTMENT_LABEL[viewer.department!];
  if (myWork.length === 0) {
    return (
      <p className="rounded-md border border-hairline bg-surface p-5 text-[14px] text-muted-foreground">
        Nothing is waiting on {dept} right now. New tasks appear here as soon as a doctor requests a discharge.
      </p>
    );
  }
  return (
    <ol className="divide-y divide-hairline overflow-hidden rounded-md border border-hairline bg-surface">
      {myWork.map((w) => (
        <li key={w.activity.id}>
          <Link
            href={`/case/${w.caseId}`}
            className="group grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 px-4 py-3.5 transition-colors hover:bg-muted/40 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:items-center"
          >
            <BedTag patient={w.patient} />
            <span className="min-w-0">
              <span className="block text-[14px] font-medium">{w.activity.title}</span>
              <span className="block text-[13px] text-muted-foreground">
                {w.patient.name}. {w.activity.assignee ? `Assigned to ${w.activity.assignee}` : `In the ${dept} queue, nobody assigned`}
              </span>
              {w.activity.statusReason ? <span className="mt-1 block text-[13px]">{w.activity.statusReason}</span> : null}
            </span>
            <span className="col-span-2 flex flex-wrap items-center gap-2 sm:col-span-1 sm:justify-end">
              {w.aiDraft ? <AiDraftLabel /> : null}
              <ActivityStatusBadge status={w.activity.status} />
              <Due item={w} asOf={asOf} />
            </span>
            <ArrowUpRight className="hidden size-4 text-muted-foreground group-hover:text-foreground sm:block" aria-hidden="true" />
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
    <nav aria-label="Filter discharges" className="flex gap-1 overflow-x-auto border-b border-hairline [scrollbar-width:none]">
      {OVERVIEW_ORDER.map((v) => {
        const on = v === current;
        return (
          <Link
            key={v}
            href={v === "active" ? "/" : `/?view=${v}`}
            scroll={false}
            aria-current={on ? "page" : undefined}
            className={cn(
              "-mb-px flex shrink-0 items-baseline gap-2 border-b-2 px-3 py-2.5 text-[14px] transition-colors",
              on ? "border-foreground font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            <span>{overviewLabel(v, data)}</span>
            <span className="font-mono text-[12px] tabular">{data.counts[v]}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function CaseTable({ rows, asOf }: { rows: CaseRow[]; asOf: string }) {
  if (rows.length === 0) return <p className="px-1 py-6 text-[14px] text-muted-foreground">No discharges in this view.</p>;
  return (
    <div className="overflow-hidden rounded-md border border-hairline bg-surface">
      <table className="w-full border-collapse text-left text-[14px]">
        <caption className="sr-only">Discharge cases</caption>
        <thead className="hidden border-b border-hairline text-[13px] text-muted-foreground md:table-header-group">
          <tr>
            <th scope="col" className="px-4 py-3 font-medium">Bed</th>
            <th scope="col" className="px-4 py-3 font-medium">Patient</th>
            <th scope="col" className="px-4 py-3 font-medium">Status</th>
            <th scope="col" className="px-4 py-3 font-medium">Waiting on</th>
            <th scope="col" className="px-4 py-3 font-medium">Expected out</th>
            <th scope="col" className="px-4 py-3"><span className="sr-only">Open</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-hairline">
          {rows.map((r) => (
            <tr key={r.case.id} className="group relative grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 px-4 py-3.5 hover:bg-muted/40 md:table-row md:p-0">
              <td className="md:px-4 md:py-3">
                <BedTag patient={r.patient} />
              </td>
              <td className="md:px-4 md:py-3">
                <Link href={`/case/${r.case.id}`} className="whitespace-nowrap font-medium after:absolute after:inset-0 hover:underline">
                  {r.patient.name}
                </Link>
                <span className="block whitespace-nowrap font-mono text-[12px] text-muted-foreground tabular">{r.case.id}</span>
              </td>
              <td className="col-span-2 md:col-span-1 md:px-4 md:py-3">
                <span className="flex flex-wrap gap-1.5">
                  <CaseStatusBadge status={r.case.status} />
                  {r.overdueCount > 0 ? <OverdueBadge detail={`(${r.overdueCount})`} /> : null}
                </span>
              </td>
              <td className="col-span-2 text-[13px] md:col-span-1 md:px-4 md:py-3">
                <span className="text-muted-foreground md:hidden">Waiting on </span>
                {r.case.status === "discharged"
                  ? "Nobody"
                  : r.case.status === "requested"
                    ? "Not started by any department"
                    : r.waitingOn.map((d) => DEPARTMENT_LABEL[d]).join(", ") || "Nobody"}
              </td>
              <td className="col-span-2 md:col-span-1 md:px-4 md:py-3">
                <span className="text-[13px] text-muted-foreground md:hidden">Expected out </span>
                <span className="font-mono text-[13px] tabular">{r.expectedDischargeAt ? when(r.expectedDischargeAt, asOf) : "Not set"}</span>
              </td>
              <td className="hidden px-4 py-3 text-right md:table-cell">
                <ArrowUpRight className="ml-auto size-4 text-muted-foreground group-hover:text-foreground" aria-hidden="true" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** AC-13.2: where delays sit, by owning department. Compact strip beside the section heading. */
export function DelayList({ data }: { data: Dashboard }) {
  const total = data.overdueByDepartment.reduce((s, d) => s + d.count, 0);
  return (
    <section aria-labelledby="delays" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
      <h3 id="delays" className="font-medium">
        Where tasks are late
      </h3>
      {total === 0 ? (
        <span className="text-muted-foreground">No task is past its due time</span>
      ) : (
        <ul className="flex flex-wrap gap-x-3 gap-y-1">
          {data.overdueByDepartment.map((d) => (
            <li key={d.department} className="flex items-center gap-1.5">
              <Icon name="clock-alert" size={14} className="text-risk" />
              <span>
                {DEPARTMENT_LABEL[d.department]}{" "}
                <span className="font-mono text-[12px] tabular">
                  {d.count} overdue {d.count === 1 ? "task" : "tasks"}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <span className="text-[12px] text-muted-foreground">(due times are placeholders, Q-18)</span>
    </section>
  );
}
