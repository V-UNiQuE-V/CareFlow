// Scenario G (FR-04, FR-12): reassign / complete / change each leave history with actor + time.
// The engine emits the events; audited() (src/db/audit.ts) stamps actor + time and commits them with the change.
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { audited, entityHistory } from "../../../db/audit";
import type { Db } from "../../../db/client";
import { activities } from "../../../db/schema";
import { createTestDb } from "../../../db/__tests__/helpers";
import { DEMO_CASE_ID } from "../../../../data/seed/seed-data";
import { reassignActivity, transitionActivity, type CaseSnapshot } from "..";
import { id, must, newCase } from "./fixtures";

describe("sc-g engine events", () => {
  it("assign, reassign, start, block, unblock, complete each emit one event with from/to", () => {
    let s: CaseSnapshot = newCase();
    const log: string[] = [];
    const step = (r: ReturnType<typeof transitionActivity>) => {
      const ok = must(r);
      log.push(...ok.events.filter((e) => e.entityType === "activity").map((e) => e.action));
      s = ok.snapshot;
      return ok;
    };
    step(transitionActivity(s, id("nursing_checklist"), { to: "assigned", assigneeId: "u-nurse-das" }));
    const re = step(transitionActivity(s, id("nursing_checklist"), { to: "assigned", assigneeId: "u-nurse-khan" }));
    expect(re.events[0].details).toMatchObject({ assigneeFrom: "u-nurse-das", assigneeTo: "u-nurse-khan" });
    step(transitionActivity(s, id("nursing_checklist"), { to: "in_progress" }));
    const blocked = step(transitionActivity(s, id("nursing_checklist"), { to: "blocked", reason: "Wound dressing supplies out" }));
    expect(blocked.events[0].details).toMatchObject({ from: "in_progress", to: "blocked", reason: "Wound dressing supplies out" });
    expect(s.status).toBe("on_hold");
    step(reassignActivity(s, id("nursing_checklist"), "u-nurse-das")); // staff unavailable, admin reassigns while blocked
    step(transitionActivity(s, id("nursing_checklist"), { to: "in_progress" }));
    expect(s.status).toBe("in_progress");
    step(transitionActivity(s, id("nursing_checklist"), { to: "completed" }));
    expect(log).toEqual([
      "activity.assigned",
      "activity.reassigned",
      "activity.started",
      "activity.blocked",
      "activity.reassigned",
      "activity.unblocked",
      "activity.completed",
    ]);
  });
});

describe("sc-g persisted history (engine events through audited())", () => {
  let db: Db;
  let cleanup: () => void;
  beforeAll(async () => {
    ({ db, cleanup } = await createTestDb({ seeded: true }));
  });
  afterAll(() => cleanup());

  it("a reassignment commits with actor + time in the audit log", async () => {
    const [row] = await db
      .select()
      .from(activities)
      .where(and(eq(activities.caseId, DEMO_CASE_ID), eq(activities.kind, "clinical_decision")));
    const snap: CaseSnapshot = {
      ...newCase(),
      id: DEMO_CASE_ID,
      activities: [{ id: row.id, kind: row.kind, ownerDepartment: row.ownerDepartment, assigneeId: row.assigneeId, status: row.status, statusReason: row.statusReason, mandatory: row.mandatory }],
    };
    const r = must(reassignActivity(snap, row.id, "u-doc-iyer"));
    const next = r.snapshot.activities[0];

    await audited(db, "u-admin-sen", async (tx) => {
      await tx.update(activities).set({ assigneeId: next.assigneeId, status: next.status }).where(eq(activities.id, row.id));
      return { result: null, events: r.events.filter((e) => e.entityType === "activity") };
    });

    const h = await entityHistory(db, "activity", row.id);
    const last = h.at(-1)!;
    expect(last.action).toBe("activity.reassigned");
    expect(last.actorId).toBe("u-admin-sen");
    expect(last.actorRole).toBe("admin");
    expect(last.at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(last.details).toMatchObject({ assigneeFrom: "u-doc-mehta", assigneeTo: "u-doc-iyer" });
  });
});
