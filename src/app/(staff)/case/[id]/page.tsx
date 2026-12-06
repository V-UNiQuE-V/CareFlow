import Link from "next/link";
import { notFound } from "next/navigation";
import { ActivityLanes, DocumentsPanel, MoneyPanel } from "../../../../components/case/case-detail";
import { CaseNav } from "../../../../components/case/case-subpage";
import { BedTag } from "../../../../components/case/dashboard";
import { when } from "../../../../components/case/format";
import { buildSignOff } from "../../../../components/case/sign-off";
import { SignOffSheet } from "../../../../components/case/sign-off-sheet";
import { CaseStatusBadge } from "../../../../components/ui/badges";
import { Icon } from "../../../../components/ui/icons";
import { ActivityControls } from "../../../../components/case/activity-controls";
import { activityOptions } from "../../../../components/case/activity-options";
import { AiSummary } from "../../../../components/assist/ai-summary";
import { getCurrentUser } from "../../../../lib/auth/session";
import { aiAvailability } from "../../../../lib/llm";
import { getCaseViewAction, listStaffAction } from "../../../../server/actions";

// AI drafts can take a while on a free model; allow the server action to finish.
export const maxDuration = 60;

export const metadata = { title: "Discharge case, CareFlow" };

export default async function CasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [r, user, staff] = await Promise.all([getCaseViewAction(decodeURIComponent(id)), getCurrentUser(), listStaffAction()]);

  if (!r.ok && r.code === "not_found") notFound(); // real 404, with the page in ./not-found.tsx
  if (!r.ok) {
    return (
      <div role="alert" className="mx-auto w-full max-w-[1100px] space-y-3 px-4 py-8 md:px-8">
        <BackLink />
        <h1 className="font-display text-[40px] leading-[1] md:text-[48px]">This case could not be opened</h1>
        <p className="text-muted-foreground">{r.message} Check the case ID, or pick the patient from today&rsquo;s discharges.</p>
      </div>
    );
  }

  const v = r.data;
  const asOf = new Date().toISOString();
  const sheet = buildSignOff(v);
  // Third field: true when the value is a code or time (mono), false for names.
  const facts: [string, string, boolean][] = [
    ["Case", v.case.id, true],
    ["MRN", v.patient.mrn, true],
    ["Admission", v.patient.admissionNo, true],
    ["Attending", v.patient.attendingDoctor, false],
    ["Requested", `${v.requested.by}, ${when(v.requested.at, asOf)}`, false],
    ["Expected out", v.expectedDischargeAt ? when(v.expectedDischargeAt, asOf) : "Not set", true],
  ];

  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-8 px-4 py-8 md:px-8">
      <div className="space-y-4">
        <BackLink />
        <div className="flex flex-wrap items-center gap-4">
          <BedTag patient={v.patient} />
          <h1 className="font-display text-[40px] leading-[1] md:text-[48px]">{v.patient.name}</h1>
          <CaseStatusBadge status={v.case.status} />
        </div>
        {v.case.statusReason ? <p className="text-sm">{v.case.statusReason}</p> : null}
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-md border border-hairline bg-surface p-4 text-[13px] sm:grid-cols-3 lg:grid-cols-6">
          {facts.map(([k, val, code]) => (
            <div key={k}>
              <dt className="text-muted-foreground">{k}</dt>
              <dd className={code ? "mt-0.5 font-mono text-[13px] tabular" : "mt-0.5 text-[14px]"}>{val}</dd>
            </div>
          ))}
        </dl>
        <CaseNav caseId={v.case.id} current="overview" />
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* The sheet answers the primary question, so it comes first on narrow screens. */}
        <div className="min-w-0 lg:order-2 lg:col-span-5">
          <div className="lg:sticky lg:top-20">
            <SignOffSheet sheet={sheet} asOf={asOf} discharged={v.discharged} />
          </div>
        </div>
        <div className="min-w-0 space-y-10 lg:order-1 lg:col-span-7">
          <AiSummary caseId={v.case.id} topic="coordination" title="Case summary" ai={aiAvailability()} />
          <ActivityLanes
            view={v}
            asOf={asOf}
            controls={(a) => (
              <ActivityControls
                caseId={v.case.id}
                activityId={a.id}
                title={a.title}
                options={activityOptions(a, user, {
                  caseId: v.case.id,
                  locked: v.case.status === "discharged" || v.case.status === "cancelled",
                  staff: staff.ok ? staff.data : [],
                  assigneeId: a.assigneeId ?? null,
                })}
              />
            )}
          />
          <DocumentsPanel view={v} asOf={asOf} />
          <MoneyPanel view={v} />
        </div>
      </div>
    </div>
  );
}

function BackLink() {
  return (
    <Link href="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-ink">
      <Icon name="chevron-left" size={16} />
      All discharges
    </Link>
  );
}
