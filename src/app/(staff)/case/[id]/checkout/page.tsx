import Link from "next/link";
import { CaseReadError, CaseSubpage } from "../../../../../components/case/case-subpage";
import { when } from "../../../../../components/case/format";
import { buildSignOff } from "../../../../../components/case/sign-off";
import { SignOffSheet } from "../../../../../components/case/sign-off-sheet";
import { Icon } from "../../../../../components/ui/icons";
import { DEPARTMENT_LABEL, type Department } from "../../../../../lib/workflow";
import { loadCasePage } from "../load";
import { ConfirmDischarge, ReopenCase } from "./checkout-client";

export const metadata = { title: "Checkout, CareFlow" };

const WHERE: Record<Department, string> = { clinical: "/documents", nursing: "/nursing", billing: "/billing", administration: "" };

/**
 * FR-11, BUILD-PLAN 4.4. The engine decides: the confirm button appears only when the case is ready_for_checkout
 * and every requirement is met, and the server re-checks with confirmDischarge. Otherwise the engine's own reasons
 * are listed with the department each one waits on. A discharged case is locked; an admin may reopen it with a reason.
 */
export default async function CheckoutPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const page = await loadCasePage(id);
  if (!page.ok) return <CaseReadError message={page.message} />;
  const { view, can } = page;
  const asOf = new Date().toISOString();
  const { status, eligibility } = view.case;
  const ready = status === "ready_for_checkout" && eligibility.ready;
  const base = `/case/${encodeURIComponent(view.case.id)}`;

  return (
    <CaseSubpage view={view} section="checkout" title="Checkout">
      <div className="grid gap-8 lg:grid-cols-12">
        <div className="min-w-0 space-y-8 lg:col-span-7">
          {status === "discharged" ? (
            <section aria-labelledby="done" className="space-y-3">
              <h2 id="done" className="font-display text-[28px] leading-[1.1]">
                Discharged
              </h2>
              <p className="rounded-md border border-hairline bg-surface px-5 py-4 text-[15px]">
                {view.discharged ? (
                  <>
                    Discharge confirmed by <span className="signature">{view.discharged.by}</span> at{" "}
                    <span className="font-mono text-[0.92em] tabular">{when(view.discharged.at, asOf)}</span>. The case is locked.
                  </>
                ) : (
                  "The case is discharged and locked."
                )}
              </p>
              {can("case.reopen") ? <ReopenCase caseId={view.case.id} /> : <p className="text-sm text-muted-foreground">Only an administrator can reopen a discharged case.</p>}
            </section>
          ) : ready ? (
            <section aria-labelledby="ready" className="space-y-3">
              <h2 id="ready" className="font-display text-[28px] leading-[1.1]">
                Ready for checkout
              </h2>
              <p className="text-[15px] text-muted-foreground">Every sign-off is in. Confirming discharge marks {view.patient.name} as discharged and locks the case.</p>
              {can("checkout.confirm") ? (
                <ConfirmDischarge caseId={view.case.id} patient={view.patient.name} />
              ) : (
                <p className="text-sm text-muted-foreground">Only an administrator at the discharge desk can confirm discharge.</p>
              )}
            </section>
          ) : status === "cancelled" ? (
            <p className="rounded-md border border-hairline bg-surface px-5 py-4 text-sm">This discharge request was cancelled.</p>
          ) : (
            <section aria-labelledby="blocked" className="space-y-3">
              <h2 id="blocked" className="font-display text-[28px] leading-[1.1]">
                Checkout is blocked
              </h2>
              <p className="text-[15px] text-muted-foreground">The patient cannot be discharged until each of these is done. There is no override.</p>
              <ul aria-label="What is blocking checkout" className="divide-y divide-hairline overflow-hidden rounded-md border border-hairline bg-surface">
                {eligibility.reasons.map((r) => (
                  <li key={r.requirementId + r.message} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-5 py-3 text-sm">
                    <span className="flex items-start gap-2">
                      <Icon name="octagon-alert" size={16} className="mt-0.5" />
                      <span>{r.message}</span>
                    </span>
                    <Link href={base + WHERE[r.owner]} className="text-muted-foreground underline underline-offset-2 hover:text-ink">
                      Waiting on {DEPARTMENT_LABEL[r.owner]}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <div className="min-w-0 lg:col-span-5">
          <SignOffSheet sheet={buildSignOff(view)} asOf={asOf} discharged={view.discharged} />
        </div>
      </div>
    </CaseSubpage>
  );
}
