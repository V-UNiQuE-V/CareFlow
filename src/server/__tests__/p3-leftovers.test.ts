// BUILD-PLAN 3.1 (FR-02 lookup, FR-03 new request), 3.3 (FR-04 activity update), 3.4 (FR-12 history).
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { activities, clearances, dischargeCases } from "../../db/schema";
import { updateActivity } from "../activities";
import { assignActivity } from "../assignment";
import { describe as describeRow, getCaseHistory } from "../history";
import { createDischargeRequest, searchPatients } from "../requests";
import { listStaff } from "../views";
import { activity, ADMIN, BILL, CASE, caseAudit, DOC, DOC2, err, NURSE, NURSE2, ok, PATIENT, useDb } from "./helpers";

const { db } = useDb();

describe("FR-02 lookup (3.1)", () => {
  it("finds by name, MRN and admission number, flags duplicates and incomplete records, shows open cases", async () => {
    const byName = ok(await searchPatients(db(), NURSE, "rohan"));
    expect(byName.map((p) => p.mrn).sort()).toEqual(["SYN-100002", "SYN-100003"]);
    expect(byName.every((p) => p.flags.includes("possible_duplicate"))).toBe(true);

    const byAdm = ok(await searchPatients(db(), BILL, "ADM-2026-1127"));
    expect(byAdm).toHaveLength(1);
    const meera = byAdm[0];
    expect(meera.admissions.map((a) => a.admissionNo)).toEqual(["ADM-2026-1127", "ADM-2026-0412"]); // newest first, AC-02.1
    expect(meera.admissions[0].openCase).toEqual({ id: CASE, status: "requested" });

    const walkIn = ok(await searchPatients(db(), DOC, "SYN-100005"))[0];
    expect(walkIn.flags).toContain("incomplete");

    const ward = ok(await searchPatients(db(), DOC, ""));
    expect(ward.length).toBeGreaterThanOrEqual(4); // everyone with an active admission
  });

  it("is staff only", async () => {
    expect(err(await searchPatients(db(), PATIENT, "meera")).code).toBe("forbidden");
  });
});

describe("FR-03 new discharge request (3.1)", () => {
  it("a doctor creates a request: unique CF id, starts Requested, full template, initiator recorded (AC-03.1…03.4)", async () => {
    const r = ok(await createDischargeRequest(db(), DOC2, { admissionId: "a-002-1", expectedDischargeAt: "2026-12-02T08:00:00Z" }));
    expect(r.caseId).toMatch(/^CF-\d{4}-\d{4}$/);
    const [row] = await db().select().from(dischargeCases).where(eq(dischargeCases.id, r.caseId));
    expect(row).toMatchObject({ status: "requested", requestedById: DOC2, expectedDischargeAt: "2026-12-02T08:00:00.000Z", dischargedAt: null });
    const acts = await db().select().from(activities).where(eq(activities.caseId, r.caseId));
    expect(acts).toHaveLength(8);
    const decision = acts.find((a) => a.kind === "clinical_decision")!;
    expect(decision).toMatchObject({ status: "assigned", assigneeId: "u-doc-iyer" }); // attending doctor (Q-04)
    expect(await db().select().from(clearances).where(eq(clearances.caseId, r.caseId))).toHaveLength(2);

    const second = ok(await createDischargeRequest(db(), DOC, { admissionId: "a-004-1" }));
    expect(second.caseId).not.toBe(r.caseId);
  });

  it("refuses non-doctors, unknown / closed admissions and a second open request (AC-03.5, Q-01)", async () => {
    expect(err(await createDischargeRequest(db(), NURSE, { admissionId: "a-002-1" })).code).toBe("forbidden");
    expect(err(await createDischargeRequest(db(), ADMIN, { admissionId: "a-002-1" })).code).toBe("forbidden");
    expect(err(await createDischargeRequest(db(), DOC, { admissionId: "nope" })).code).toBe("not_found");
    expect(err(await createDischargeRequest(db(), DOC, { admissionId: "a-001-1" })).message).toMatch(/discharged/);
    const dup = err(await createDischargeRequest(db(), DOC, { admissionId: "a-001-2" }));
    expect(dup.code).toBe("conflict");
    expect(dup.message).toContain(CASE);
    expect(err(await createDischargeRequest(db(), DOC, { admissionId: "a-002-1", expectedDischargeAt: "tomorrow-ish" })).code).toBe("invalid_input");
  });
});

