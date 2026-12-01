/**
 * The one path every case mutation takes (SYSTEM-ARCHITECTURE §3):
 *   load actor → permission → (inside one transaction) load snapshot → engine → persist diff + audit rows → reconcile.
 * Framework-free: no next/headers here, so it is unit-testable. `actions.ts` adds the session layer.
 *
 * Refusals are returned as `{ok:false, code:"forbidden"}` and also written to the audit log as
 * `permission.denied` in their own transaction (WF-07 E8), because the refused one rolls back.
 */
import { audited, AuditError, type AuditEvent } from "../db/audit";
import type { Db, Tx } from "../db/client";
import type { User } from "../db/schema";
import { findUser } from "../lib/auth/users";
import { decide, type Action, type ResourceRef } from "../lib/auth/permissions";
import { checkoutEligibility, reconcileCaseStatus, type CaseSnapshot, type CaseStatus, type EngineResult, type Eligibility } from "../lib/workflow";
import { loadCase, persistSnapshot, type LoadedCase } from "./case-store";
import { ActionFailure, type ActionResult } from "./result";

export interface CaseState {
  id: string;
  status: CaseStatus;
  statusReason: string | null;
  /** Recomputed by the engine after the change; never stored. */
  eligibility: Eligibility;
}

export interface CaseOutcome<T> {
  value: T;
  case: CaseState;
}

export interface CaseCtx {
  tx: Tx;
  actor: User;
  loaded: LoadedCase;
  /** Permission check that can depend on loaded data. Throws a forbidden ActionFailure. */
  require: (action: Action, resource?: ResourceRef) => void;
}

export interface CaseChange<T> {
  value: T;
  /** The engine's new snapshot. Omit when only non-engine rows changed (it is reloaded for reconciliation). */
  snapshot?: CaseSnapshot;
  events: AuditEvent[];
  /** Set when the mutation wrote money/document rows the snapshot must reflect before reconciling. */
  reload?: boolean;
}

class Denied extends ActionFailure {
  constructor(
    readonly action: Action,
    message: string,
    readonly caseId: string | null,
  ) {
    super("forbidden", message);
  }
}

/** Unwrap an engine result or roll back with its code, message and reasons. */
export function unwrap(r: EngineResult): { snapshot: CaseSnapshot; events: AuditEvent[] } {
  if (!r.ok) throw new ActionFailure(r.code, r.message, r.reasons);
  return r;
}

function requireFor(actor: User | undefined, caseId: string | null) {
  return (action: Action, resource?: ResourceRef) => {
    const d = decide(actor, action, resource);
    if (!d.allowed) throw new Denied(action, d.reason, caseId);
  };
}

export function toFailure(err: unknown): ActionResult<never> {
  if (err instanceof ActionFailure) return { ok: false, code: err.code, message: err.message, ...(err.reasons ? { reasons: err.reasons } : {}) };
  if (err instanceof AuditError) return { ok: false, code: "forbidden", message: err.message };
  console.error("[careflow] unexpected server error", err);
  return { ok: false, code: "error", message: "Something went wrong; nothing was saved. Please try again." };
}

/** Record a refusal. Best effort: a deactivated or unknown actor cannot be audited (audited() refuses them). */
async function logDenied(db: Db, actorId: string, err: Denied) {
  try {
    await audited(db, actorId, async () => ({
      result: null,
      events: {
        action: "permission.denied",
        entityType: err.caseId ? "case" : "user",
        entityId: err.caseId ?? actorId,
        caseId: err.caseId,
        details: { attempted: err.action, reason: err.message },
      },
    }));
  } catch {
    /* refusal still returned to the caller */
  }
}

async function guard<T>(db: Db, actorId: string, caseId: string | null, body: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await body() };
  } catch (err) {
    if (err instanceof Denied) await logDenied(db, actorId, err);
    return toFailure(err);
  }
}

/** A mutation on one discharge case. `fn` runs inside the audited transaction. */
export async function runCaseAction<T>(
  db: Db,
  actorId: string,
  caseId: string,
  fn: (ctx: CaseCtx) => Promise<CaseChange<T>>,
): Promise<ActionResult<CaseOutcome<T>>> {
  return guard(db, actorId, caseId, async () => {
    const actor = await findUser(db, actorId);
    const require = requireFor(actor, caseId);
    require("case.read"); // fails fast for unknown / deactivated / system actors
    return audited(db, actorId, async (tx) => {
      const loaded = await loadCase(tx, caseId);
      const change = await fn({ tx, actor: actor!, loaded, require });
      let next = change.snapshot ?? loaded.snapshot;
      if (change.reload) {
        const fresh = (await loadCase(tx, caseId)).snapshot;
        // Keep engine-side changes from `next`, take money/document rows from the DB.
        next = { ...next, charges: fresh.charges, adjustments: fresh.adjustments, payments: fresh.payments, documents: fresh.documents, insuranceStatus: fresh.insuranceStatus };
      }
      const r = reconcileCaseStatus(next);
      await persistSnapshot(tx, loaded.snapshot, r.snapshot, actorId);
      const s = r.snapshot;
      return {
        result: { value: change.value, case: { id: s.id, status: s.status, statusReason: s.statusReason, eligibility: checkoutEligibility(s) } },
        events: [...change.events, ...r.events],
      };
    });
  });
}

/** A read: permission-checked, no transaction, no audit row. */
export async function runRead<T>(
  db: Db,
  actorId: string,
  action: Action,
  resource: ResourceRef | undefined,
  fn: (actor: User) => Promise<T>,
): Promise<ActionResult<T>> {
  return guard(db, actorId, null, async () => {
    const actor = await findUser(db, actorId);
    requireFor(actor, null)(action, resource);
    return fn(actor!);
  });
}

/** A mutation not tied to a case's workflow state (e.g. marking a notification read). */
export async function runAudited<T>(
  db: Db,
  actorId: string,
  action: Action | null,
  fn: (tx: Tx, actor: User) => Promise<{ result: T; events: AuditEvent[] }>,
): Promise<ActionResult<T>> {
  return guard(db, actorId, null, async () => {
    const actor = await findUser(db, actorId);
    const require = requireFor(actor, null);
    if (action) require(action);
    else if (!actor || !actor.active || actor.isSystem) throw new ActionFailure("forbidden", "Not signed in.");
    return audited(db, actorId, (tx) => fn(tx, actor!));
  });
}
