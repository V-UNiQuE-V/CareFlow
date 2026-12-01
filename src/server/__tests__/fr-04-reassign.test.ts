// FR-04 reassignment · Scenario G (traceable reassignment) · AC-10.1 (assignee notified).
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { users } from "../../db/schema";
import { setActive } from "../../lib/auth/users";
import { assignActivity } from "../assignment";
import { listNotifications } from "../notifications";
import { activity, ADMIN, CASE, caseAudit, DOC, DOC2, err, NURSE, NURSE2, ok, useDb } from "./helpers";

const { db } = useDb();

describe("FR-04 assign / reassign · Scenario G", () => {
  it("admin reassigns with a reason; status unchanged; actor, time and reason in history; new assignee notified", async () => {
    const a = await activity(db(), "clinical_decision");
    expect(a.assigneeId).toBe(DOC);
    expect(err(await assignActivity(db(), ADMIN, { caseId: CASE, activityId: a.id, assigneeId: DOC2 })).code).toBe("reason_required");
    const out = ok(await assignActivity(db(), ADMIN, { caseId: CASE, activityId: a.id, assigneeId: DOC2, reason: "Dr. Mehta off shift" }));
    expect(out.value).toMatchObject({ assigneeId: DOC2 });
    const after = await activity(db(), "clinical_decision");
    expect(after).toMatchObject({ assigneeId: DOC2, status: "assigned" });
    const [ev] = await caseAudit(db(), "activity.reassigned");
    expect(ev).toMatchObject({ actorId: ADMIN, actorRole: "admin", details: { assigneeFrom: DOC, assigneeTo: DOC2, reason: "Dr. Mehta off shift" } });
    expect(ev.at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    const feed = ok(await listNotifications(db(), DOC2));
    expect(feed.items[0]).toMatchObject({ kind: "assigned", text: `Assigned to you: Clinical discharge decision · ${CASE}`, read: false });
  });

  it("first assignment from the queue needs no reason", async () => {
    const a = await activity(db(), "nursing_checklist");
    ok(await assignActivity(db(), ADMIN, { caseId: CASE, activityId: a.id, assigneeId: NURSE }));
    expect(await activity(db(), "nursing_checklist")).toMatchObject({ assigneeId: NURSE, status: "assigned" });
  });

  it("only an admin reassigns (Sc-D)", async () => {
    const a = await activity(db(), "nursing_checklist");
    for (const who of [DOC, NURSE]) {
      expect(err(await assignActivity(db(), who, { caseId: CASE, activityId: a.id, assigneeId: NURSE2 })).code).toBe("forbidden");
    }
  });

  it("refuses assignees outside the owning department, patients, unknown and deactivated users", async () => {
    const a = await activity(db(), "nursing_checklist");
    const tryAssign = (assigneeId: string) => assignActivity(db(), ADMIN, { caseId: CASE, activityId: a.id, assigneeId });
    expect(err(await tryAssign(DOC)).message).toMatch(/not in the nursing department/);
    expect(err(await tryAssign("u-pt-nair")).code).toBe("invalid_input");
    expect(err(await tryAssign("nobody")).code).toBe("invalid_input");
    await setActive(db(), "u-admin-roy", NURSE2, false, "Left the hospital");
    expect(err(await tryAssign(NURSE2)).message).toMatch(/deactivated/);
    const [row] = await db().select().from(users).where(eq(users.id, NURSE2));
    expect(row.active).toBe(false);
  });

  it("a completed activity cannot be reassigned", async () => {
    const a = await activity(db(), "clinical_decision");
    const { recordClinicalDecision } = await import("./helpers");
    await recordClinicalDecision(db());
    expect(err(await assignActivity(db(), ADMIN, { caseId: CASE, activityId: a.id, assigneeId: DOC2, reason: "x" })).code).toBe("invalid_transition");
  });
});
