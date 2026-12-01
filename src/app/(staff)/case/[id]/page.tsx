import Link from "next/link";
import { ActivityLanes, DocumentsPanel, MoneyPanel } from "../../../../components/case/case-detail";
import { BedTag } from "../../../../components/case/dashboard";
import { when } from "../../../../components/case/format";
import { getCaseViewMock } from "../../../../components/case/mock/api";
import { MOCK_NOW } from "../../../../components/case/mock/data";
import { buildSignOff } from "../../../../components/case/sign-off";
import { SignOffSheet } from "../../../../components/case/sign-off-sheet";
import { CaseStatusBadge } from "../../../../components/ui/badges";
import { Icon } from "../../../../components/ui/icons";

export default async function CasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await getCaseViewMock(decodeURIComponent(id));

  if (!r.ok) {
    return (
      <div role="alert" className="max-w-[60ch] space-y-3">
        <BackLink />
        <h1 className="text-[28px] leading-[34px]">This case could not be opened</h1>
        <p className="text-ink-muted">{r.message} Check the case ID, or pick the patient from today&rsquo;s discharges.</p>
      </div>
    );
  }

  const v = r.data;
  const asOf = MOCK_NOW;
  const sheet = buildSignOff(v);
  const facts: [string, string][] = [
    ["Case", v.case.id],
    ["MRN", v.patient.mrn],
    ["Admission", v.patient.admissionNo],
    ["Attending", v.patient.attendingDoctor],
    ["Requested", `${v.requested.by}, ${when(v.requested.at, asOf)}`],
    ["Expected out", v.expectedDischargeAt ? when(v.expectedDischargeAt, asOf) : "Not set"],
  ];

  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <BackLink />
        <div className="flex flex-wrap items-center gap-4">
          <BedTag patient={v.patient} />
          <h1 className="text-[28px] leading-[34px]">{v.patient.name}</h1>
          <CaseStatusBadge status={v.case.status} />
        </div>
        {v.case.statusReason ? <p className="text-sm">{v.case.statusReason}</p> : null}
        <dl className="tabular grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3 lg:grid-cols-6">
          {facts.map(([k, val]) => (
            <div key={k}>
              <dt className="text-ink-muted">{k}</dt>
              <dd>{val}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* The sheet answers the primary question, so it comes first on narrow screens. */}
        <div className="min-w-0 lg:order-2 lg:col-span-5">
          <div className="lg:sticky lg:top-6">
            <SignOffSheet sheet={sheet} asOf={asOf} discharged={v.discharged} />
          </div>
        </div>
        <div className="min-w-0 space-y-10 lg:order-1 lg:col-span-7">
          <ActivityLanes view={v} asOf={asOf} />
          <DocumentsPanel view={v} asOf={asOf} />
          <MoneyPanel view={v} />
        </div>
      </div>
    </div>
  );
}

function BackLink() {
  return (
    <Link href="/" className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink">
      <Icon name="chevron-left" size={16} />
      All discharges
    </Link>
  );
}
