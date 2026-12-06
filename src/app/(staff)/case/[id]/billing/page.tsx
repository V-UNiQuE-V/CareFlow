import { AiSummary } from "../../../../../components/assist/ai-summary";
import { CaseReadError, CaseSubpage } from "../../../../../components/case/case-subpage";
import { aiAvailability } from "../../../../../lib/llm";
import { ClearanceBlock } from "../../../../../components/case/clearance-block";
import { getBillingAction } from "../../../../../server/actions";
import { loadCasePage } from "../load";
import { AdjustmentsSection, BillPrepared, BillSummary, ChargesSection, InsuranceSection, PaymentsSection } from "./billing-client";

// AI drafts can take a while on a free model; allow the server action to finish.
export const maxDuration = 60;

export const metadata = { title: "Billing, CareFlow" };

/**
 * FR-07, BUILD-PLAN 4.3: itemized charges, adjustments with a reason, payments that count only once verified,
 * insurance status (never payment), and financial clearance, which the engine allows only on verified money.
 */
export default async function BillingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const page = await loadCasePage(id);
  if (!page.ok) return <CaseReadError message={page.message} />;
  const { view, names, can } = page;
  const r = await getBillingAction(view.case.id);
  if (!r.ok) return <CaseReadError message={r.message} />;
  const b = r.data;

  const asOf = new Date().toISOString();
  const name = (id: string | null | undefined) => (id ? (names[id] ?? id) : null);
  const caseId = view.case.id;
  const isBilling = can("charge.record");
  const prep = view.activities.find((a) => a.kind === "bill_preparation");
  const clearance = view.clearances.find((c) => c.kind === "financial") ?? { kind: "financial" as const, status: "pending" as const, decided: null, reason: null };

  return (
    <CaseSubpage
      view={view}
      section="billing"
      title="Billing"
      intro="Payments count only after billing verifies them. Insurance status is shown for information and is never counted as payment."
    >
      {!isBilling && view.case.status !== "discharged" ? <p className="text-sm text-muted-foreground">Only billing can change the bill. You can read it here.</p> : null}
      <div className="grid gap-8 lg:grid-cols-12">
        <div className="min-w-0 space-y-10 lg:col-span-7">
          <ChargesSection caseId={caseId} rows={b.charges.map((c) => ({ id: c.id, description: c.description, amountMinor: c.amountMinor, by: name(c.recordedById), at: c.createdAt }))} asOf={asOf} canEdit={isBilling} />
          <AdjustmentsSection caseId={caseId} rows={b.adjustments.map((a) => ({ id: a.id, reason: a.reason, amountMinor: a.amountMinor, by: name(a.recordedById), at: a.createdAt }))} asOf={asOf} canEdit={can("adjustment.record")} />
          <PaymentsSection
            caseId={caseId}
            rows={b.payments.map((p) => ({
              id: p.id,
              amountMinor: p.amountMinor,
              method: p.method,
              reference: p.reference,
              status: p.verificationStatus,
              by: name(p.recordedById),
              at: p.createdAt,
              verifiedBy: name(p.verifiedById),
              verifiedAt: p.verifiedAt,
            }))}
            asOf={asOf}
            canRecord={can("payment.record")}
            canVerify={can("payment.verify")}
          />
        </div>
        <div className="min-w-0 space-y-10 lg:col-span-5">
          <BillSummary balance={b.balance} />
          <AiSummary caseId={caseId} topic="billing" title="The bill in plain words" ai={aiAvailability()} />
          <BillPrepared caseId={caseId} status={prep?.status ?? "not_started"} completed={prep?.completed ?? null} asOf={asOf} canMark={isBilling} hasCharges={b.charges.length > 0} />
          <ClearanceBlock caseId={caseId} clearance={clearance} asOf={asOf} canAct={can("financial_clearance.grant")} blockers={b.clearanceCheck.reasons.map((x) => x.message)} />
          <InsuranceSection caseId={caseId} insurance={{ status: b.insurance.status, payer: b.insurance.payer, note: b.insurance.note }} canEdit={can("insurance.update")} />
        </div>
      </div>
    </CaseSubpage>
  );
}
