import { CaseReadError, CaseSubpage } from "../../../../../components/case/case-subpage";
import { getNursingChecklistAction } from "../../../../../server/actions";
import { loadCasePage } from "../load";
import { NursingChecklist, NursingClearance } from "./nursing-client";

export const metadata = { title: "Nursing, CareFlow" };

/** FR-06, BUILD-PLAN 4.2: nurse records each checklist item, then submits nursing clearance. */
export default async function NursingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const page = await loadCasePage(id);
  if (!page.ok) return <CaseReadError message={page.message} />;
  const { view, names, can } = page;
  const r = await getNursingChecklistAction(view.case.id);
  if (!r.ok) return <CaseReadError message={r.message} />;

  const asOf = new Date().toISOString();
  const clearance = view.clearances.find((c) => c.kind === "nursing") ?? { kind: "nursing" as const, status: "pending" as const, decided: null, reason: null };
  const cleared = clearance.status === "granted";
  const checklistNa = view.activities.find((a) => a.kind === "nursing_checklist")?.status === "not_applicable";
  const items = r.data.items.map((i) => ({ ...i, updatedBy: i.updatedById ? (names[i.updatedById] ?? i.updatedById) : null }));
  const canUpdate = can("nursing_item.update");

  return (
    <CaseSubpage
      view={view}
      section="nursing"
      title="Nursing"
      intro="Record every checklist item as done, not applicable or cannot complete. Nursing clearance can be submitted once nothing is left open."
    >
      <div className="grid gap-8 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-7">
          <NursingChecklist
            caseId={view.case.id}
            label={r.data.label}
            items={items}
            asOf={asOf}
            editable={canUpdate && !cleared && !checklistNa}
            lockedReason={!canUpdate ? "Only a nurse can update the checklist." : cleared ? "Nursing clearance is submitted. Revoke it with a reason to change the checklist." : checklistNa ? "The checklist is marked not applicable for this case." : null}
          />
        </div>
        <div className="min-w-0 lg:col-span-5">
          <NursingClearance
            caseId={view.case.id}
            clearance={clearance}
            asOf={asOf}
            open={items.filter((i) => i.status !== "completed" && i.status !== "not_applicable").map((i) => i.title)}
            canSubmit={can("nursing_clearance.submit")}
          />
        </div>
      </div>
    </CaseSubpage>
  );
}
