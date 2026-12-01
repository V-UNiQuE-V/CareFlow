import { DEPARTMENT_LABEL } from "../../lib/workflow";
import { CaseTable, DelayList, OVERVIEW_ORDER, OverviewTabs, overviewLabel, WorkQueue } from "../../components/case/dashboard";
import { when } from "../../components/case/format";
import { getDashboardMock } from "../../components/case/mock/api";
import type { OverviewView } from "../../components/case/mock/contract";
import { getDemoViewerId } from "../../components/case/mock/viewer";

const TITLE = { clinical: "Clinical work", nursing: "Nursing work", billing: "Billing work", administration: "Discharge desk" } as const;

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view: raw } = await searchParams;
  const view: OverviewView = OVERVIEW_ORDER.includes(raw as OverviewView) ? (raw as OverviewView) : "active";
  const r = await getDashboardMock(await getDemoViewerId());
  if (!r.ok) {
    return (
      <div role="alert" className="rounded-[14px] border border-hairline bg-surface p-6">
        <h1 className="text-xl">The dashboard could not load</h1>
        <p className="mt-2 text-ink-muted">{r.message}</p>
      </div>
    );
  }
  const d = r.data;
  const dept = d.viewer.department!;
  const open = d.myWork.length;
  const late = d.myWork.filter((w) => w.activity.overdue).length;

  return (
    <div className="space-y-12">
      <section aria-labelledby="my-work" className="space-y-4">
        <div>
          <h1 id="my-work" className="text-[28px] leading-[34px]">
            {TITLE[dept]}
          </h1>
          <p className="mt-1 text-ink-muted">
            {open === 0
              ? `Nothing open for ${DEPARTMENT_LABEL[dept]}.`
              : `${open} open ${open === 1 ? "task" : "tasks"} for ${DEPARTMENT_LABEL[dept]}${late ? `, ${late} overdue` : ""}. As of ${when(d.asOf, d.asOf)}.`}
          </p>
        </div>
        <WorkQueue data={d} />
      </section>

      <section aria-labelledby="discharges" className="grid gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-3 lg:col-span-9">
          <h2 id="discharges" className="text-xl">
            Today&rsquo;s discharges
          </h2>
          <OverviewTabs data={d} current={view} />
          <p className="sr-only" aria-live="polite">
            Showing {d.counts[view]} {overviewLabel(view, d).toLowerCase()} discharges.
          </p>
          <CaseTable rows={d.cases[view]} asOf={d.asOf} />
        </div>
        <aside className="lg:col-span-3 lg:pt-10">
          <DelayList data={d} />
        </aside>
      </section>
    </div>
  );
}
