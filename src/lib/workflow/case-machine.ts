/**
 * Case status lifecycle (WF-02, PRD §10.1). Transitions are a table; engine-only transitions
 * (readiness, on-hold) can never be requested by a user — only `reconcileCaseStatus` makes them.
 */
import { checkoutEligibility, HOLD_STATUSES } from "./eligibility";
import { activityTitle, DEFAULT_POLICY } from "./policy";
import type { AuditEvent, CaseSnapshot, CaseStatus, EngineResult, WorkflowPolicy } from "./types";

type Trigger = "user" | "engine";
interface CaseRule {
  trigger: Trigger;
  reasonRequired: boolean;
}

const user = { trigger: "user", reasonRequired: false } as const;
const userWithReason = { trigger: "user", reasonRequired: true } as const;
const engine = { trigger: "engine", reasonRequired: false } as const;

export const CASE_TRANSITIONS: Record<CaseStatus, Partial<Record<CaseStatus, CaseRule>>> = {
  draft: { requested: user, cancelled: userWithReason },
  requested: { in_progress: engine, cancelled: userWithReason },
  in_progress: { on_hold: engine, ready_for_checkout: engine, cancelled: userWithReason },
  on_hold: { in_progress: engine, cancelled: userWithReason },
  ready_for_checkout: { in_progress: engine, discharged: user, cancelled: userWithReason }, // PRD §10.1: cancel needs only a reason
  discharged: { in_progress: userWithReason }, // reopen (Q-12)
  cancelled: {},
};

/** No activity, clearance or case change is allowed on a locked case, except the authorized reopen. */
export function isLocked(c: CaseSnapshot): boolean {
  return c.status === "discharged" || c.status === "cancelled";
}

export function fail(code: Extract<EngineResult, { ok: false }>["code"], message: string, extra = {}): EngineResult {
  return { ok: false, code, message, ...extra };
}

function hasReason(reason: string | undefined | null): reason is string {
  return typeof reason === "string" && reason.trim().length > 0;
}
export { hasReason };

function checkTransition(from: CaseStatus, to: CaseStatus, trigger: Trigger, reason?: string): EngineResult | null {
  const rule = CASE_TRANSITIONS[from][to];
  if (!rule || rule.trigger !== trigger) {
    return fail("invalid_transition", `A case cannot move from ${from} to ${to}${rule ? " by hand" : ""}.`);
  }
  if (rule.reasonRequired && !hasReason(reason)) return fail("reason_required", "A reason is required for this change.");
  return null;
}

function statusEvent(c: CaseSnapshot, to: CaseStatus, details: Record<string, unknown>, action = "case.status_changed"): AuditEvent {
  return { action, entityType: "case", entityId: c.id, caseId: c.id, details: { from: c.status, to, ...details } };
}

function holdReason(c: CaseSnapshot, policy: WorkflowPolicy): string | null {
  const held = c.activities.filter((a) => HOLD_STATUSES.has(a.status));
  if (!held.length) return null;
  return held.map((a) => `${activityTitle(policy, a.kind)} ${a.status}${a.statusReason ? `: ${a.statusReason}` : ""}`).join("; ");
}

function nextAutomatic(c: CaseSnapshot, policy: WorkflowPolicy): { to: CaseStatus; reason: string | null } | null {
  switch (c.status) {
    case "requested":
      return c.activities.some((a) => a.status !== "not_started") ? { to: "in_progress", reason: null } : null;
    case "in_progress": {
      const hold = holdReason(c, policy);
      if (hold) return { to: "on_hold", reason: hold };
      return checkoutEligibility(c, policy).ready ? { to: "ready_for_checkout", reason: null } : null;
    }
    case "on_hold":
      return holdReason(c, policy) ? null : { to: "in_progress", reason: null };
    case "ready_for_checkout": {
      const e = checkoutEligibility(c, policy);
      return e.ready ? null : { to: "in_progress", reason: e.reasons.map((r) => r.message).join("; ") };
    }
    default:
      return null;
  }
}

/**
 * Move the case to the status the engine says it should be in, one table-checked step at a time,
 * emitting one audit event per step. Called after every change so readiness is never stale.
 */
