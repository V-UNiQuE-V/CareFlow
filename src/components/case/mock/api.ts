/**
 * Mock read API for P3b. Same ActionResult shape as feat/api. Replace with real read actions at merge
 * (docs/05-SESSIONS/parallel/ui.md, "API session to-do").
 */
import {
  activityTitle,
  balance,
  checkoutEligibility,
  DEFAULT_POLICY,
  DEPARTMENTS_IN_ORDER,
  type ActivityKind,
  type Department,
} from "./engine";
import type { ActionResult, ActivityView, CaseRow, CaseSummary, CaseView, Dashboard, OverviewView, WorkItem } from "./contract";
import { decide, type Principal } from "../../../lib/auth/permissions";
import { MOCK_NOW, mockCases, PEOPLE, personName, type MockCase } from "./data";
import type { Person } from "./contract";

const STAFF_ONLY = "Sign in as a staff member to see this.";

/**
 * Deny by default: no id, an unknown id, or a non-staff role gets nothing. The role check is the real
 * permissions matrix (decide), not a local rule. The patient view is P5, so this staff read refuses patients.
 */
function staffViewer(viewerId: string | null | undefined, patientId?: string): ActionResult<Person> {
  const viewer = viewerId ? PEOPLE.find((p) => p.id === viewerId) : undefined;
  const principal: Principal | null = viewer ? { id: viewer.id, role: viewer.role, active: true, department: viewer.department } : null;
  const d = decide(principal, "case.read", { patientId });
  if (!d.allowed || !viewer || viewer.role === "patient" || !viewer.department) {
    return { ok: false, code: "forbidden", message: d.allowed ? STAFF_ONLY : `${d.reason} ${STAFF_ONLY}` };
  }
  return { ok: true, data: viewer };
}

const CLOSED = new Set(["completed", "not_applicable"]);
const ACTIVE_STATUSES = new Set(["requested", "in_progress", "on_hold", "ready_for_checkout"]);
const DOC_TITLE = { discharge_summary: "Discharge summary", patient_instructions: "Patient discharge instructions" } as const;
const DOC_FOR_ACTIVITY: Partial<Record<ActivityKind, keyof typeof DOC_TITLE>> = {
  discharge_document: "discharge_summary",
  patient_instructions: "patient_instructions",
};

function summary(m: MockCase): CaseSummary {
  const s = m.snapshot;
  return { id: s.id, status: s.status, statusReason: s.statusReason, eligibility: checkoutEligibility(s, DEFAULT_POLICY) };
}

function activities(m: MockCase, now: string): ActivityView[] {
  return m.snapshot.activities.map((a) => {
    const plan = m.script.activities[a.kind];
    const done = a.status === "completed";
    const completed =
      a.kind === "final_checkout" && m.script.discharged
        ? m.script.discharged
        : done && plan?.by
          ? { by: personName(plan.by), at: plan.updatedAt }
          : null;
    const dueAt = plan?.dueAt ?? null;
    return {
      id: a.id,
      kind: a.kind,
      title: activityTitle(DEFAULT_POLICY, a.kind),
      ownerDepartment: a.ownerDepartment,
      assignee: a.assigneeId ? personName(a.assigneeId) : null,
      status: a.status,
      statusReason: a.statusReason,
      dueAt,
      overdue: !!dueAt && !CLOSED.has(a.status) && dueAt < now,
      updatedAt: plan?.updatedAt ?? m.script.requested.at,
      completed,
    };
  });
}

function caseView(m: MockCase, now: string): CaseView {
  const s = m.snapshot;
  const b = balance(s);
  return {
    case: summary(m),
    patient: m.script.patient,
    requested: m.script.requested,
    expectedDischargeAt: m.script.expectedDischargeAt,
    discharged: m.script.discharged ?? null,
    activities: activities(m, now),
    documents: m.script.documents.map((d) => ({
      kind: d.kind,
      title: DOC_TITLE[d.kind],
      approvedVersionId: s.documents.find((x) => x.kind === d.kind)?.approvedVersionId ?? null,
      versions: d.versions,
    })),
    clearances: s.clearances.map((c) => ({
      kind: c.kind,
      status: c.status,
      decided: c.status === "granted" ? (m.script.clearances[c.kind] ?? null) : null,
      reason: c.reason ?? null,
    })),
    money: {
      chargesMinor: b.chargesMinor,
      adjustmentsMinor: b.adjustmentsMinor,
      verifiedPaidMinor: b.verifiedPaidMinor,
      unverifiedMinor: b.unverifiedMinor,
      outstandingMinor: b.outstandingMinor,
      payments: m.script.payments,
    },
  };
}

export async function getCaseViewMock(caseId: string, viewerId: string | null | undefined, now = MOCK_NOW): Promise<ActionResult<CaseView>> {
  // Check who is asking before saying whether the case exists, so ids can't be probed while signed out.
  const who = staffViewer(viewerId);
  if (!who.ok) return who;
  const m = mockCases().find((c) => c.snapshot.id === caseId);
  if (!m) return { ok: false, code: "not_found", message: `No discharge case ${caseId}.` };
  return { ok: true, data: caseView(m, now) };
}

/**
 * Open tasks someone can act on now. Final checkout only becomes actionable once the engine says ready.
 * One rule for the work queues AND the "Waiting on" column/tab, so the two can never disagree.
 */
function actionableTasks(v: CaseView): ActivityView[] {
  if (!ACTIVE_STATUSES.has(v.case.status)) return [];
  return v.activities.filter((a) => !CLOSED.has(a.status) && (a.kind !== "final_checkout" || v.case.status === "ready_for_checkout"));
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

export async function getDashboardMock(viewerId: string | null | undefined, now = MOCK_NOW): Promise<ActionResult<Dashboard>> {
  const who = staffViewer(viewerId);
  if (!who.ok) return who;
  const viewer = who.data;
  const dept: Department = viewer.department!;
  const views = mockCases().map((m) => caseView(m, now));
  const active = views.filter((v) => ACTIVE_STATUSES.has(v.case.status));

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
  const activeRows = rows.filter((r) => ACTIVE_STATUSES.has(r.case.status));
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
    ok: true,
    data: {
      viewer,
      asOf: now,
      myWork,
      counts: Object.fromEntries(Object.entries(cases).map(([k, v]) => [k, v.length])) as Record<OverviewView, number>,
      cases,
      overdueByDepartment,
    },
  };
}
