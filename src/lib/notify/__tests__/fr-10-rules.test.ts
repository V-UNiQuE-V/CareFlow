// FR-10 notification rules (pure): AC-10.1 assignee, AC-10.2 roles, AC-10.3 no clinical detail, AC-10.4 dedupe.
import { describe, expect, it } from "vitest";
import { buildFeed, notificationsFor, type AuditRow, type NotifyContext } from "../rules";

const ctx: NotifyContext = {
  caseRequester: () => "doc-1",
  activity: (id) => (id === "act-1" ? { title: "Nursing discharge checklist", assigneeId: "nurse-1" } : undefined),
  roleMembers: (role) => ({ admin: ["admin-1", "admin-2"], billing: ["bill-1", "bill-2"] })[role as "admin" | "billing"] ?? [],
};
let seq = 0;
const row = (action: string, details: Record<string, unknown> = {}, over: Partial<AuditRow> = {}): AuditRow => ({
  seq: ++seq,
  at: "2026-12-01T10:00:00Z",
  actorId: "someone",
  action,
  entityType: "activity",
  entityId: "act-1",
  caseId: "CF-T-1",
  details,
  ...over,
});

describe("FR-10 rules", () => {
  it("AC-10.1: the new assignee is told, by activity and case ID", () => {
    const [n] = notificationsFor(row("activity.reassigned", { assigneeFrom: "nurse-2", assigneeTo: "nurse-1" }), ctx);
    expect(n).toMatchObject({ recipientId: "nurse-1", kind: "assigned", text: "Assigned to you: Nursing discharge checklist · CF-T-1" });
  });

  it("AC-10.3: a blocked activity alerts the desk and assignee without the (possibly clinical) reason", () => {
    const list = notificationsFor(row("activity.blocked", { from: "in_progress", to: "blocked", reason: "Patient febrile 101F" }), ctx);
    expect(list.map((n) => n.recipientId).sort()).toEqual(["admin-1", "admin-2", "nurse-1"]);
    expect(JSON.stringify(list)).not.toMatch(/febrile/);
  });

  it("AC-10.2: readiness goes to admins; an unverified payment goes to billing", () => {
    expect(notificationsFor(row("case.status_changed", { from: "in_progress", to: "ready_for_checkout" }, { entityType: "case", entityId: "CF-T-1" }), ctx).map((n) => n.recipientId)).toEqual(["admin-1", "admin-2"]);
    expect(notificationsFor(row("payment.recorded", { amountMinor: 999, verificationStatus: "unverified" }, { entityType: "payment", entityId: "pay-9" }), ctx).map((n) => n.text)).toEqual([
      "Payment recorded: verify it · CF-T-1",
      "Payment recorded: verify it · CF-T-1",
    ]);
  });

  it("nobody is notified of their own action", () => {
    expect(notificationsFor(row("payment.recorded", {}, { actorId: "bill-1", entityId: "pay-9" }), ctx).map((n) => n.recipientId)).toEqual(["bill-2"]);
  });

  it("AC-10.4: repeats of the same event collapse to one entry; resolved ones leave the feed", () => {
    const rows = [
      row("case.status_changed", { from: "in_progress", to: "ready_for_checkout" }, { entityId: "CF-T-1" }),
      row("case.status_changed", { from: "ready_for_checkout", to: "in_progress" }, { entityId: "CF-T-1" }),
      row("case.status_changed", { from: "in_progress", to: "ready_for_checkout" }, { entityId: "CF-T-1" }),
      row("payment.recorded", { verificationStatus: "unverified" }, { entityId: "pay-1" }),
      row("payment.verified", {}, { entityId: "pay-1" }),
    ];
    expect(buildFeed(rows, "admin-1", ctx).map((n) => n.key)).toEqual(["ready:CF-T-1"]);
    expect(buildFeed(rows, "bill-1", ctx)).toEqual([]);
  });

  it("readiness lost again removes the stale 'ready' notification", () => {
    const rows = [
      row("case.status_changed", { from: "in_progress", to: "ready_for_checkout" }, { entityId: "CF-T-1" }),
      row("case.status_changed", { from: "ready_for_checkout", to: "in_progress" }, { entityId: "CF-T-1" }),
    ];
    expect(buildFeed(rows, "admin-1", ctx)).toEqual([]);
  });
});
