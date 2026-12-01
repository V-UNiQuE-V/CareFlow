/**
 * TEST FIXTURES ONLY. Builds CaseView / Dashboard from the engine-replayed cases in ./cases.ts, using the same
 * buildDashboard() as the real read (src/server/views.ts). Permission checks live in the real read and are
 * tested against the DB in src/server/__tests__/p3b-views.test.ts.
 */
import { activityTitle, balance, checkoutEligibility, DEFAULT_POLICY } from "../../../../lib/workflow";
import { buildDashboard, CLOSED_ACTIVITY as CLOSED, DOC_TITLE } from "../../../../server/view-model";
import type { ActivityView, CaseSummary, CaseView, Dashboard } from "../../../../server/view-types";
import { MOCK_NOW, mockCases, PEOPLE, personName, type MockCase } from "./cases";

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

export function fixtureCaseView(caseId: string, now = MOCK_NOW): CaseView {
  const m = mockCases().find((c) => c.snapshot.id === caseId);
  if (!m) throw new Error(`No fixture case ${caseId}`);
  return caseView(m, now);
}

export function fixtureDashboard(viewerId: string, now = MOCK_NOW): Dashboard {
  const viewer = PEOPLE.find((p) => p.id === viewerId);
  if (!viewer?.department) throw new Error(`No fixture staff member ${viewerId}`);
  return buildDashboard(
    mockCases().map((m) => caseView(m, now)),
    { ...viewer, department: viewer.department },
    now,
  );
}
