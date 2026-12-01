/**
 * TEST FIXTURES ONLY (the app reads the DB through src/server/views.ts). Synthetic cases for P3b. NOT a second source of truth for readiness:
 * each case is a script that is replayed through the real engine (`requestCase`, `transitionActivity`,
 * `grantClearance`, `confirmDischarge`). Status and "why not ready" come out of `src/lib/workflow`.
 * People, patients and admissions copy data/seed/seed-data.ts (not imported: it pulls in the DB layer).
 * One extra patient (Asha Menon) exists only here, to show a completed discharge.
 */
import {
  confirmDischarge,
  grantClearance,
  instantiateActivities,
  requestCase,
  transitionActivity,
  type ActivityKind,
  type ActivityStatus,
  type CaseSnapshot,
  type ClearanceKind,
  type EngineResult,
  type Role,
} from "../../../../lib/workflow";
import type { DocumentVersionView, PatientRef, Person, Stamp } from "../../../../server/view-types";

/** Fixed clock so "overdue" and screenshots are stable. 11:00 IST, 1 Dec 2026. */
export const MOCK_NOW = "2026-12-01T05:30:00Z";

export const PEOPLE: Person[] = [
  { id: "u-doc-mehta", name: "Dr. Kavya Mehta", role: "doctor", department: "clinical" },
  { id: "u-doc-iyer", name: "Dr. Arjun Iyer", role: "doctor", department: "clinical" },
  { id: "u-nurse-das", name: "Nurse Priya Das", role: "nurse", department: "nursing" },
  { id: "u-nurse-khan", name: "Nurse Imran Khan", role: "nurse", department: "nursing" },
  { id: "u-bill-rao", name: "Sneha Rao", role: "billing", department: "billing" },
  { id: "u-bill-paul", name: "Vikram Paul", role: "billing", department: "billing" },
  { id: "u-admin-sen", name: "Anita Sen", role: "admin", department: "administration" },
  { id: "u-admin-roy", name: "Rahul Roy", role: "admin", department: "administration" },
];
export const personName = (id: string) => PEOPLE.find((p) => p.id === id)?.name ?? id;

const ROLE_OF: Record<string, Role> = Object.fromEntries(PEOPLE.map((p) => [p.id, p.role]));

interface ActivityPlan {
  to: ActivityStatus;
  by?: string;
  reason?: string;
  dueAt?: string;
  updatedAt: string;
}

interface DocPlan {
  kind: "discharge_summary" | "patient_instructions";
  versions: DocumentVersionView[]; // newest first
}

interface CaseScript {
  id: string;
  patient: PatientRef;
  requested: Stamp;
  expectedDischargeAt: string | null;
  activities: Partial<Record<ActivityKind, ActivityPlan>>;
  documents: DocPlan[];
  charges: number[];
  adjustments: number[];
  payments: { amountMinor: number; method: string; status: "unverified" | "verified" | "rejected"; recordedAt: string }[];
  clearances: Partial<Record<ClearanceKind, Stamp>>;
  discharged?: Stamp;
}

export interface MockCase {
  script: CaseScript;
  snapshot: CaseSnapshot;
}

function must(r: EngineResult, where: string): CaseSnapshot {
  if (!r.ok) throw new Error(`Mock script refused by engine at ${where}: ${r.code} ${r.message}`);
  return r.snapshot;
}

const PATH: Record<ActivityStatus, ActivityStatus[]> = {
  not_started: [],
  assigned: ["assigned"],
  in_progress: ["assigned", "in_progress"],
  completed: ["assigned", "in_progress", "completed"],
  blocked: ["assigned", "in_progress", "blocked"],
  rejected: ["assigned", "in_progress", "rejected"],
  not_applicable: ["not_applicable"],
};

/** Replays a script through the engine. Throws if the script is not a legal history. */
export function replay(script: CaseScript): CaseSnapshot {
  const id = script.id;
  let s: CaseSnapshot = {
    id,
    status: "draft",
    statusReason: null,
    activities: instantiateActivities(id),
    clearances: [
      { kind: "nursing", status: "pending" },
      { kind: "financial", status: "pending" },
    ],
    documents: script.documents.map((d) => ({
      kind: d.kind,
      approvedVersionId: d.versions.find((v) => v.status === "approved")?.id ?? null,
    })),
    charges: script.charges.map((amountMinor) => ({ amountMinor })),
    adjustments: script.adjustments.map((amountMinor) => ({ amountMinor })),
    payments: script.payments.map((p) => ({ amountMinor: p.amountMinor, verificationStatus: p.status })),
    insuranceStatus: "none",
  };
  s = must(requestCase(s), `${id} request`);
  for (const [kind, plan] of Object.entries(script.activities) as [ActivityKind, ActivityPlan][]) {
    for (const to of PATH[plan.to]) {
      const needsReason = to === "blocked" || to === "rejected" || to === "not_applicable";
      s = must(
        transitionActivity(s, `${id}:${kind}`, {
          to,
          assigneeId: to === "assigned" ? plan.by : undefined,
          reason: needsReason ? plan.reason : undefined,
          actorRole: plan.by ? ROLE_OF[plan.by] : undefined,
        }),
        `${id} ${kind} → ${to}`,
      );
    }
  }
  for (const kind of Object.keys(script.clearances) as ClearanceKind[]) {
    s = must(grantClearance(s, kind), `${id} ${kind} clearance`);
  }
  if (script.discharged) s = must(confirmDischarge(s), `${id} discharge`);
  return s;
}

