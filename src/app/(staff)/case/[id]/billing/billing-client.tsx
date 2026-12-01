"use client";
import { useState, type ReactNode } from "react";
import { ActionNotice, Field, FIELD, useCaseAction } from "../../../../../components/case/action-ui";
import { when } from "../../../../../components/case/format";
import { ActivityStatusBadge, PaymentStatusBadge } from "../../../../../components/ui/badges";
import { Button } from "../../../../../components/ui/button";
import { parseInrToMinor } from "../../../../../lib/billing/amount";
import { formatInr, type ActivityStatus, type InsuranceStatus, type PaymentStatus } from "../../../../../lib/workflow";
import type { Balance } from "../../../../../lib/workflow/money";
import {
  markBillPreparedAction,
  recordAdjustmentAction,
  recordChargeAction,
  recordPaymentAction,
  updateInsuranceAction,
  verifyPaymentAction,
} from "../../../../../server/actions";
import type { Stamp } from "../../../../../server/view-types";

const money = (minor: number) => <span className="font-mono text-[13px] tabular">{formatInr(minor)}</span>;
const time = (iso: string, asOf: string) => <span className="font-mono text-[0.92em] tabular">{when(iso, asOf)}</span>;

function Section({ id, title, count, children }: { id: string; title: string; count?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={id} className="font-display text-[28px] leading-[1.1]">
          {title}
        </h2>
        {count ? <span className="font-mono text-[12px] tabular text-muted-foreground">{count}</span> : null}
      </div>
      {children}
    </section>
  );
}

const box = "rounded-md border border-hairline bg-surface";

// ── Charges ──
type ChargeRow = { id: string; description: string; amountMinor: number; by: string | null; at: string };

export function ChargesSection({ caseId, rows, asOf, canEdit }: { caseId: string; rows: ChargeRow[]; asOf: string; canEdit: boolean }) {
  const total = rows.reduce((s, r) => s + r.amountMinor, 0);
  return (
    <Section id="charges" title="Charges" count={`${rows.length} items, ${formatInr(total)}`}>
      <ul className={`${box} divide-y divide-hairline`}>
        {rows.length === 0 ? <li className="px-5 py-3 text-sm text-muted-foreground">No charges recorded yet.</li> : null}
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-3 text-sm">
            <span className="min-w-0">
              {r.description}
              <span className="block text-muted-foreground">
                {r.by ?? "Unknown"}, {time(r.at, asOf)}
              </span>
            </span>
            {money(r.amountMinor)}
          </li>
        ))}
      </ul>
      {canEdit ? <AddCharge caseId={caseId} /> : null}
    </Section>
  );
}

