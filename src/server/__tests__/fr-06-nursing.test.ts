// FR-06 nursing checklist + clearance · Scenario B (nursing clearance missing).
import { describe, expect, it } from "vitest";
import { NURSING_CHECKLIST } from "../../lib/nursing/checklist";
import { getNursingChecklist, revokeNursingClearance, submitNursingClearance, updateChecklistItem } from "../nursing";
import { activity, BILL, CASE, caseAudit, caseRow, clearance, DOC, err, NURSE, NURSE2, ok, useDb } from "./helpers";

const { db } = useDb();
type Key = (typeof NURSING_CHECKLIST)[number]["key"];
const set = (key: Key, status: "completed" | "not_applicable" | "cannot_complete", reason?: string, who = NURSE) =>
  updateChecklistItem(db(), who, { caseId: CASE, key, status, reason });

async function closeAll() {
  for (const { key } of NURSING_CHECKLIST) {
    if (key === "iv_line_removed") ok(await set(key, "not_applicable", "No IV line this admission"));
    else ok(await set(key, "completed"));
  }
}

describe("FR-06 checklist items (AC-06.1, AC-06.2)", () => {
  it("starts with the demo template, all pending, labelled not hospital-approved (Q-16)", async () => {
    const c = ok(await getNursingChecklist(db(), NURSE, CASE));
    expect(c.label).toMatch(/not hospital-approved/);
    expect(c.items.map((i) => i.status)).toEqual(NURSING_CHECKLIST.map(() => "pending"));
  });

  it("completing an item starts the activity; N/A and cannot-complete need a reason", async () => {
    ok(await set("vitals_recorded", "completed"));
    expect((await activity(db(), "nursing_checklist")).status).toBe("in_progress");
    expect(err(await set("iv_line_removed", "not_applicable")).code).toBe("reason_required");
    expect(err(await set("belongings_returned", "cannot_complete", "")).code).toBe("reason_required");
  });

  it("only nurses update items", async () => {
    expect(err(await set("vitals_recorded", "completed", undefined, BILL)).code).toBe("forbidden");
    expect(err(await set("vitals_recorded", "completed", undefined, DOC)).code).toBe("forbidden");
  });

  it("cannot-complete blocks the activity and puts the case on hold; fixing it releases the hold", async () => {
    ok(await set("vitals_recorded", "completed"));
    const out = ok(await set("belongings_returned", "cannot_complete", "Belongings with relative, arriving 4 pm"));
    expect(out.case.status).toBe("on_hold");
    const a = await activity(db(), "nursing_checklist");
    expect(a.status).toBe("blocked");
    expect(a.statusReason).toContain("Patient belongings returned: Belongings with relative");
    const fixed = ok(await set("belongings_returned", "completed", "Relative brought belongings"));
    expect(fixed.case.status).toBe("in_progress");
    expect((await activity(db(), "nursing_checklist")).status).toBe("in_progress");
  });

  it("AC-06.4: a correction needs a reason and keeps the earlier value in history", async () => {
    ok(await set("medicines_explained", "completed"));
    expect(err(await set("medicines_explained", "not_applicable")).code).toBe("reason_required");
    ok(await set("medicines_explained", "cannot_complete", "Pharmacy has not dispensed yet", NURSE2));
    const c = ok(await getNursingChecklist(db(), NURSE, CASE));
    expect(c.items.find((i) => i.key === "medicines_explained")).toMatchObject({ status: "cannot_complete", updatedById: NURSE2 });
    const [corr] = await caseAudit(db(), "nursing_item.corrected");
    expect(corr.details).toMatchObject({ from: "completed", to: "cannot_complete", reason: "Pharmacy has not dispensed yet" });
    expect(corr.actorId).toBe(NURSE2);
  });

  it("all items closed completes the checklist activity", async () => {
    await closeAll();
    expect((await activity(db(), "nursing_checklist")).status).toBe("completed");
  });
});

describe("FR-06 nursing clearance (AC-06.3) · Scenario B", () => {
  it("Sc-B: clearance is refused while checklist items are open, listing each one", async () => {
    ok(await set("vitals_recorded", "completed"));
    ok(await set("belongings_returned", "cannot_complete", "Awaiting relative"));
    const r = err(await submitNursingClearance(db(), NURSE, { caseId: CASE }));
    expect(r.code).toBe("not_allowed");
    expect(r.reasons!.map((x) => x.requirementId)).toEqual(expect.arrayContaining(["checklist:belongings_returned", "checklist:iv_line_removed"]));
    expect((await clearance(db(), "nursing")).status).toBe("pending");
    const c = await caseRow(db());
    expect(c.status).not.toBe("ready_for_checkout");
  });

  it("only a nurse can submit; submitter and time are recorded; the clearance activity completes", async () => {
    await closeAll();
    expect(err(await submitNursingClearance(db(), DOC, { caseId: CASE })).code).toBe("forbidden");
    const out = ok(await submitNursingClearance(db(), NURSE2, { caseId: CASE }));
    expect(out.case.eligibility.reasons.map((r) => r.requirementId)).not.toContain("nursing_clearance");
    const clr = await clearance(db(), "nursing");
    expect(clr).toMatchObject({ status: "granted", decidedById: NURSE2 });
    expect(clr.decidedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect((await activity(db(), "nursing_clearance")).status).toBe("completed");
    const [ev] = await caseAudit(db(), "clearance.nursing_granted");
    expect(ev).toMatchObject({ actorId: NURSE2, actorRole: "nurse" });
    expect(err(await submitNursingClearance(db(), NURSE, { caseId: CASE })).code).toBe("invalid_transition");
  });

  it("the checklist is frozen while clearance stands; revoking (with a reason) reopens it", async () => {
    await closeAll();
    ok(await submitNursingClearance(db(), NURSE, { caseId: CASE }));
    expect(err(await set("vitals_recorded", "cannot_complete", "Recheck BP")).code).toBe("invalid_transition");
    expect(err(await revokeNursingClearance(db(), NURSE, { caseId: CASE, reason: "" })).code).toBe("reason_required");
    ok(await revokeNursingClearance(db(), NURSE, { caseId: CASE, reason: "BP needs a recheck" }));
    expect((await clearance(db(), "nursing")).status).toBe("revoked");
    expect((await activity(db(), "nursing_clearance")).status).toBe("in_progress");
    ok(await set("vitals_recorded", "cannot_complete", "Recheck BP"));
    expect((await activity(db(), "nursing_checklist")).status).toBe("blocked");
  });
});