const t = (hhmm: string, day = "2026-12-01") => new Date(`${day}T${hhmm}:00+05:30`).toISOString();

const SCRIPTS: CaseScript[] = [
  // Sc-B / Sc-H shape: nursing still working, payment recorded but not verified, AI-drafted instructions awaiting review.
  {
    id: "CF-DEMO-001",
    patient: { name: "Meera Nair", mrn: "SYN-100001", ward: "Ward 5", bed: "5-12", admissionNo: "ADM-2026-1127", attendingDoctor: "Dr. Kavya Mehta" },
    requested: { by: "Dr. Kavya Mehta", at: t("06:30") },
    expectedDischargeAt: t("14:00"),
    activities: {
      clinical_decision: { to: "completed", by: "u-doc-mehta", updatedAt: t("07:10") },
      discharge_document: { to: "completed", by: "u-doc-mehta", updatedAt: t("09:05") },
      nursing_checklist: { to: "in_progress", by: "u-nurse-das", dueAt: t("10:30"), updatedAt: t("08:55") },
      nursing_clearance: { to: "assigned", by: "u-nurse-das", dueAt: t("12:30"), updatedAt: t("08:20") },
      bill_preparation: { to: "completed", by: "u-bill-rao", updatedAt: t("09:50") },
      payment_reconciliation: { to: "in_progress", by: "u-bill-rao", dueAt: t("12:00"), updatedAt: t("10:35") },
      patient_instructions: { to: "in_progress", by: "u-doc-mehta", dueAt: t("11:30"), updatedAt: t("09:40") },
    },
    documents: [
      {
        kind: "discharge_summary",
        versions: [
          { id: "ds-001-v2", versionNo: 2, status: "approved", source: "manual", author: "Dr. Kavya Mehta", createdAt: t("08:50"), decided: { by: "Dr. Kavya Mehta", at: t("09:05") }, missingFields: [] },
          { id: "ds-001-v1", versionNo: 1, status: "superseded", source: "ai", author: "Draft assistant", createdAt: t("07:30"), decided: null, missingFields: [] },
        ],
      },
      {
        kind: "patient_instructions",
        versions: [
          { id: "pi-001-v1", versionNo: 1, status: "draft", source: "ai", author: "Draft assistant", createdAt: t("09:40"), decided: null, missingFields: ["Follow-up appointment date", "Wound-care contact number"] },
        ],
      },
    ],
    charges: [2_400_000, 1_150_000, 875_000, 400_000],
    adjustments: [],
    payments: [{ amountMinor: 4_825_000, method: "Card at desk", status: "unverified", recordedAt: t("10:35") }],
    clearances: {},
  },
  // On hold: nursing checklist blocked; summary drafted by hand and waiting for approval.
  {
    id: "CF-2026-0137",
    patient: { name: "Rohan Gupta", mrn: "SYN-100002", ward: "Ward 2", bed: "2-03", admissionNo: "ADM-2026-1128", attendingDoctor: "Dr. Arjun Iyer" },
    requested: { by: "Dr. Arjun Iyer", at: t("07:45") },
    expectedDischargeAt: t("16:00"),
    activities: {
      clinical_decision: { to: "completed", by: "u-doc-iyer", updatedAt: t("08:00") },
      discharge_document: { to: "in_progress", by: "u-doc-iyer", dueAt: t("12:00"), updatedAt: t("10:10") },
      nursing_checklist: { to: "blocked", by: "u-nurse-khan", reason: "Dressing supplies for home care not issued yet", dueAt: t("10:00"), updatedAt: t("09:25") },
      bill_preparation: { to: "assigned", by: "u-bill-paul", dueAt: t("13:00"), updatedAt: t("08:10") },
    },
    documents: [
      {
        kind: "discharge_summary",
        versions: [
          { id: "ds-137-v1", versionNo: 1, status: "draft", source: "manual", author: "Dr. Arjun Iyer", createdAt: t("10:10"), decided: null, missingFields: [] },
        ],
      },
      { kind: "patient_instructions", versions: [] },
    ],
    charges: [3_100_000, 640_000],
    adjustments: [],
    payments: [],
    clearances: {},
  },
  // Ready for checkout (Sc-A just before confirmation).
  {
    id: "CF-2026-0138",
    patient: { name: "Lakshmi Pillai", mrn: "SYN-100004", ward: "Ward 5", bed: "5-02", admissionNo: "ADM-2026-1129", attendingDoctor: "Dr. Kavya Mehta" },
    requested: { by: "Dr. Kavya Mehta", at: t("06:10") },
    expectedDischargeAt: t("11:30"),
    activities: {
      clinical_decision: { to: "completed", by: "u-doc-mehta", updatedAt: t("06:20") },
      discharge_document: { to: "completed", by: "u-doc-mehta", updatedAt: t("08:15") },
      nursing_checklist: { to: "completed", by: "u-nurse-das", updatedAt: t("09:00") },
      nursing_clearance: { to: "completed", by: "u-nurse-das", updatedAt: t("09:10") },
      bill_preparation: { to: "completed", by: "u-bill-paul", updatedAt: t("08:40") },
      payment_reconciliation: { to: "completed", by: "u-bill-paul", updatedAt: t("10:05") },
      patient_instructions: { to: "completed", by: "u-doc-mehta", updatedAt: t("08:30") },
      final_checkout: { to: "assigned", by: "u-admin-sen", dueAt: t("11:30"), updatedAt: t("10:06") },
    },
    documents: [
      {
        kind: "discharge_summary",
        versions: [
          { id: "ds-138-v1", versionNo: 1, status: "approved", source: "ai", author: "Draft assistant", createdAt: t("07:20"), decided: { by: "Dr. Kavya Mehta", at: t("08:15") }, missingFields: [] },
        ],
      },
      {
        kind: "patient_instructions",
        versions: [
          { id: "pi-138-v1", versionNo: 1, status: "approved", source: "manual", author: "Dr. Kavya Mehta", createdAt: t("08:25"), decided: { by: "Dr. Kavya Mehta", at: t("08:30") }, missingFields: [] },
        ],
      },
    ],
    charges: [1_800_000, 520_000],
    adjustments: [120_000],
    payments: [{ amountMinor: 2_200_000, method: "UPI", status: "verified", recordedAt: t("09:55") }],
    clearances: { nursing: { by: "Nurse Priya Das", at: t("09:10") }, financial: { by: "Vikram Paul", at: t("10:05") } },
  },
  // Just requested: nobody has picked it up.
  {
    id: "CF-2026-0139",
    patient: { name: "Farhan Ali", mrn: "SYN-100006", ward: "Ward 1", bed: "1-09", admissionNo: "ADM-2026-1130", attendingDoctor: "Dr. Arjun Iyer" },
    requested: { by: "Dr. Arjun Iyer", at: t("10:20") },
    expectedDischargeAt: t("18:00", "2026-12-01"),
    activities: {},
    documents: [
      { kind: "discharge_summary", versions: [] },
      { kind: "patient_instructions", versions: [] },
    ],
    charges: [950_000],
    adjustments: [],
    payments: [],
    clearances: {},
  },
  // Discharged this morning.
  {
    id: "CF-2026-0131",
    patient: { name: "Asha Menon", mrn: "SYN-100007", ward: "Ward 3", bed: "3-04", admissionNo: "ADM-2026-1124", attendingDoctor: "Dr. Arjun Iyer" },
    requested: { by: "Dr. Arjun Iyer", at: t("15:30", "2026-11-30") },
    expectedDischargeAt: t("10:00"),
    activities: {
      clinical_decision: { to: "completed", by: "u-doc-iyer", updatedAt: t("15:40", "2026-11-30") },
      discharge_document: { to: "completed", by: "u-doc-iyer", updatedAt: t("18:10", "2026-11-30") },
      nursing_checklist: { to: "completed", by: "u-nurse-khan", updatedAt: t("07:30") },
      nursing_clearance: { to: "completed", by: "u-nurse-khan", updatedAt: t("07:40") },
      bill_preparation: { to: "completed", by: "u-bill-rao", updatedAt: t("08:00") },
      payment_reconciliation: { to: "completed", by: "u-bill-rao", updatedAt: t("08:45") },
      patient_instructions: { to: "completed", by: "u-doc-iyer", updatedAt: t("18:20", "2026-11-30") },
      final_checkout: { to: "in_progress", by: "u-admin-roy", updatedAt: t("09:20") },
    },
    documents: [
      {
        kind: "discharge_summary",
        versions: [
          { id: "ds-131-v1", versionNo: 1, status: "approved", source: "manual", author: "Dr. Arjun Iyer", createdAt: t("18:00", "2026-11-30"), decided: { by: "Dr. Arjun Iyer", at: t("18:10", "2026-11-30") }, missingFields: [] },
        ],
      },
      {
        kind: "patient_instructions",
        versions: [
          { id: "pi-131-v1", versionNo: 1, status: "approved", source: "manual", author: "Dr. Arjun Iyer", createdAt: t("18:15", "2026-11-30"), decided: { by: "Dr. Arjun Iyer", at: t("18:20", "2026-11-30") }, missingFields: [] },
        ],
      },
    ],
    charges: [2_750_000],
    adjustments: [],
    payments: [{ amountMinor: 2_750_000, method: "Insurance cheque", status: "verified", recordedAt: t("08:30") }],
    clearances: { nursing: { by: "Nurse Imran Khan", at: t("07:40") }, financial: { by: "Sneha Rao", at: t("08:45") } },
    discharged: { by: "Rahul Roy", at: t("09:30") },
  },
];

let built: MockCase[] | null = null;
export function mockCases(): MockCase[] {
  built ??= SCRIPTS.map((script) => ({ script, snapshot: replay(script) }));
  return built;
}
