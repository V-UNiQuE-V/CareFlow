/**
 * Pure read-model helpers for the staff screens (FR-08, FR-13). No DB, no permissions, and no readiness
 * decisions: case status and eligibility arrive already computed by src/lib/workflow.
 * Used by src/server/views.ts (real data) and by the P3b test fixtures (engine-replayed cases).
 */
import type { ActivityKind, Department, DocumentKind } from "../lib/workflow";
import {
  DEPARTMENTS_IN_ORDER,
  type ActivityView,
  type CaseRow,
  type CaseView,
  type Dashboard,
  type OverviewView,
  type Person,
  type WorkItem,
} from "./view-types";

export const CLOSED_ACTIVITY = new Set(["completed", "not_applicable"]);
export const ACTIVE_CASE = new Set(["requested", "in_progress", "on_hold", "ready_for_checkout"]);
export const DOC_TITLE: Record<DocumentKind, string> = {
  discharge_summary: "Discharge summary",
  patient_instructions: "Patient discharge instructions",
};
const DOC_FOR_ACTIVITY: Partial<Record<ActivityKind, DocumentKind>> = {
  discharge_document: "discharge_summary",
  patient_instructions: "patient_instructions",
};

/** Open and past its due time, judged against one "now" for the whole page (FR-13, Q-18). */
export function isOverdue(dueAt: string | null, status: string, now: string): boolean {
  return !!dueAt && !CLOSED_ACTIVITY.has(status) && dueAt < now;
}

/**
 * Open tasks someone can act on now. Final checkout only becomes actionable once the engine says ready.
 * One rule for the work queues AND the "Waiting on" column/tab, so the two can never disagree.
 */
export function actionableTasks(v: CaseView): ActivityView[] {
  if (!ACTIVE_CASE.has(v.case.status)) return [];
  return v.activities.filter((a) => !CLOSED_ACTIVITY.has(a.status) && (a.kind !== "final_checkout" || v.case.status === "ready_for_checkout"));
}

function row(v: CaseView): CaseRow {
  const open = actionableTasks(v);
  return {
    case: v.case,
    patient: v.patient,
    expectedDischargeAt: v.expectedDischargeAt,
    overdueCount: v.activities.filter((a) => a.overdue).length,
    waitingOn: DEPARTMENTS_IN_ORDER.filter((d) => open.some((a) => a.ownerDepartment === d)),
  };
}

/** Overdue first, then by due time; tasks without a due time go last. */
function byUrgency(x: WorkItem, y: WorkItem): number {
  const a = x.activity;
  const b = y.activity;
  if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
  if (a.dueAt && b.dueAt) return a.dueAt.localeCompare(b.dueAt);
  if (a.dueAt || b.dueAt) return a.dueAt ? -1 : 1;
  return 0;
}

/** One department's dashboard from case views. The viewer must already be a checked staff member. */
export function buildDashboard(views: CaseView[], viewer: Person & { department: Department }, now: string): Dashboard {
  const dept = viewer.department;
  const active = views.filter((v) => ACTIVE_CASE.has(v.case.status));

  const myWork: WorkItem[] = active
    .flatMap((v) =>
      actionableTasks(v)
        .filter((a) => a.ownerDepartment === dept)
        .map((a): WorkItem => {
          const docKind = DOC_FOR_ACTIVITY[a.kind];
          const draft = docKind ? v.documents.find((d) => d.kind === docKind)?.versions[0] : undefined;
          return {
            caseId: v.case.id,
            patient: v.patient,
            activity: a,
            aiDraft: draft && draft.status === "draft" && draft.source === "ai" ? { document: DOC_TITLE[docKind!], versionNo: draft.versionNo } : null,
          };
        }),
    )
    .sort(byUrgency);

  const rows = views.map(row);
  const activeRows = rows.filter((r) => ACTIVE_CASE.has(r.case.status));
  const cases: Record<OverviewView, CaseRow[]> = {
    active: activeRows,
    waiting: activeRows.filter((r) => r.waitingOn.includes(dept)),
    overdue: activeRows.filter((r) => r.overdueCount > 0),
    ready: activeRows.filter((r) => r.case.status === "ready_for_checkout"),
    completed: rows.filter((r) => r.case.status === "discharged"),
  };
  const overdueByDepartment = DEPARTMENTS_IN_ORDER.map((department) => ({
    department,
    count: active.flatMap((v) => v.activities).filter((a) => a.overdue && a.ownerDepartment === department).length,
  })).filter((d) => d.count > 0);

  return {
    viewer,
    asOf: now,
    myWork,
    counts: Object.fromEntries(Object.entries(cases).map(([k, v]) => [k, v.length])) as Record<OverviewView, number>,
    cases,
    overdueByDepartment,
  };
}
