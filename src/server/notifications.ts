/**
 * Notification feed + read state (FR-10, D-09, BUILD-PLAN 5.4). Rules live in src/lib/notify (pure).
 * Read state is an audited `notification.read` event by the reader (PRD §11 "delivery or read status"); a newer
 * notification under the same key is unread again. No table needed until `notification` lands in src/db.
 */
import { and, eq, inArray } from "drizzle-orm";
import type { Db, Queryable } from "../db/client";
import { activities, auditLog, dischargeCases, users } from "../db/schema";
import { buildFeed, NOTIFYING_ACTIONS, type Notification, type NotifyContext } from "../lib/notify/rules";
import { failure } from "./result";
import { runAudited, runRead } from "./run";

export interface FeedItem extends Notification {
  read: boolean;
}

const READ_ACTION = "notification.read";
const NOTIFICATION_ENTITY = "notification";

async function context(db: Queryable): Promise<NotifyContext> {
  const [cases, acts, staff] = await Promise.all([
    db.select({ id: dischargeCases.id, requestedById: dischargeCases.requestedById }).from(dischargeCases),
    db.select({ id: activities.id, title: activities.title, assigneeId: activities.assigneeId }).from(activities),
    db.select({ id: users.id, role: users.role }).from(users).where(and(eq(users.active, true), eq(users.isSystem, false))),
  ]);
  const caseMap = new Map(cases.map((c) => [c.id, c.requestedById]));
  const actMap = new Map(acts.map((a) => [a.id, a]));
  return {
    caseRequester: (id) => caseMap.get(id),
    activity: (id) => actMap.get(id),
    roleMembers: (role) => staff.filter((u) => u.role === role).map((u) => u.id),
  };
}

async function feedFor(db: Queryable, userId: string): Promise<FeedItem[]> {
  const [rows, ctx, reads] = await Promise.all([
    db.select().from(auditLog).where(inArray(auditLog.action, [...NOTIFYING_ACTIONS])),
    context(db),
    db
      .select({ seq: auditLog.seq, key: auditLog.entityId })
      .from(auditLog)
      .where(and(eq(auditLog.action, READ_ACTION), eq(auditLog.actorId, userId))),
  ]);
  const readAt = new Map<string, number>();
  for (const r of reads) readAt.set(r.key, Math.max(readAt.get(r.key) ?? -1, r.seq));
  return buildFeed(rows, userId, ctx).map((n) => ({ ...n, read: (readAt.get(n.key) ?? -1) > n.seq }));
}

/** The signed-in staff member's notifications, newest first. Patients have no feed in v1 (Q-17). */
export function listNotifications(db: Db, actorId: string, opts: { unreadOnly?: boolean; limit?: number } = {}) {
  return runRead(db, actorId, "case.read", undefined, async (actor) => {
    if (actor.role === "patient") failure("forbidden", "Notifications are for staff.");
    const all = await feedFor(db, actor.id);
    const list = opts.unreadOnly ? all.filter((n) => !n.read) : all;
    return { unread: all.filter((n) => !n.read).length, items: list.slice(0, opts.limit ?? 50) };
  });
}

/** Mark the given notification keys read (only ones in the caller's own feed). */
export function markNotificationsRead(db: Db, actorId: string, keys: string[]) {
  return runAudited(db, actorId, "case.read", async (tx, actor) => {
    const mine = await feedFor(tx, actor.id);
    const targets = mine.filter((n) => keys.includes(n.key) && !n.read);
    if (targets.length === 0) failure("invalid_input", "No unread notifications to mark.");
    return {
      result: { marked: targets.map((n) => n.key) },
      events: targets.map((n) => ({ action: READ_ACTION, entityType: NOTIFICATION_ENTITY, entityId: n.key, caseId: null, details: { kind: n.kind, notifiedSeq: n.seq } })),
    };
  });
}
