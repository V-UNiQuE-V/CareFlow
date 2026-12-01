import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "./helpers";
import type { Db } from "../client";
import { admissions, dischargeCases, patients, activities, clearances } from "../schema";
import { admissionsForPatient, patientFlags } from "../queries/patients";
import { DEMO_CASE_ID } from "../../../data/seed/seed-data";

let db: Db;
let cleanup: () => void;
beforeAll(async () => ({ db, cleanup } = await createTestDb({ seeded: true })));
afterAll(() => cleanup());

describe("FR-02 patient and admission", () => {
  it("FR-02 AC-02.1: patient and admission are separate records; one patient has many admissions", async () => {
    const list = await admissionsForPatient(db, "p-001");
    expect(list).toHaveLength(2);
    expect(new Set(list.map((a) => a.status))).toEqual(new Set(["discharged", "active"]));
    // admissions carry no patient demographics; the patient row is the single source
    expect(Object.keys(list[0])).not.toContain("fullName");
  });

  it("FR-02 AC-02.2: discharge case links to exactly one admission and through it one patient", async () => {
    const rows = await db
      .select({ caseId: dischargeCases.id, admissionId: admissions.id, patientId: patients.id })
      .from(dischargeCases)
      .innerJoin(admissions, eq(admissions.id, dischargeCases.admissionId))
      .innerJoin(patients, eq(patients.id, admissions.patientId))
      .where(eq(dischargeCases.id, DEMO_CASE_ID));
    expect(rows).toEqual([{ caseId: DEMO_CASE_ID, admissionId: "a-001-2", patientId: "p-001" }]);
  });

  it("FR-02 AC-02.2: a case cannot reference a non-existent admission (FK enforced)", async () => {
    await expect(
      db.insert(dischargeCases).values({
        id: "CF-BAD-001",
        admissionId: "a-does-not-exist",
        requestedById: "u-doc-mehta",
        patientAccessToken: "x".repeat(32),
      }),
    ).rejects.toThrow();
  });

  it("FR-02 AC-02.3: possible duplicates and incomplete records are flagged, never merged", async () => {
    const flags = await patientFlags(db);
    expect(flags.get("p-002")).toContain("possible_duplicate");
    expect(flags.get("p-003")).toContain("possible_duplicate");
    expect(flags.get("p-005")).toContain("incomplete");
    expect(flags.get("p-001")).toBeUndefined();
    expect(await db.select().from(patients)).toHaveLength(6); // nothing merged
  });

  it("FR-04 AC-04.1 (seed): CF-DEMO-001 has the 8-activity template, each with an owner department", async () => {
    const acts = await db.select().from(activities).where(eq(activities.caseId, DEMO_CASE_ID));
    expect(acts).toHaveLength(8);
    expect(acts.every((a) => a.ownerDepartment)).toBe(true);
    const cl = await db.select().from(clearances).where(eq(clearances.caseId, DEMO_CASE_ID));
    expect(cl.map((c) => `${c.kind}:${c.status}`).sort()).toEqual(["financial:pending", "nursing:pending"]);
  });

  it("FR-03 AC-03.4 (seed): a new case starts at requested, never discharged", async () => {
    const [c] = await db.select().from(dischargeCases).where(eq(dischargeCases.id, DEMO_CASE_ID));
    expect(c.status).toBe("requested");
    expect(c.dischargedAt).toBeNull();
    expect(c.patientAccessToken.length).toBeGreaterThanOrEqual(32);
  });
});
