/**
 * Groups the engine's eligibility into sign-off lines for display. Pure, and it decides nothing:
 * a line is unmet exactly when the engine returned a reason with that requirement id (AC-08.4).
 * It only adds who signed the lines the engine considers met.
 */
import { DEFAULT_POLICY, type Department, type UnmetReason } from "../../lib/workflow";
import type { CaseView, Stamp } from "./mock/contract";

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

function latest(stamps: (Stamp | null | undefined)[]): Stamp | null {
  return stamps.filter((s): s is Stamp => !!s).sort((a, b) => b.at.localeCompare(a.at))[0] ?? null;
}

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
      return { signed: latest(v.activities.map((a) => a.completed)), note: null };
    default:
      return { signed: null, note: null };
  }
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
      waitingOn: met ? [] : [...new Set(mine.length ? mine.map((r) => r.owner) : [req.owner])],
    };
  });
  return { ready, holds, notEvaluable: historical ? null : notEvaluable, lines, missingCount: lines.filter((l) => !l.met).length + holds.length };
}
