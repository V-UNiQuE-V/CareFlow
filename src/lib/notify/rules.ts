/**
 * In-app notifications (FR-10, D-09). Pure: audit row + context → notifications. No DB, no LLM.
 *
 * There is no notification table yet (DATA-MODEL "planned"): the feed is derived from the append-only audit log,
 * so a notification exists exactly when the change it reports was committed (never on a rolled-back change).
 *  - AC-10.1 assignee told when assigned; owners/desk told when an activity needs attention.
 *  - AC-10.2 important case changes go to the relevant roles.
 *  - AC-10.3 text names the action and case ID only. Reasons, document text and amounts are never included.
 *  - AC-10.4 dedupe: one entry per (recipient, key); a repeat of the same key replaces the older one.
 *  - Nobody is notified about their own action.
 */
import type { DocumentKind, Role } from "../workflow/types";

export interface AuditRow {
  seq: number;
  at: string;
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  caseId: string | null;
  details: unknown;
}

export interface NotifyContext {
  /** Doctor who raised the discharge request. */
  caseRequester: (caseId: string) => string | undefined;
  activity: (activityId: string) => { title: string; assigneeId: string | null } | undefined;
  /** Active users with this role. */
  roleMembers: (role: Role) => string[];
}

export type NotificationKind = "assigned" | "attention" | "case_ready" | "case_on_hold" | "review" | "returned" | "clearance" | "verify_payment" | "discharged";

export interface Notification {
  recipientId: string;
  /** Dedupe key (AC-10.4). Unique per recipient in a feed. */
  key: string;
  kind: NotificationKind;
  caseId: string | null;
  text: string;
  seq: number;
  at: string;
}

/** Actions that can produce a notification: the feed query only reads these rows. */
export const NOTIFYING_ACTIONS = [
  "activity.assigned",
  "activity.reassigned",
  "activity.blocked",
  "activity.rejected",
  "case.status_changed",
  "case.discharged",
  "case.cancelled",
  "document.draft_saved",
  "document.rejected",
  "clearance.nursing_granted",
  "clearance.nursing_revoked",
  "clearance.financial_granted",
  "clearance.financial_revoked",
  "payment.recorded",
  // resolving actions only (see resolvedKeys)
  "payment.verified",
  "payment.rejected",
  "activity.unblocked",
  "activity.rework_started",
  "document.approved",
] as const;

const DOC_LABEL: Record<DocumentKind, string> = { discharge_summary: "Discharge summary", patient_instructions: "Patient instructions" };

type D = Record<string, unknown>;

