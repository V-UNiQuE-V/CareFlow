/**
 * Audited mutations (D-05, FR-12, Sc-G).
 *
 * The only sanctioned way to change data: `audited(db, actorId, async (tx) => { ...; return { result, events } })`.
 * The change and its audit_log rows commit in ONE transaction — if either fails, neither exists.
 * A mutation that returns no audit event is refused (rolled back).
 * audit_log itself rejects UPDATE and DELETE via triggers (migration 0001_audit_append_only).
 */
import { and, asc, eq } from "drizzle-orm";
import type { Db, Queryable, Tx } from "./client";
import { auditLog, users } from "./schema";

export interface AuditEvent {
  /** Dotted verb, e.g. "case.created", "activity.reassigned", "user.role_changed". */
  action: string;
  entityType: string;
  entityId: string;
  caseId?: string | null;
  /** Before/after values, reason, etc. Never free-text clinical content beyond what's needed. */
  details?: Record<string, unknown>;
}

export interface AuditedOutcome<T> {
  result: T;
  events: AuditEvent | AuditEvent[];
}

export class AuditError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuditError";
  }
}

export async function audited<T>(
  db: Db,
  actorId: string,
  fn: (tx: Tx) => Promise<AuditedOutcome<T>>,
): Promise<T> {
  return db.transaction(async (tx) => {
    // Actor role is read from the DB inside the transaction, never trusted from the caller (AC-01.1).
    const [actor] = await tx.select().from(users).where(eq(users.id, actorId)).limit(1);
    if (!actor) throw new AuditError(`Unknown actor ${actorId}`);
    if (!actor.active && !actor.isSystem) throw new AuditError(`Actor ${actorId} is deactivated`); // AC-01.2

    const { result, events } = await fn(tx);
    const list = Array.isArray(events) ? events : [events];
    if (list.length === 0) throw new AuditError("Mutation produced no audit event; refused");

    await tx.insert(auditLog).values(
      list.map((e) => ({
        actorId: actor.id,
        actorRole: actor.role,
        action: e.action,
        entityType: e.entityType,
        entityId: e.entityId,
        caseId: e.caseId ?? null,
        details: e.details ?? null,
      })),
    );
    return result;
  });
}

/** Per-case history, oldest first (AC-12.2). Role filtering is applied by the caller via can(). */
export function caseHistory(db: Queryable, caseId: string) {
  return db.select().from(auditLog).where(eq(auditLog.caseId, caseId)).orderBy(asc(auditLog.seq));
}

export function entityHistory(db: Queryable, entityType: string, entityId: string) {
  return db
    .select()
    .from(auditLog)
    .where(and(eq(auditLog.entityType, entityType), eq(auditLog.entityId, entityId)))
    .orderBy(asc(auditLog.seq));
}
