import { and, asc, eq } from "drizzle-orm";
import { afterEach, beforeEach } from "vitest";
import type { Db } from "../../db/client";
import { activities, auditLog, clearances, dischargeCases } from "../../db/schema";
import { createTestDb } from "../../db/__tests__/helpers";
import { DEMO_CASE_ID } from "../../../data/seed/seed-data";
import { transitionActivity, type ActivityKind } from "../../lib/workflow";
import type { ActionResult } from "../result";
import { runCaseAction, unwrap } from "../run";

export const CASE = DEMO_CASE_ID;
export const DOC = "u-doc-mehta";
export const DOC2 = "u-doc-iyer";
export const NURSE = "u-nurse-das";
export const NURSE2 = "u-nurse-khan";
export const BILL = "u-bill-rao";
export const BILL2 = "u-bill-paul";
export const ADMIN = "u-admin-sen";
export const PATIENT = "u-pt-nair";
/** Seeded demo charges: ₹12,000 + ₹3,450 + ₹1,800. */
export const DEMO_TOTAL = 1_725_000;

/** A fresh seeded DB for every test (tests mutate CF-DEMO-001). */
export function useDb(): { db: () => Db } {
  let db: Db;
  let cleanup: () => void;
  beforeEach(async () => {
    ({ db, cleanup } = await createTestDb({ seeded: true }));
  });
  afterEach(() => cleanup());
  return { db: () => db };
}

export function ok<T>(r: ActionResult<T>): T {
  if (!r.ok) throw new Error(`Expected ok, got ${r.code}: ${r.message} ${JSON.stringify(r.reasons ?? [])}`);
  return r.data;
}

export function err<T>(r: ActionResult<T>) {
  if (r.ok) throw new Error("Expected a failure, got ok");
  return r;
}

export async function activity(db: Db, kind: ActivityKind) {
  const [a] = await db.select().from(activities).where(and(eq(activities.caseId, CASE), eq(activities.kind, kind)));
  return a;
}

export async function caseRow(db: Db) {
  const [c] = await db.select().from(dischargeCases).where(eq(dischargeCases.id, CASE));
  return c;
}

export async function clearance(db: Db, kind: "nursing" | "financial") {
  const [c] = await db.select().from(clearances).where(and(eq(clearances.caseId, CASE), eq(clearances.kind, kind)));
  return c;
}

export async function caseAudit(db: Db, action?: string) {
  const rows = await db.select().from(auditLog).where(eq(auditLog.caseId, CASE)).orderBy(asc(auditLog.seq));
  return action ? rows.filter((r) => r.action === action) : rows;
}

/** The clinical decision is P3 (generic activity update); tests drive it through the same audited path. */
export async function recordClinicalDecision(db: Db) {
  return ok(
    await runCaseAction(db, DOC, CASE, async ({ loaded, require }) => {
      require("clinical_decision.record");
      let s = loaded.snapshot;
      const events = [];
      for (const to of ["in_progress", "completed"] as const) {
        const a = s.activities.find((x) => x.kind === "clinical_decision")!;
        const r = unwrap(transitionActivity(s, a.id, { to }));
        s = r.snapshot;
        events.push(...r.events);
      }
      return { value: null, snapshot: s, events };
    }),
  );
}
