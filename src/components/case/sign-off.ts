/**
 * Groups the engine's eligibility into sign-off lines for display. Pure, and it decides nothing:
 * a line is unmet exactly when the engine returned a reason with that requirement id (AC-08.4).
 * It only adds who signed the lines the engine considers met.
 */
import { DEFAULT_POLICY, type CaseStatus, type Department, type UnmetReason } from "../../lib/workflow";
import type { CaseView, Stamp } from "../../server/view-types";

export interface SignOffLine {
  id: string;
  /** What this line certifies, e.g. "Nursing clearance". */
  label: string;
  owner: Department;
  met: boolean;
  signed: Stamp | null;
  /** Shown on a met line that was satisfied without a signature (e.g. marked not applicable). */
  note: string | null;
  /** Engine reasons for this line, in engine order. Empty when met. */
  reasons: UnmetReason[];
  /** Departments named by those reasons (one line can wait on several, e.g. open tasks). */
  waitingOn: Department[];
}

export interface SignOffSheet {
  ready: boolean;
  status: CaseStatus;
  statusReason: string | null;
  /** Blocked or rejected activities: the case is on hold until each is resolved. */
  holds: UnmetReason[];
  /** Set when the case cannot be judged at all (requested, discharged, cancelled). */
  notEvaluable: UnmetReason | null;
  lines: SignOffLine[];
  missingCount: number;
}

const LABEL: Record<string, string> = {
  clinical_decision: "Clinical discharge decision",
  discharge_summary_approved: "Discharge summary approved",
  nursing_clearance: "Nursing clearance",
  financial_clearance: "Financial clearance",
  patient_instructions_approved: "Patient instructions approved",
  mandatory_activities_closed: "Department tasks closed",
};

function signer(v: CaseView, requirementId: string): { signed: Stamp | null; note: string | null } {
  const act = (kind: string) => v.activities.find((a) => a.kind === kind);
  const approved = (kind: string) => {
    const d = v.documents.find((x) => x.kind === kind);
    return d?.versions.find((x) => x.id === d.approvedVersionId)?.decided ?? null;
  };
  const clearance = (kind: string) => v.clearances.find((c) => c.kind === kind);
  const na = { signed: null, note: "Marked not applicable" };
  switch (requirementId) {
    case "clinical_decision":
      return { signed: act("clinical_decision")?.completed ?? null, note: null };
    case "discharge_summary_approved":
      return { signed: approved("discharge_summary"), note: null };
    case "patient_instructions_approved":
      return act("patient_instructions")?.status === "not_applicable" ? na : { signed: approved("patient_instructions"), note: null };
    case "nursing_clearance":
    case "financial_clearance": {
      const c = clearance(requirementId === "nursing_clearance" ? "nursing" : "financial");
      return c?.status === "not_applicable" ? na : { signed: c?.decided ?? null, note: null };
    }
    case "mandatory_activities_closed":
      // Nobody signs this line: each task carries its own completion stamp in the task list.
      return { signed: null, note: "Every department task is closed" };
    default:
      return { signed: null, note: null };
  }
}

const CLOSED = new Set(["completed", "not_applicable"]);

/**
 * Who an unmet line waits on. Engine reasons name their owner; when the engine gave none (a case it cannot judge
 * yet, e.g. just requested), fall back to policy data: for "tasks closed" the owners of the open tasks it covers,
 * otherwise the requirement's own owner.
 */
function waitingOnFor(v: CaseView, req: (typeof DEFAULT_POLICY.requirements)[number], mine: UnmetReason[]): Department[] {
  if (mine.length) return [...new Set(mine.map((r) => r.owner))];
  if (req.check.type === "mandatory_activities_closed") {
    const except = new Set<string>(req.check.except);
    const owners = v.activities.filter((a) => !except.has(a.kind) && !CLOSED.has(a.status)).map((a) => a.ownerDepartment);
    if (owners.length) return [...new Set(owners)];
  }
  return [req.owner];
}

export function buildSignOff(v: CaseView): SignOffSheet {
  const { reasons, ready } = v.case.eligibility;
  const notEvaluable = reasons.find((r) => r.requirementId === "case_status") ?? null;
  const holds = reasons.filter((r) => r.requirementId === "no_blocked_activity");
  // A discharged case is not evaluable any more, but confirmDischarge only succeeded because every line was met,
  // so its lines are shown as the signed record rather than as missing.
  const historical = v.case.status === "discharged";
  const lines = DEFAULT_POLICY.requirements.map((req): SignOffLine => {
    const mine = reasons.filter((r) => r.requirementId === req.id);
    const met = historical || (!notEvaluable && mine.length === 0);
    return {
      id: req.id,
      label: LABEL[req.id] ?? req.missingMessage,
      owner: req.owner,
      met,
      ...(met ? signer(v, req.id) : { signed: null, note: null }),
      reasons: mine,
      waitingOn: met ? [] : waitingOnFor(v, req, mine),
    };
  });
  return { ready, status: v.case.status, statusReason: v.case.statusReason, holds, notEvaluable: historical ? null : notEvaluable, lines, missingCount: lines.filter((l) => !l.met).length + holds.length };
}
