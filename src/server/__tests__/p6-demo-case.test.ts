// BUILD-PLAN 6.3: the seeded demo case matches the PRD §7 illustrative table (activity, responsible group, state).
import { asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { activities, dischargeCases } from "../../db/schema";
import { CASE, useDb } from "./helpers";

const { db } = useDb();

describe("PRD §7 demo case CF-DEMO-001", () => {
  it("has the eight activities of the PRD table, each with the PRD's responsible group, none yet complete", async () => {
    const [c] = await db().select().from(dischargeCases).where(eq(dischargeCases.id, "CF-DEMO-001"));
    expect(c.id).toBe(CASE);
    const rows = await db().select().from(activities).where(eq(activities.caseId, CASE)).orderBy(asc(activities.id));
    const byKind = Object.fromEntries(rows.map((r) => [r.kind, r]));
    // PRD §7 row → our activity kind and department (Doctor=clinical, Nursing, Billing, "Authorized staff"=administration)
    const expected: [string, string][] = [
      ["clinical_decision", "clinical"],
      ["discharge_document", "clinical"],
      ["nursing_checklist", "nursing"],
      ["nursing_clearance", "nursing"],
      ["bill_preparation", "billing"],
      ["payment_reconciliation", "billing"],
      ["patient_instructions", "clinical"],
      ["final_checkout", "administration"],
    ];
    expect(rows).toHaveLength(8);
    for (const [kind, dept] of expected) expect(byKind[kind]?.ownerDepartment, kind).toBe(dept);
    // The PRD table is an end-state example; the seed starts at the beginning so every step can be demonstrated live.
    expect(rows.every((r) => r.status !== "completed")).toBe(true);
  });
});
