/**
 * Workflow engine types (P2). Pure data: no DB, no I/O, no LLM.
 * Enum types come from the schema as type-only imports, so the engine never loads drizzle at runtime.
 */
import type {
  ActivityKind,
  ActivityStatus,
  CaseStatus,
  CLEARANCE_KINDS,
  CLEARANCE_STATUSES,
  Department,
  DOCUMENT_KINDS,
  INSURANCE_STATUSES,
  PAYMENT_STATUSES,
  Role,
} from "../../db/schema";
import type { AuditEvent } from "../../db/audit";

export type { ActivityKind, ActivityStatus, CaseStatus, Department, Role, AuditEvent };
export type ClearanceKind = (typeof CLEARANCE_KINDS)[number];
export type ClearanceStatus = (typeof CLEARANCE_STATUSES)[number];
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
export type InsuranceStatus = (typeof INSURANCE_STATUSES)[number];

export interface ActivitySnapshot {
  id: string;
  kind: ActivityKind;
  ownerDepartment: Department;
  assigneeId: string | null;
  status: ActivityStatus;
  statusReason: string | null;
  mandatory: boolean;
}

/** Everything the engine needs to judge one case. The persistence layer builds it; the engine never stores readiness. */
export interface CaseSnapshot {
  id: string;
  status: CaseStatus;
  statusReason: string | null;
  activities: ActivitySnapshot[];
  /** A missing row counts as `pending`. */
  clearances: { id?: string; kind: ClearanceKind; status: ClearanceStatus; reason?: string | null }[];
  /** Only an approved version is official (AC-05.4). A draft — AI or manual — never counts. */
  documents: { kind: DocumentKind; approvedVersionId: string | null }[];
  charges: { amountMinor: number }[];
  adjustments: { amountMinor: number }[];
  payments: { amountMinor: number; verificationStatus: PaymentStatus }[];
  /** Informational only. Never counts as payment (AC-07.3). */
  insuranceStatus?: InsuranceStatus;
}

// ── Requirements: hospital policy as data (Q-08) ───────────────────────────────
export type RequirementCheck =
  /** The activity of this kind is completed (or N/A, when its policy allows N/A). */
  | { type: "activity_done"; activity: ActivityKind }
  | {
      type: "clearance_granted";
      clearance: ClearanceKind;
      acceptNotApplicable: boolean;
      /** PRD §10.4 "or validly marked not applicable": a valid N/A of this activity also satisfies it. */
      orActivityNotApplicable?: ActivityKind;
      /** PRD §12 "financial and clearance information must remain consistent": granted only counts with nothing outstanding. */
      requireSettledBalance?: boolean;
    }
  | { type: "document_approved"; document: DocumentKind; orActivityNotApplicable?: ActivityKind }
  /** No activity sits in any of these statuses (beyond the built-in blocked/rejected hold). One reason per activity. */
  | { type: "no_activity_in"; statuses: ActivityStatus[] }
  /** Every mandatory activity is completed or N/A, except the listed kinds (covered elsewhere). */
  | { type: "mandatory_activities_closed"; except: ActivityKind[] }
  /** Σcharges − Σadjustments − Σverified payments ≤ 0. Available, not in the default set. */
  | { type: "balance_settled" };

export interface Requirement {
  id: string;
  /** Plain message shown when unmet, e.g. "Nursing clearance missing". */
  missingMessage: string;
  owner: Department;
  check: RequirementCheck;
}

/** Who may mark an activity Not applicable (Q-06). */
export type NaPolicy = "never" | "owner" | "admin";

export interface ActivityTemplateItem {
  kind: ActivityKind;
  title: string;
  ownerDepartment: Department;
  mandatory: boolean;
  naPolicy: NaPolicy;
}

export interface WorkflowPolicy {
  template: ActivityTemplateItem[];
  requirements: Requirement[];
}

// ── Results ────────────────────────────────────────────────────────────────────
export interface UnmetReason {
  requirementId: string;
  message: string;
  owner: Department;
  activityId?: string;
}

export interface Eligibility {
  ready: boolean;
  reasons: UnmetReason[];
}

export type EngineErrorCode =
  | "invalid_transition"
  | "reason_required"
  | "assignee_required"
  | "not_ready"
  | "case_locked"
  | "not_allowed"
  | "not_found";

export type EngineResult =
  | { ok: true; snapshot: CaseSnapshot; events: AuditEvent[] }
  | { ok: false; code: EngineErrorCode; message: string; reasons?: UnmetReason[] };