export function reconcileCaseStatus(
  c: CaseSnapshot,
  policy: WorkflowPolicy = DEFAULT_POLICY,
): { snapshot: CaseSnapshot; events: AuditEvent[] } {
  let s = c;
  const events: AuditEvent[] = [];
  for (let i = 0; i < 4; i++) {
    const next = nextAutomatic(s, policy);
    if (!next) break;
    const err = checkTransition(s.status, next.to, "engine");
    if (err) throw new Error(`Engine produced an illegal transition ${s.status} → ${next.to}`);
    events.push(statusEvent(s, next.to, { by: "engine", ...(next.reason ? { reason: next.reason } : {}) }));
    s = { ...s, status: next.to, statusReason: next.reason };
  }
  return { snapshot: s, events };
}

/** Wraps a change: reconciles status afterwards and appends the engine's events. */
export function settle(s: CaseSnapshot, events: AuditEvent[], policy: WorkflowPolicy): EngineResult {
  const r = reconcileCaseStatus(s, policy);
  return { ok: true, snapshot: r.snapshot, events: [...events, ...r.events] };
}

// ── User-triggered case transitions ────────────────────────────────────────────
/** Doctor submits a draft request (draft → requested). Activities come from `instantiateActivities`. */
export function requestCase(c: CaseSnapshot, policy: WorkflowPolicy = DEFAULT_POLICY): EngineResult {
  const err = checkTransition(c.status, "requested", "user");
  if (err) return err;
  return settle({ ...c, status: "requested", statusReason: null }, [statusEvent(c, "requested", {}, "case.requested")], policy);
}

export function cancelCase(c: CaseSnapshot, reason: string): EngineResult {
  const err = checkTransition(c.status, "cancelled", "user", reason);
  if (err) return err;
  return { ok: true, snapshot: { ...c, status: "cancelled", statusReason: reason.trim() }, events: [statusEvent(c, "cancelled", { reason: reason.trim() }, "case.cancelled")] };
}

/**
 * Authorized checkout confirmation (ready_for_checkout → discharged). Eligibility is re-evaluated here, so a
 * stale "ready" status can never discharge. There is no override (Q-12). Completes the final_checkout activity.
 */
export function confirmDischarge(c: CaseSnapshot, policy: WorkflowPolicy = DEFAULT_POLICY): EngineResult {
  const e = checkoutEligibility(c, policy);
  if (c.status !== "ready_for_checkout" || !e.ready) {
    return fail("not_ready", "This case is not ready for checkout.", { reasons: e.reasons });
  }
  const err = checkTransition(c.status, "discharged", "user");
  if (err) return err;
  const events: AuditEvent[] = [];
  const activities = c.activities.map((a) => {
    if (a.kind !== "final_checkout" || a.status === "completed") return a;
    events.push({ action: "activity.completed", entityType: "activity", entityId: a.id, caseId: c.id, details: { from: a.status, to: "completed", via: "checkout.confirm" } });
    return { ...a, status: "completed" as const, statusReason: null };
  });
  events.push(statusEvent(c, "discharged", {}, "case.discharged"));
  return { ok: true, snapshot: { ...c, activities, status: "discharged", statusReason: null }, events };
}

/** Authorized reopen of a discharged case with a reason (Q-12). Reopens final_checkout; full trace kept. */
export function reopenCase(c: CaseSnapshot, reason: string, policy: WorkflowPolicy = DEFAULT_POLICY): EngineResult {
  const err = checkTransition(c.status, "in_progress", "user", reason);
  if (err) return err;
  const why = reason.trim();
  const events: AuditEvent[] = [statusEvent(c, "in_progress", { reason: why }, "case.reopened")];
  const activities = c.activities.map((a) => {
    if (a.kind !== "final_checkout" || a.status !== "completed") return a;
    events.push({ action: "activity.reopened_for_correction", entityType: "activity", entityId: a.id, caseId: c.id, details: { from: "completed", to: "in_progress", reason: why } });
    return { ...a, status: "in_progress" as const, statusReason: why };
  });
  return settle({ ...c, activities, status: "in_progress", statusReason: why }, events, policy);
}