describe("FR-04 activity update (3.3)", () => {
  const actId = async (kind: Parameters<typeof activity>[1]) => (await activity(db(), kind)).id;

  it("own department only; start assigns the starter; block needs a reason (AC-04.3, AC-04.4)", async () => {
    const bill = await actId("bill_preparation");
    expect(err(await updateActivity(db(), NURSE, { caseId: CASE, activityId: bill, to: "in_progress" })).code).toBe("forbidden");
    ok(await updateActivity(db(), BILL, { caseId: CASE, activityId: bill, to: "in_progress" }));
    expect(await activity(db(), "bill_preparation")).toMatchObject({ status: "in_progress", assigneeId: BILL });
    expect(err(await updateActivity(db(), BILL, { caseId: CASE, activityId: bill, to: "blocked" })).code).toBe("reason_required");
    const blocked = ok(await updateActivity(db(), BILL, { caseId: CASE, activityId: bill, to: "blocked", reason: "Pharmacy return pending" }));
    expect(blocked.case.status).toBe("on_hold");
    ok(await updateActivity(db(), BILL, { caseId: CASE, activityId: bill, to: "in_progress" }));
    expect((await activity(db(), "bill_preparation")).status).toBe("in_progress");
  });

  it("N/A follows Q-06: never for the clinical decision; nursing clearance only by an admin, which also marks the clearance", async () => {
    expect(err(await updateActivity(db(), DOC, { caseId: CASE, activityId: await actId("clinical_decision"), to: "not_applicable", reason: "x" })).code).toBe("not_allowed");
    const nc = await actId("nursing_clearance");
    expect(err(await updateActivity(db(), NURSE, { caseId: CASE, activityId: nc, to: "not_applicable", reason: "Day case" })).code).toBe("forbidden");
    ok(await updateActivity(db(), ADMIN, { caseId: CASE, activityId: nc, to: "not_applicable", reason: "Day case, no nursing stay" }));
    const [c] = await db().select().from(clearances).where(eq(clearances.id, `${CASE}-clr-nursing`));
    expect(c).toMatchObject({ status: "not_applicable", reason: "Day case, no nursing stay" });
  });

  it("refuses targets that are not manual (completed comes from the record)", async () => {
    expect(err(await updateActivity(db(), BILL, { caseId: CASE, activityId: await actId("bill_preparation"), to: "completed" as never })).code).toBe("invalid_input");
  });

  it("admin reassignment picker lists active staff with departments", async () => {
    const staff = ok(await listStaff(db(), ADMIN));
    expect(staff.find((s) => s.id === NURSE2)).toMatchObject({ department: "nursing" });
    expect(staff.some((s) => s.id === PATIENT)).toBe(false);
  });
});

describe("FR-12 history (3.4)", () => {
  it("lists every case event newest first with actor, plain words and reason (AC-12.2, Sc-G)", async () => {
    const chk = (await activity(db(), "nursing_checklist")).id;
    ok(await assignActivity(db(), ADMIN, { caseId: CASE, activityId: chk, assigneeId: NURSE }));
    ok(await assignActivity(db(), ADMIN, { caseId: CASE, activityId: chk, assigneeId: NURSE2, reason: "Shift change" }));
    const h = ok(await getCaseHistory(db(), DOC, CASE));
    expect(h.length).toBe((await caseAudit(db())).length);
    expect(h[0].seq).toBeGreaterThan(h[h.length - 1].seq);
    expect(h[0]).toMatchObject({ actor: expect.stringMatching(/Anita Sen/), what: expect.stringMatching(/^Nursing discharge checklist reassigned from Nurse Priya Das .* to Nurse Imran Khan/), reason: "Shift change", area: "task" });
    expect(h.some((e) => e.what === "Payment of ₹5,000.00 recorded, not verified")).toBe(true);
  });

  it("is staff only and 404s unknown cases", async () => {
    expect(err(await getCaseHistory(db(), PATIENT, CASE)).code).toBe("forbidden");
    expect(err(await getCaseHistory(db(), DOC, "CF-NOPE")).code).toBe("not_found");
  });

  it("never hides an unknown action", () => {
    expect(describeRow({ action: "future.thing_done", entityType: "x", entityId: "y", details: null }, new Map(), new Map()).what).toBe("future thing done");
  });
});
