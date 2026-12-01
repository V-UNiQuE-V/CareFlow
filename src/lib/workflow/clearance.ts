/**
 * Nursing and financial clearances (FR-06, FR-07). Role authority is checked by the caller via `can()`;
 * this module enforces the state and evidence rules.
 *  - Financial clearance only on verified payments with nothing outstanding (Q-07, Scenario H).
 *  - Not applicable only by an administrator, with a reason (Q-06).
 */
import { fail, hasReason, isLocked, settle } from "./case-machine";
import { financialClearanceCheck } from "./money";
import { DEFAULT_POLICY } from "./policy";
import type { AuditEvent, CaseSnapshot, ClearanceKind, ClearanceStatus, EngineResult, Role, WorkflowPolicy } from "./types";

function current(c: CaseSnapshot, kind: ClearanceKind): ClearanceStatus {
  return c.clearances.find((x) => x.kind === kind)?.status ?? "pending";
}

function apply(
  c: CaseSnapshot,
  kind: ClearanceKind,
  to: ClearanceStatus,
  action: string,
  reason: string | null,
  policy: WorkflowPolicy,
): EngineResult {
  const existing = c.clearances.find((x) => x.kind === kind);
  const event: AuditEvent = {
    action,
    entityType: "clearance",
    entityId: existing?.id ?? `${c.id}:${kind}`,
    caseId: c.id,
    details: { kind, from: current(c, kind), to, ...(reason ? { reason } : {}) },
  };
  const clearances = existing
    ? c.clearances.map((x) => (x.kind === kind ? { ...x, status: to, reason } : x))
    : [...c.clearances, { kind, status: to, reason }];
  return settle({ ...c, clearances }, [event], policy);
}

export function grantClearance(c: CaseSnapshot, kind: ClearanceKind, policy: WorkflowPolicy = DEFAULT_POLICY): EngineResult {
  if (isLocked(c)) return fail("case_locked", `Case is ${c.status}.`);
  const from = current(c, kind);
  if (from !== "pending" && from !== "revoked") return fail("invalid_transition", `${kind} clearance is already ${from.replace("_", " ")}.`);
  if (kind === "financial") {
    const check = financialClearanceCheck(c);
    if (!check.allowed) return fail("not_allowed", "Financial clearance cannot be granted yet.", { reasons: check.reasons });
  }
  return apply(c, kind, "granted", `clearance.${kind}_granted`, null, policy);
}

export function revokeClearance(c: CaseSnapshot, kind: ClearanceKind, reason: string, policy: WorkflowPolicy = DEFAULT_POLICY): EngineResult {
  if (isLocked(c)) return fail("case_locked", `Case is ${c.status}.`);
  if (current(c, kind) !== "granted") return fail("invalid_transition", `${kind} clearance is not granted.`);
  if (!hasReason(reason)) return fail("reason_required", "A reason is required to revoke a clearance.");
  return apply(c, kind, "revoked", `clearance.${kind}_revoked`, reason.trim(), policy);
}

export function markClearanceNotApplicable(
  c: CaseSnapshot,
  kind: ClearanceKind,
  reason: string,
  actorRole: Role,
  policy: WorkflowPolicy = DEFAULT_POLICY,
): EngineResult {
  if (isLocked(c)) return fail("case_locked", `Case is ${c.status}.`);
  if (actorRole !== "admin") return fail("not_allowed", "Only an administrator can mark a clearance not applicable.");
  const from = current(c, kind);
  if (from !== "pending" && from !== "revoked") return fail("invalid_transition", `${kind} clearance is already ${from.replace("_", " ")}.`);
  if (!hasReason(reason)) return fail("reason_required", "A reason is required to mark a clearance not applicable.");
  return apply(c, kind, "not_applicable", `clearance.${kind}_not_applicable`, reason.trim(), policy);
}
