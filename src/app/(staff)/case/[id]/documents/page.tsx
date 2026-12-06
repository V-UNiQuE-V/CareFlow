import Link from "next/link";
import { CaseReadError, CaseSubpage } from "../../../../../components/case/case-subpage";
import { cn } from "@/lib/utils";
import { listCaseDocumentsAction } from "../../../../../server/actions";
import type { DocumentKind } from "../../../../../lib/workflow";
import { aiAvailability } from "../../../../../lib/llm";
import { loadCasePage } from "../load";
import { ClinicalDecision, DocumentWorkspace, type VersionRow } from "./documents-client";

// AI drafts can take a while on a free model; allow the server action to finish.
export const maxDuration = 60;

export const metadata = { title: "Documents, CareFlow" };

const KINDS: { kind: DocumentKind; title: string }[] = [
  { kind: "discharge_summary", title: "Discharge summary" },
  { kind: "patient_instructions", title: "Patient instructions" },
];

/** FR-05, BUILD-PLAN 4.1: doctors write versions by hand and approve or reject them. Only the approved one is official. */
export default async function DocumentsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ doc?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const page = await loadCasePage(id);
  if (!page.ok) return <CaseReadError message={page.message} />;
  const { view, names, can } = page;
  const docs = await listCaseDocumentsAction(view.case.id);
  if (!docs.ok) return <CaseReadError message={docs.message} />;

  const current = KINDS.find((k) => k.kind === sp.doc) ?? KINDS[0];
  const asOf = new Date().toISOString();
  const versionsOf = (kind: DocumentKind): VersionRow[] =>
    (docs.data.find((d) => d.kind === kind)?.versions ?? []).map((v) => ({
      id: v.id,
      version: v.version,
      status: v.status,
      source: v.source,
      body: v.body,
      author: names[v.authorId] ?? v.authorId,
      createdAt: v.createdAt,
      reviewedBy: v.reviewedById ? (names[v.reviewedById] ?? v.reviewedById) : null,
      reviewedAt: v.reviewedAt,
      reviewNote: v.reviewNote,
      missingFields: v.missingFields ?? [],
    }));
  const decision = view.activities.find((a) => a.kind === "clinical_decision");
  const approveAction = current.kind === "discharge_summary" ? "document.approve" : "instructions.approve";

  return (
    <CaseSubpage
      view={view}
      section="documents"
      title="Documents"
      intro="Every save is a new version and earlier versions are kept. A version becomes official only when a doctor approves it."
    >
      {decision ? <ClinicalDecision caseId={view.case.id} activity={decision} asOf={asOf} canRecord={can("clinical_decision.record")} /> : null}

      <ul className="flex flex-wrap gap-2" aria-label="Which document">
        {KINDS.map((k) => {
          const vs = versionsOf(k.kind);
          const state = vs.some((v) => v.status === "approved") ? "approved" : vs.some((v) => v.status === "draft") ? "draft waiting" : vs.length ? "no current draft" : "not started";
          const active = k.kind === current.kind;
          return (
            <li key={k.kind}>
            <Link
              href={`?doc=${k.kind}`}
              aria-current={active ? "page" : undefined}
              className={cn(
                "rounded-md border px-3 py-2 text-sm",
                active ? "border-ink bg-surface font-medium" : "border-hairline bg-surface text-muted-foreground hover:text-ink",
              )}
            >
              {k.title} <span className="font-normal text-muted-foreground">· {state}</span>
            </Link>
            </li>
          );
        })}
      </ul>

      <DocumentWorkspace
        key={current.kind}
        caseId={view.case.id}
        kind={current.kind}
        title={current.title}
        versions={versionsOf(current.kind)}
        asOf={asOf}
        canWrite={can("document.write")}
        canApprove={can(approveAction)}
        canReject={can("document.reject")}
        ai={current.kind === "discharge_summary" && view.case.status !== "discharged" && view.case.status !== "cancelled" ? aiAvailability() : null}
      />
      {!can("document.write") && view.case.status !== "discharged" ? (
        <p className="text-sm text-muted-foreground">Only a doctor can write, approve or reject discharge documents. You can read them here.</p>
      ) : null}
    </CaseSubpage>
  );
}
