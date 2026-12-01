import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { createTestDb } from "./helpers";
import type { Db } from "../client";
import { audited, caseHistory, entityHistory } from "../audit";
import { activities, auditLog, users } from "../schema";
import { DEMO_CASE_ID } from "../../../data/seed/seed-data";

let db: Db;
let cleanup: () => void;
beforeAll(async () => ({ db, cleanup } = await createTestDb({ seeded: true })));
afterAll(() => cleanup());

const ACT = `${DEMO_CASE_ID}-act-3`; // nursing checklist
const count = async () => (await db.select({ n: sql<number>`count(*)` }).from(auditLog))[0].n;
const statusOf = async (id: string) => (await db.select().from(activities).where(eq(activities.id, id)))[0].status;

describe("FR-12 / Sc-G append-only audit, same transaction as the change", () => {
  it("Sc-G FR-04 FR-12 AC-12.2: a change and its audit entry commit together with actor, action, item, time", async () => {
    const before = await count();
    await audited(db, "u-admin-sen", async (tx) => {
      await tx.update(activities).set({ assigneeId: "u-nurse-das", status: "assigned" }).where(eq(activities.id, ACT));
      return {
        result: null,
        events: { action: "activity.reassigned", entityType: "activity", entityId: ACT, caseId: DEMO_CASE_ID, details: { to: "u-nurse-das" } },
      };
    });
    expect(await statusOf(ACT)).toBe("assigned");
    expect(await count()).toBe(before + 1);
    const [last] = (await entityHistory(db, "activity", ACT)).slice(-1);
    expect(last).toMatchObject({ actorId: "u-admin-sen", actorRole: "admin", action: "activity.reassigned", entityId: ACT });
    expect(last.at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("FR-12: if the change fails, no audit entry is written", async () => {
    const before = await count();
    await expect(
      audited(db, "u-nurse-das", async (tx) => {
        await tx.update(activities).set({ status: "in_progress" }).where(eq(activities.id, ACT));
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(await statusOf(ACT)).toBe("assigned");
    expect(await count()).toBe(before);
  });

  it("FR-12 D-05: if the audit write fails, the change is rolled back", async () => {
    const before = await count();
    await expect(
      audited(db, "u-nurse-das", async (tx) => {
        await tx.update(activities).set({ status: "in_progress" }).where(eq(activities.id, ACT));
        // entityId null violates NOT NULL on audit_log → the whole transaction must fail
        return { result: null, events: { action: "activity.status_changed", entityType: "activity", entityId: null as unknown as string } };
      }),
    ).rejects.toThrow();
    expect(await statusOf(ACT)).toBe("assigned");
    expect(await count()).toBe(before);
  });

  it("FR-12: a mutation with no audit event is refused and rolled back", async () => {
    await expect(
      audited(db, "u-nurse-das", async (tx) => {
        await tx.update(activities).set({ status: "in_progress" }).where(eq(activities.id, ACT));
        return { result: null, events: [] };
      }),
    ).rejects.toThrow(/no audit event/);
    expect(await statusOf(ACT)).toBe("assigned");
  });

  it("FR-12 AC-12.2: audit_log rejects UPDATE and DELETE (append-only)", async () => {
    await expect(db.update(auditLog).set({ action: "tampered" })).rejects.toThrow();
    await expect(db.delete(auditLog)).rejects.toThrow();
    expect(await count()).toBeGreaterThan(0);
  });

  it("FR-01 AC-01.1: actor role is taken from the DB, and an unknown actor is refused", async () => {
    await expect(
      audited(db, "u-nobody", async () => ({ result: null, events: { action: "x", entityType: "x", entityId: "x" } })),
    ).rejects.toThrow(/Unknown actor/);
  });

  it("FR-01 AC-01.2: a deactivated user cannot act", async () => {
    await db.update(users).set({ active: false }).where(eq(users.id, "u-nurse-khan"));
    await expect(
      audited(db, "u-nurse-khan", async () => ({ result: null, events: { action: "x", entityType: "x", entityId: "x" } })),
    ).rejects.toThrow(/deactivated/);
  });

  it("FR-12 AC-12.1: seeded CF-DEMO-001 has a full history starting with case.created", async () => {
    const h = await caseHistory(db, DEMO_CASE_ID);
    expect(h[0].action).toBe("case.created");
    const actions = new Set(h.map((e) => e.action));
    for (const a of ["activity.assigned", "clearance.created", "bill.charge_recorded", "payment.recorded"]) {
      expect(actions).toContain(a);
    }
    expect(h.every((e) => e.actorId)).toBe(true);
  });
});
