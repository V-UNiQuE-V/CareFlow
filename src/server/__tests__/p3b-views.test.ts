// P3b staff reads against the seeded DB: FR-08 case view (AC-08.1, AC-08.3, AC-08.4), FR-13 dashboard (AC-13.1),
// FR-01 / AC-09.4 deny by default. Readiness comes only from the engine.
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { users } from "../../db/schema";
import { checkoutEligibility } from "../../lib/workflow";
import { loadCase } from "../case-store";
import { getCaseView, getDashboard } from "../views";
import { ADMIN, BILL, CASE, DOC, err, NURSE, ok, PATIENT, useDb } from "./helpers";

const { db } = useDb();
const NOW = "2026-12-01T12:00:00Z"; // after the seeded due time (10:30Z), so open tasks are overdue

describe("deny by default (FR-01, AC-09.4)", () => {
  it("nobody, an unknown id, the seed system actor and a patient login cannot read a staff case view", async () => {
    for (const who of ["", "garbage", "sys-seed", PATIENT]) {
      expect(err(await getCaseView(db(), who, CASE, NOW)).code).toBe("forbidden");
      expect(err(await getDashboard(db(), who, NOW)).code).toBe("forbidden");
    }
  });

  it("identity is checked before existence: signed out, an unknown case is forbidden, not not_found", async () => {
    expect(err(await getCaseView(db(), "", "CF-NOPE", NOW)).code).toBe("forbidden");
    expect(err(await getCaseView(db(), ADMIN, "CF-NOPE", NOW)).code).toBe("not_found");
  });

  it("a deactivated staff member loses access immediately (AC-01.2)", async () => {
    await db().update(users).set({ active: false }).where(eq(users.id, NURSE));
    expect(err(await getCaseView(db(), NURSE, CASE, NOW)).code).toBe("forbidden");
  });
});

describe("case view from the DB (FR-08)", () => {
  it("every staff role can read it; eligibility is exactly the engine's", async () => {
    const engine = checkoutEligibility((await loadCase(db(), CASE)).snapshot);
    for (const who of [DOC, NURSE, BILL, ADMIN]) {
      const v = ok(await getCaseView(db(), who, CASE, NOW));
      expect(v.case.eligibility).toEqual(engine);
    }
  });

  it("shows every activity with its owner, assignee by name, and overdue against the given clock (AC-08.1)", async () => {
    const v = ok(await getCaseView(db(), ADMIN, CASE, NOW));
    expect(v.activities).toHaveLength(8);
    expect(v.patient).toMatchObject({ name: "Meera Nair", bed: "5-12", ward: "Ward 5", mrn: "SYN-100001" });
    expect(v.activities.find((a) => a.kind === "clinical_decision")?.assignee).toMatch(/Kavya Mehta/);
    expect(v.activities.every((a) => a.overdue)).toBe(true);
    const early = ok(await getCaseView(db(), ADMIN, CASE, "2026-12-01T07:00:00Z"));
    expect(early.activities.some((a) => a.overdue)).toBe(false);
  });

  it("the unverified seed payment is listed but not counted as paid (Sc-H)", async () => {
    const v = ok(await getCaseView(db(), BILL, CASE, NOW));
    expect(v.money.payments).toEqual([expect.objectContaining({ amountMinor: 500_000, status: "unverified" })]);
    expect(v.money.verifiedPaidMinor).toBe(0);
    expect(v.money.unverifiedMinor).toBe(500_000);
  });
});

describe("dashboard from the DB (FR-13)", () => {
  it("each department's queue holds only its own open work; counts match their lists (AC-13.1)", async () => {
    for (const [who, dept] of [
      [DOC, "clinical"],
      [NURSE, "nursing"],
      [BILL, "billing"],
      [ADMIN, "administration"],
    ] as const) {
      const d = ok(await getDashboard(db(), who, NOW));
      expect(d.viewer.department).toBe(dept);
      expect(d.myWork.every((w) => w.activity.ownerDepartment === dept)).toBe(true);
      for (const k of Object.keys(d.counts) as (keyof typeof d.counts)[]) expect(d.counts[k]).toBe(d.cases[k].length);
      expect(d.cases.active.map((c) => c.case.id)).toEqual([CASE]);
    }
  });
});
