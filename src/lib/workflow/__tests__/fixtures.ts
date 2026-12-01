/** Synthetic case builders for engine tests. No DB. */
import {
  grantClearance,
  instantiateActivities,
  requestCase,
  transitionActivity,
  type ActivityKind,
  type AuditEvent,
  type CaseSnapshot,
  type EngineResult,
} from "..";

export const CASE_ID = "CF-TEST-001";

export function must(r: EngineResult): { snapshot: CaseSnapshot; events: AuditEvent[] } {
  if (!r.ok) throw new Error(`Engine refused: ${r.code} ${r.message} ${JSON.stringify(r.reasons ?? [])}`);
  return r;
}

/** A freshly requested case: 8 template activities, pending clearances, unapproved documents, one ₹50,000 charge. */
export function newCase(): CaseSnapshot {
  const draft: CaseSnapshot = {
    id: CASE_ID,
    status: "draft",
    statusReason: null,
    activities: instantiateActivities(CASE_ID),
    clearances: [
      { kind: "nursing", status: "pending" },
      { kind: "financial", status: "pending" },
    ],
    documents: [
      { kind: "discharge_summary", approvedVersionId: null },
      { kind: "patient_instructions", approvedVersionId: null },
    ],
    charges: [{ amountMinor: 5_000_000 }],
    adjustments: [],
    payments: [],
    insuranceStatus: "none",
  };
  return must(requestCase(draft)).snapshot;
}

export const id = (kind: ActivityKind) => `${CASE_ID}:${kind}`;

/** Assign → start → complete one activity, collecting events. */
export function completeActivity(s: CaseSnapshot, kind: ActivityKind, assignee = "u-test", events: AuditEvent[] = []): CaseSnapshot {
  for (const change of [{ to: "assigned", assigneeId: assignee }, { to: "in_progress" }, { to: "completed" }] as const) {
    const r = must(transitionActivity(s, id(kind), change));
    events.push(...r.events);
    s = r.snapshot;
  }
  return s;
}

export function approveDoc(s: CaseSnapshot, kind: "discharge_summary" | "patient_instructions"): CaseSnapshot {
  return { ...s, documents: s.documents.map((d) => (d.kind === kind ? { ...d, approvedVersionId: `${kind}-v1` } : d)) };
}

export function payInFull(s: CaseSnapshot, verificationStatus: "verified" | "unverified" = "verified"): CaseSnapshot {
  return { ...s, payments: [...s.payments, { amountMinor: 5_000_000, verificationStatus }] };
}

export interface ProgressOpts {
  skipNursingClearance?: boolean;
  skipFinancialClearance?: boolean;
  skipDocs?: boolean;
}

/** Everything done except what's skipped. Final checkout stays open (the discharge confirmation completes it). */
export function progressToCheckout(opts: ProgressOpts = {}, events: AuditEvent[] = []): CaseSnapshot {
  let s = newCase();
  for (const k of [
    "clinical_decision",
    "discharge_document",
    "nursing_checklist",
    "nursing_clearance",
    "bill_preparation",
    "payment_reconciliation",
    "patient_instructions",
  ] as const) {
    s = completeActivity(s, k, "u-test", events);
  }
  if (!opts.skipDocs) s = approveDoc(approveDoc(s, "discharge_summary"), "patient_instructions");
  s = payInFull(s);
  for (const kind of ["nursing", "financial"] as const) {
    if (kind === "nursing" && opts.skipNursingClearance) continue;
    if (kind === "financial" && opts.skipFinancialClearance) continue;
    const r = must(grantClearance(s, kind));
    events.push(...r.events);
    s = r.snapshot;
  }
  return s;
}