function AddCharge({ caseId }: { caseId: string }) {
  const act = useCaseAction();
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  return (
    <form
      className={`${box} space-y-3 px-5 py-4`}
      onSubmit={async (e) => {
        e.preventDefault();
        const p = parseInrToMinor(amount, "Charge amount");
        if (!p.ok) return act.refuse(p.message);
        if (await act.run(() => recordChargeAction({ caseId, description, amountMinor: p.minor }), `Charge of ${formatInr(p.minor)} recorded.`)) {
          setDescription("");
          setAmount("");
        }
      }}
    >
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
        <Field label="Charge description">{(id) => <input id={id} className={FIELD} value={description} onChange={(e) => setDescription(e.target.value)} />}</Field>
        <Field label="Amount (₹)">{(id) => <input id={id} inputMode="decimal" className={`${FIELD} font-mono tabular`} value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field>
      </div>
      <Button type="submit" variant="outline" disabled={act.pending}>
        {act.pending ? "Recording…" : "Record charge"}
      </Button>
      <ActionNotice outcome={act.outcome} />
    </form>
  );
}

// ── Adjustments (Q-21) ──
type AdjRow = { id: string; reason: string; amountMinor: number; by: string | null; at: string };

export function AdjustmentsSection({ caseId, rows, asOf, canEdit }: { caseId: string; rows: AdjRow[]; asOf: string; canEdit: boolean }) {
  const act = useCaseAction();
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  return (
    <Section id="adjustments" title="Adjustments" count={rows.length ? `${rows.length}, ${formatInr(rows.reduce((s, r) => s + r.amountMinor, 0))} off` : undefined}>
      <p className="text-sm text-muted-foreground">A discount, write-off or correction reduces the bill. Recorded rows are never edited; correct with a new adjustment.</p>
      {rows.length ? (
        <ul className={`${box} divide-y divide-hairline`}>
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-3 text-sm">
              <span className="min-w-0">
                {r.reason}
                <span className="block text-muted-foreground">
                  {r.by ?? "Unknown"}, {time(r.at, asOf)}
                </span>
              </span>
              <span>− {money(r.amountMinor)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {canEdit ? (
        <form
          className={`${box} space-y-3 px-5 py-4`}
          onSubmit={async (e) => {
            e.preventDefault();
            const p = parseInrToMinor(amount, "Adjustment amount");
            if (!p.ok) return act.refuse(p.message);
            if (await act.run(() => recordAdjustmentAction({ caseId, amountMinor: p.minor, reason }), `Adjustment of ${formatInr(p.minor)} recorded.`)) {
              setAmount("");
              setReason("");
            }
          }}
        >
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
            <Field label="Reason">{(id) => <input id={id} className={FIELD} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
            <Field label="Amount off (₹)">{(id) => <input id={id} inputMode="decimal" className={`${FIELD} font-mono tabular`} value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field>
          </div>
          <Button type="submit" variant="outline" disabled={act.pending}>
            {act.pending ? "Recording…" : "Record adjustment"}
          </Button>
          <ActionNotice outcome={act.outcome} />
        </form>
      ) : null}
    </Section>
  );
}

// ── Payments (AC-07.2, Sc-H) ──
type PayRow = { id: string; amountMinor: number; method: string; reference: string | null; status: PaymentStatus; by: string | null; at: string; verifiedBy: string | null; verifiedAt: string | null };

const METHODS = [
  { value: "cash", label: "Cash" },
  { value: "card", label: "Card" },
  { value: "upi", label: "UPI" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "cheque", label: "Cheque" },
];
const methodLabel = (m: string) => METHODS.find((x) => x.value === m)?.label ?? m;

export function PaymentsSection({ caseId, rows, asOf, canRecord, canVerify }: { caseId: string; rows: PayRow[]; asOf: string; canRecord: boolean; canVerify: boolean }) {
  const waiting = rows.filter((r) => r.status === "unverified").length;
  return (
    <Section id="payments" title="Payments" count={waiting ? `${waiting} not verified` : undefined}>
      <ul className={`${box} divide-y divide-hairline`}>
        {rows.length === 0 ? <li className="px-5 py-3 text-sm text-muted-foreground">No payments recorded yet.</li> : null}
        {rows.map((r) => (
          <PaymentRow key={r.id} caseId={caseId} row={r} asOf={asOf} canVerify={canVerify} />
        ))}
      </ul>
      {canRecord ? <RecordPayment caseId={caseId} /> : null}
    </Section>
  );
}

function PaymentRow({ caseId, row, asOf, canVerify }: { caseId: string; row: PayRow; asOf: string; canVerify: boolean }) {
  const act = useCaseAction();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const what = `${formatInr(row.amountMinor)} by ${methodLabel(row.method)}`;
  return (
    <li className="space-y-2 px-5 py-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p>
            {money(row.amountMinor)} · {methodLabel(row.method)}
            {row.reference ? <span className="font-mono text-[12px] tabular text-muted-foreground"> {row.reference}</span> : null}
          </p>
          <p className="text-muted-foreground">
            Recorded by {row.by ?? "Unknown"}, {time(row.at, asOf)}
            {row.verifiedBy && row.verifiedAt ? (
              <>
                ; {row.status === "verified" ? "verified" : "rejected"} by {row.verifiedBy}, {time(row.verifiedAt, asOf)}
              </>
            ) : null}
          </p>
          {row.status === "unverified" ? <p>Not counted as paid until it is verified.</p> : null}
        </div>
        <PaymentStatusBadge status={row.status} />
      </div>
      {canVerify && row.status === "unverified" ? (
        rejecting ? (
          <div className="space-y-2 rounded-md bg-surface-2 px-4 py-3">
            <Field label="Why can't this payment be verified?">{(id) => <input id={id} className={FIELD} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={act.pending}
                onClick={async () => {
                  if (await act.run(() => verifyPaymentAction({ caseId, paymentId: row.id, verdict: "rejected", reason }), `Payment of ${what} rejected. It does not count.`)) setRejecting(false);
                }}
              >
                {act.pending ? "Saving…" : "Reject payment"}
              </Button>
              <Button size="sm" variant="ghost" disabled={act.pending} onClick={() => setRejecting(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={act.pending} onClick={() => act.run(() => verifyPaymentAction({ caseId, paymentId: row.id, verdict: "verified" }), `Payment of ${what} verified. It now counts as paid.`)}>
              {act.pending ? "Saving…" : `Verify ${formatInr(row.amountMinor)} received`}
            </Button>
            <Button size="sm" variant="ghost" disabled={act.pending} onClick={() => setRejecting(true)}>
              Can&rsquo;t verify…
            </Button>
          </div>
        )
      ) : null}
      <ActionNotice outcome={act.outcome} />
    </li>
  );
}

function RecordPayment({ caseId }: { caseId: string }) {
  const act = useCaseAction();
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("upi");
  const [reference, setReference] = useState("");
  return (
    <form
      className={`${box} space-y-3 px-5 py-4`}
      onSubmit={async (e) => {
        e.preventDefault();
        const p = parseInrToMinor(amount, "Payment amount");
        if (!p.ok) return act.refuse(p.message);
        if (await act.run(() => recordPaymentAction({ caseId, amountMinor: p.minor, method, reference }), `Payment of ${formatInr(p.minor)} recorded as not verified. It counts once billing verifies it.`)) {
          setAmount("");
          setReference("");
        }
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Amount (₹)">{(id) => <input id={id} inputMode="decimal" className={`${FIELD} font-mono tabular`} value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field>
        <Field label="Method">
          {(id) => (
            <select id={id} className={FIELD} value={method} onChange={(e) => setMethod(e.target.value)}>
              {METHODS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Reference (optional)">{(id) => <input id={id} className={`${FIELD} font-mono`} value={reference} onChange={(e) => setReference(e.target.value)} />}</Field>
      </div>
      <Button type="submit" variant="outline" disabled={act.pending}>
        {act.pending ? "Recording…" : "Record payment"}
      </Button>
      <ActionNotice outcome={act.outcome} />
    </form>
  );
}

// ── Summary, bill prepared, insurance ──
export function BillSummary({ balance: m }: { balance: Balance }) {
  const rows: [string, number][] = [
    ["Charges", m.chargesMinor],
    ["Adjustments", m.adjustmentsMinor],
    ["Paid and verified", m.verifiedPaidMinor],
  ];
  return (
    <Section id="summary" title="Bill">
      <div className={`${box} px-5 py-4`}>
        <dl className="divide-y divide-hairline">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 py-2 text-sm">
              <dt className="text-muted-foreground">{k}</dt>
              <dd>{money(v)}</dd>
            </div>
          ))}
          <div className="flex justify-between gap-4 py-2">
            <dt className="font-semibold">{m.outstandingMinor < 0 ? "Credit due to the patient" : "Still to pay"}</dt>
            <dd className="font-mono font-semibold tabular">{formatInr(Math.abs(m.outstandingMinor))}</dd>
          </div>
        </dl>
        {m.unverifiedMinor > 0 ? <p className="mt-2 rounded-md bg-warn-soft px-3 py-2 text-sm">{formatInr(m.unverifiedMinor)} recorded but not verified. It is not counted above.</p> : null}
      </div>
    </Section>
  );
}

export function BillPrepared({ caseId, status, completed, asOf, canMark, hasCharges }: { caseId: string; status: ActivityStatus; completed: Stamp | null; asOf: string; canMark: boolean; hasCharges: boolean }) {
  const act = useCaseAction();
  const done = status === "completed";
  return (
    <Section id="prepared" title="Final bill">
      <div className={`${box} space-y-3 px-5 py-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm">
            {done && completed ? (
              <>
                Prepared by <span className="signature">{completed.by}</span> at {time(completed.at, asOf)}
              </>
            ) : (
              "Mark the bill prepared once every charge is in."
            )}
          </p>
          <ActivityStatusBadge status={status} />
        </div>
        {canMark && !done && status !== "not_applicable" ? (
          <Button variant="outline" disabled={act.pending || !hasCharges} onClick={() => act.run(() => markBillPreparedAction({ caseId }), "Final bill marked prepared.")}>
            {act.pending ? "Saving…" : "Mark final bill prepared"}
          </Button>
        ) : null}
        {canMark && !done && !hasCharges ? <p className="text-sm text-muted-foreground">Record at least one charge first.</p> : null}
        <ActionNotice outcome={act.outcome} />
      </div>
    </Section>
  );
}

const INSURANCE: { value: InsuranceStatus; label: string }[] = [
  { value: "none", label: "No insurance" },
  { value: "pending", label: "Claim pending" },
  { value: "approved", label: "Claim approved" },
  { value: "denied", label: "Claim denied" },
];

export function InsuranceSection({ caseId, insurance, canEdit }: { caseId: string; insurance: { status: InsuranceStatus; payer: string | null; note: string | null }; canEdit: boolean }) {
  const act = useCaseAction();
  const [status, setStatus] = useState<InsuranceStatus>(insurance.status);
  const [payer, setPayer] = useState(insurance.payer ?? "");
  const [note, setNote] = useState(insurance.note ?? "");
  const label = INSURANCE.find((i) => i.value === insurance.status)!.label;
  return (
    <Section id="insurance" title="Insurance">
      <div className={`${box} space-y-3 px-5 py-4`}>
        <p className="text-sm">
          {label}
          {insurance.payer ? `, ${insurance.payer}` : ""}. <span className="text-muted-foreground">An approved claim is not a payment.</span>
        </p>
        {insurance.note ? <p className="text-sm text-muted-foreground">{insurance.note}</p> : null}
        {canEdit ? (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              act.run(() => updateInsuranceAction({ caseId, status, payer, note }), "Insurance status saved.");
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Claim status">
                {(id) => (
                  <select id={id} className={FIELD} value={status} onChange={(e) => setStatus(e.target.value as InsuranceStatus)}>
                    {INSURANCE.map((i) => (
                      <option key={i.value} value={i.value}>
                        {i.label}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label="Insurer (optional)">{(id) => <input id={id} className={FIELD} value={payer} onChange={(e) => setPayer(e.target.value)} />}</Field>
            </div>
            <Field label="Note (optional)">{(id) => <input id={id} className={FIELD} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
            <Button type="submit" variant="outline" disabled={act.pending}>
              {act.pending ? "Saving…" : "Save insurance status"}
            </Button>
            <ActionNotice outcome={act.outcome} />
          </form>
        ) : null}
      </div>
    </Section>
  );
}
