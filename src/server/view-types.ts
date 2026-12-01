/**
 * Read shapes the staff screens render (P3b). Produced by src/server/views.ts from the DB, and by the test
 * fixtures from engine-replayed cases. Pure types plus one constant: safe to import from client components.
 * `CaseSummary` matches the `case` block that P3a mutations return.
 */
import type {
  ActivityKind,
  ActivityStatus,
  CaseStatus,
  ClearanceKind,
  ClearanceStatus,
  Department,
  DocumentKind,
  Eligibility,
  PaymentStatus,
  Role,
} from "../lib/workflow";

export type { ActionErrorCode, ActionResult } from "./result";

/** Fixed display order for department lanes and delay lists. */
export const DEPARTMENTS_IN_ORDER: Department[] = ["clinical", "nursing", "billing", "administration"];

/** Same shape as `data.case` on every P3a case mutation. Eligibility comes from the engine, never from the UI. */
export interface CaseSummary {
  id: string;
  status: CaseStatus;
  statusReason: string | null;
  eligibility: Eligibility;
}

export interface Person {
  id: string;
  name: string;
  role: Role;
  department: Department | null;
}

export interface Stamp {
  by: string;
  at: string;
}

export interface PatientRef {
  name: string;
  mrn: string;
  ward: string;
  bed: string;
  admissionNo: string;
  attendingDoctor: string;
}

export interface ActivityView {
  id: string;
  kind: ActivityKind;
  title: string;
  ownerDepartment: Department;
  assignee: string | null;
  /** Assignee's user id, for "is this task mine" checks (FR-04). */
  assigneeId?: string | null;
  status: ActivityStatus;
  statusReason: string | null;
  dueAt: string | null;
  /** Derived against the server clock: open and past due (FR-13, Q-18). */
  overdue: boolean;
  updatedAt: string;
  completed: Stamp | null;
}

export interface DocumentVersionView {
  id: string;
  versionNo: number;
  status: "draft" | "approved" | "rejected" | "superseded";
  /** "ai" drafts stay drafts until a doctor approves (AC-05.4, PRD §9). */
  source: "manual" | "ai";
  author: string;
  createdAt: string;
  decided: Stamp | null;
  /** AI drafts list what they could not fill in (Sc-F). */
  missingFields: string[];
}

export interface DocumentView {
  kind: DocumentKind;
  title: string;
  approvedVersionId: string | null;
  versions: DocumentVersionView[]; // newest first
}

export interface ClearanceView {
  kind: ClearanceKind;
  status: ClearanceStatus;
  decided: Stamp | null;
  reason: string | null;
}

export interface MoneyView {
  chargesMinor: number;
  adjustmentsMinor: number;
  verifiedPaidMinor: number;
  unverifiedMinor: number;
  outstandingMinor: number;
  payments: { amountMinor: number; method: string; status: PaymentStatus; recordedAt: string }[];
}

export interface CaseView {
  case: CaseSummary;
  patient: PatientRef;
  requested: Stamp;
  expectedDischargeAt: string | null;
  discharged: Stamp | null;
  activities: ActivityView[];
  documents: DocumentView[];
  clearances: ClearanceView[];
  money: MoneyView;
}

export interface CaseRow {
  case: CaseSummary;
  patient: PatientRef;
  expectedDischargeAt: string | null;
  overdueCount: number;
  /** Departments the engine says the case is waiting on. */
  waitingOn: Department[];
}

export interface WorkItem {
  caseId: string;
  patient: PatientRef;
  activity: ActivityView;
  /** Set when the work is reviewing a draft that an AI wrote. */
  aiDraft: { document: string; versionNo: number } | null;
}

export type OverviewView = "active" | "waiting" | "overdue" | "ready" | "completed";

export interface Dashboard {
  viewer: Person;
  /** "Now" used for every overdue judgement on this page. */
  asOf: string;
  myWork: WorkItem[];
  counts: Record<OverviewView, number>;
  cases: Record<OverviewView, CaseRow[]>;
  /** AC-13.2: where delays sit. */
  overdueByDepartment: { department: Department; count: number }[];
}
