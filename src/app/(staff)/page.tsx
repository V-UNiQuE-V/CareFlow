import { DEPARTMENT_LABEL } from "../../lib/workflow";
import { CaseTable, DelayList, OVERVIEW_ORDER, OverviewTabs, overviewLabel, WorkQueue } from "../../components/case/dashboard";
import { when } from "../../components/case/format";
import { getDashboardMock } from "../../components/case/mock/api";
import type { OverviewView } from "../../components/case/mock/contract";
import { getDemoViewerId } from "../../components/case/mock/viewer";

export const metadata = { title: "Dashboard, CareFlow" };

const TITLE = { clinical: "Clinical work", nursing: "Nursing work", billing: "Billing work", administration: "Discharge desk" } as const;

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view: raw } = await searchParams;
  const view: OverviewView = OVERVIEW_ORDER.includes(raw as OverviewView) ? (raw as OverviewView) : "active";
  const r = await getDashboardMock(await getDemoViewerId());
  if (!r.ok) {
    return (
      <div role="alert" className="mx-auto w-full max-w-[1100px] px-4 py-8 md:px-8">
        <h1 className="font-display text-[44px] leading-[1]">The dashboard could not load</h1>
        <p className="mt-2 text-[14px] text-muted-foreground">{r.message}</p>
      </div>
    );
  }
  const d = r.data;
  const dept = d.viewer.department!;
  const open = d.myWork.length;
  const late = d.myWork.filter((w) => w.activity.overdue).length;

  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-12 px-4 py-8 md:px-8">
      <section aria-labelledby="my-work" className="space-y-5">
        <div>
          <h1 id="my-work" className="font-display text-[44px] leading-[1] md:text-[52px]">
            {TITLE[dept]}
          </h1>
          <p className="mt-2 text-[14px] text-muted-foreground">
            {open === 0
              ? `Nothing open for ${DEPARTMENT_LABEL[dept]}.`
              : `${open} open ${open === 1 ? "task" : "tasks"} for ${DEPARTMENT_LABEL[dept]}${late ? `, ${late} overdue` : ""}. As of ${when(d.asOf, d.asOf)}.`}
          </p>
        </div>
        <WorkQueue data={d} />
      </section>

      <section aria-labelledby="discharges" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <h2 id="discharges" className="font-display text-[30px] leading-[1.1]">
            Today&rsquo;s discharges
          </h2>
          <DelayList data={d} />
        </div>
        <OverviewTabs data={d} current={view} />
        <p className="sr-only" aria-live="polite">
          Showing {d.counts[view]} {overviewLabel(view, d).toLowerCase()} discharges.
        </p>
        <CaseTable rows={d.cases[view]} asOf={d.asOf} />
      </section>
    </div>
  );
}