export function notificationsFor(row: AuditRow, ctx: NotifyContext): Notification[] {
  const d = (row.details ?? {}) as D;
  const caseId = row.caseId;
  const tag = caseId ? ` · ${caseId}` : "";
  const out: Omit<Notification, "seq" | "at">[] = [];
  const to = (recipients: (string | null | undefined)[], kind: NotificationKind, key: string, text: string) => {
    for (const r of new Set(recipients)) if (r) out.push({ recipientId: r, kind, key, caseId, text: `${text}${tag}` });
  };
  const title = () => ctx.activity(row.entityId)?.title ?? "An activity";

  switch (row.action) {
    case "activity.assigned":
    case "activity.reassigned": {
      // Engine events carry assigneeTo; seed events carry assigneeId.
      const assignee = (d.assigneeTo ?? d.assigneeId) as string | null | undefined;
      to([assignee], "assigned", `assigned:${row.entityId}`, `Assigned to you: ${title()}`);
      break;
    }
    case "activity.blocked":
    case "activity.rejected": {
      const verb = row.action === "activity.blocked" ? "blocked" : "rejected";
      to([...ctx.roleMembers("admin"), ctx.activity(row.entityId)?.assigneeId], "attention", `attention:${row.entityId}`, `Needs attention: ${title()} is ${verb}`);
      break;
    }
    case "case.status_changed": {
      if (!caseId) break;
      if (d.to === "ready_for_checkout") to(ctx.roleMembers("admin"), "case_ready", `ready:${caseId}`, "Ready for checkout: confirm discharge");
      if (d.to === "on_hold") to([...ctx.roleMembers("admin"), ctx.caseRequester(caseId)], "case_on_hold", `hold:${caseId}`, "Case on hold: an activity is blocked or rejected");
      break;
    }
    case "case.discharged":
      if (caseId) to([ctx.caseRequester(caseId)], "discharged", `discharged:${caseId}`, "Patient discharged");
      break;
    case "document.draft_saved": {
      if (!caseId) break;
      const label = DOC_LABEL[d.kind as DocumentKind] ?? "Document";
      to([ctx.caseRequester(caseId)], "review", `review:${caseId}:${String(d.kind)}`, `Draft ready for review: ${label}`);
      break;
    }
    case "document.rejected": {
      const label = DOC_LABEL[d.kind as DocumentKind] ?? "Document";
      to([d.authorId as string | undefined], "returned", `returned:${row.entityId}`, `Draft returned for changes: ${label}`);
      break;
    }
    case "clearance.nursing_granted":
    case "clearance.financial_granted":
    case "clearance.nursing_revoked":
    case "clearance.financial_revoked": {
      if (!caseId) break;
      const [, kind, verb] = row.action.match(/^clearance\.(nursing|financial)_(granted|revoked)$/)!;
      const label = kind === "nursing" ? "Nursing" : "Financial";
      to(ctx.roleMembers("admin"), "clearance", `clearance:${caseId}:${kind}`, `${label} clearance ${verb === "granted" ? "recorded" : "withdrawn"}`);
      break;
    }
    case "payment.recorded":
      if ((d.verificationStatus ?? "unverified") === "unverified") {
        to(ctx.roleMembers("billing"), "verify_payment", `verify:${row.entityId}`, "Payment recorded: verify it");
      }
      break;
  }
  return out.filter((n) => n.recipientId !== row.actorId).map((n) => ({ ...n, seq: row.seq, at: row.at }));
}

/**
 * Keys this row settles: the thing the notification asked for has happened, so it leaves the feed.
 * Applies to every recipient of that key.
 */
export function resolvedKeys(row: AuditRow): string[] {
  const d = (row.details ?? {}) as D;
  switch (row.action) {
    case "payment.verified":
    case "payment.rejected":
      return [`verify:${row.entityId}`];
    case "activity.unblocked":
    case "activity.rework_started":
      return [`attention:${row.entityId}`];
    case "document.approved":
    case "document.rejected":
      return row.caseId ? [`review:${row.caseId}:${String(d.kind)}`] : [];
    case "case.status_changed":
      return row.caseId && d.from === "ready_for_checkout" ? [`ready:${row.caseId}`] : row.caseId && d.from === "on_hold" ? [`hold:${row.caseId}`] : [];
    case "case.discharged":
    case "case.cancelled":
      return row.caseId ? [`ready:${row.caseId}`, `hold:${row.caseId}`] : [];
    default:
      return [];
  }
}

/** Build one user's feed from audit rows (any order): map, drop resolved, dedupe. */
export function buildFeed(rows: AuditRow[], recipientId: string, ctx: NotifyContext): Notification[] {
  const sorted = [...rows].sort((a, b) => a.seq - b.seq);
  const resolvedAt = new Map<string, number>();
  for (const r of sorted) for (const k of resolvedKeys(r)) resolvedAt.set(k, r.seq);
  const mine = sorted.flatMap((r) => notificationsFor(r, ctx)).filter((n) => n.recipientId === recipientId);
  return dedupe(mine).filter((n) => (resolvedAt.get(n.key) ?? -1) < n.seq);
}

/** Dedupe per key (latest wins), newest first (AC-10.4). */
export function dedupe(list: Notification[]): Notification[] {
  const latest = new Map<string, Notification>();
  for (const n of list) {
    const k = `${n.recipientId}|${n.key}`;
    const prev = latest.get(k);
    if (!prev || prev.seq < n.seq) latest.set(k, n);
  }
  return [...latest.values()].sort((a, b) => b.seq - a.seq);
}
