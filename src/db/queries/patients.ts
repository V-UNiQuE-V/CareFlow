/**
 * FR-02 read helpers: patient ≠ admission, duplicate + incomplete flags (AC-02.1, AC-02.3).
 * Flags are advisory — nothing is ever merged automatically.
 */
import { eq } from "drizzle-orm";
import type { Queryable } from "../client";
import { admissions, patients, type Patient } from "../schema";

export function admissionsForPatient(db: Queryable, patientId: string) {
  return db.select().from(admissions).where(eq(admissions.patientId, patientId));
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

export type PatientFlag = "possible_duplicate" | "incomplete";

/** Required fields for a complete patient record [ASSUMED]; see OPEN-QUESTIONS Q-01. */
const REQUIRED: (keyof Patient)[] = ["fullName", "dateOfBirth", "sex"];

export function missingFields(p: Patient): (keyof Patient)[] {
  return REQUIRED.filter((k) => p[k] == null || String(p[k]).trim() === "");
}

/** Groups of patient ids that share normalised name + DOB (AC-02.3). */
export function findPossibleDuplicates(list: Patient[]): string[][] {
  const groups = new Map<string, string[]>();
  for (const p of list) {
    if (!p.dateOfBirth) continue;
    const key = `${norm(p.fullName)}|${p.dateOfBirth}`;
    groups.set(key, [...(groups.get(key) ?? []), p.id]);
  }
  return [...groups.values()].filter((g) => g.length > 1);
}

export async function patientFlags(db: Queryable): Promise<Map<string, PatientFlag[]>> {
  const list = await db.select().from(patients);
  const flags = new Map<string, PatientFlag[]>();
  const add = (id: string, f: PatientFlag) => flags.set(id, [...(flags.get(id) ?? []), f]);
  for (const group of findPossibleDuplicates(list)) group.forEach((id) => add(id, "possible_duplicate"));
  for (const p of list) if (missingFields(p).length) add(p.id, "incomplete");
  return flags;
}
