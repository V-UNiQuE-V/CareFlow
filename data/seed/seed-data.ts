/**
 * Synthetic seed (BUILD-PLAN 1.3). ALL DATA IS FICTIONAL — no real patients, staff or charges.
 * Every row is written through audited() by a non-login system actor, so the demo case has
 * a complete history from its first moment (FR-12).
 *
 * Contents:
 *  - 5 roles: 2 doctors, 2 nurses, 2 billing, 2 admins (8 staff) + 1 patient login
 *  - 6 patients: one with 2 admissions (AC-02.1), one possible-duplicate pair (AC-02.3),
 *    one incomplete record (AC-02.3)
 *  - case CF-DEMO-001 with the 8-activity template (Q-03), pending clearances,
 *    itemised charges and one UNVERIFIED payment (Sc-H groundwork)
 */
import { randomBytes } from "node:crypto";
import type { Db } from "../../src/db/client";
import type { AuditEvent } from "../../src/db/audit";
import { audited } from "../../src/db/audit";
import {
  activities,
  admissions,
  charges,
  clearances,
  dischargeCases,
  insuranceStatus,
  payments,
  patients,
  users,
  type ActivityKind,
  type Department,
} from "../../src/db/schema";

export const SYSTEM_ACTOR_ID = "sys-seed";
export const DEMO_CASE_ID = "CF-DEMO-001";

export const STAFF = [
  { id: "u-doc-mehta", name: "Dr. Kavya Mehta (demo)", role: "doctor", department: "clinical" },
  { id: "u-doc-iyer", name: "Dr. Arjun Iyer (demo)", role: "doctor", department: "clinical" },
  { id: "u-nurse-das", name: "Nurse Priya Das (demo)", role: "nurse", department: "nursing" },
  { id: "u-nurse-khan", name: "Nurse Imran Khan (demo)", role: "nurse", department: "nursing" },
  { id: "u-bill-rao", name: "Sneha Rao, Billing (demo)", role: "billing", department: "billing" },
  { id: "u-bill-paul", name: "Vikram Paul, Billing (demo)", role: "billing", department: "billing" },
  { id: "u-admin-sen", name: "Anita Sen, Discharge desk (demo)", role: "admin", department: "administration" },
  { id: "u-admin-roy", name: "Rahul Roy, Administrator (demo)", role: "admin", department: "administration" },
] as const;

export const PATIENTS = [
  { id: "p-001", mrn: "SYN-100001", fullName: "Meera Nair", dateOfBirth: "1958-04-12", sex: "F", phone: "+91-00000-00001" },
  { id: "p-002", mrn: "SYN-100002", fullName: "Rohan Gupta", dateOfBirth: "1971-09-30", sex: "M", phone: "+91-00000-00002" },
  // possible duplicate of p-002: same name + DOB, different MRN (AC-02.3)
  { id: "p-003", mrn: "SYN-100003", fullName: "Rohan  Gupta", dateOfBirth: "1971-09-30", sex: "M", phone: null },
  { id: "p-004", mrn: "SYN-100004", fullName: "Lakshmi Pillai", dateOfBirth: "1949-01-05", sex: "F", phone: "+91-00000-00004" },
  // incomplete record: no DOB, no sex (AC-02.3)
  { id: "p-005", mrn: "SYN-100005", fullName: "Unnamed Walk-in", dateOfBirth: null, sex: null, phone: null },
  { id: "p-006", mrn: "SYN-100006", fullName: "Farhan Ali", dateOfBirth: "1990-07-22", sex: "M", phone: "+91-00000-00006" },
] as const;

export const ADMISSIONS = [
  // p-001 has two admissions: an earlier, completed stay and the current one (AC-02.1)
  { id: "a-001-1", patientId: "p-001", admissionNo: "ADM-2026-0412", admittedAt: "2026-06-02T09:15:00Z", ward: "Ward 3", bed: "3-07", attendingDoctorId: "u-doc-iyer", status: "discharged", dischargedAt: "2026-06-06T12:00:00Z" },
  { id: "a-001-2", patientId: "p-001", admissionNo: "ADM-2026-1127", admittedAt: "2026-11-27T08:40:00Z", ward: "Ward 5", bed: "5-12", attendingDoctorId: "u-doc-mehta", status: "active", dischargedAt: null },
  { id: "a-002-1", patientId: "p-002", admissionNo: "ADM-2026-1128", admittedAt: "2026-11-28T14:05:00Z", ward: "Ward 2", bed: "2-03", attendingDoctorId: "u-doc-iyer", status: "active", dischargedAt: null },
  { id: "a-004-1", patientId: "p-004", admissionNo: "ADM-2026-1129", admittedAt: "2026-11-29T11:30:00Z", ward: "Ward 5", bed: "5-02", attendingDoctorId: "u-doc-mehta", status: "active", dischargedAt: null },
  { id: "a-006-1", patientId: "p-006", admissionNo: "ADM-2026-1130", admittedAt: "2026-11-30T19:50:00Z", ward: "Ward 1", bed: "1-09", attendingDoctorId: "u-doc-iyer", status: "active", dischargedAt: null },
] as const;

/** Q-03 [ASSUMED]: same 8-activity template for every case. Owner = department queue (Q-04). */
export const ACTIVITY_TEMPLATE: { kind: ActivityKind; title: string; dept: Department }[] = [
  { kind: "clinical_decision", title: "Clinical discharge decision", dept: "clinical" },
  { kind: "discharge_document", title: "Discharge summary", dept: "clinical" },
  { kind: "nursing_checklist", title: "Nursing discharge checklist", dept: "nursing" },
  { kind: "nursing_clearance", title: "Nursing clearance", dept: "nursing" },
  { kind: "bill_preparation", title: "Final bill preparation", dept: "billing" },
  { kind: "payment_reconciliation", title: "Payment reconciliation", dept: "billing" },
  { kind: "patient_instructions", title: "Patient discharge instructions", dept: "clinical" },
  { kind: "final_checkout", title: "Final checkout", dept: "administration" },
];

/** Synthetic amounts in paise. Illustrative only — not hospital tariffs. */
const DEMO_CHARGES = [
  { id: "ch-001", description: "Room charges (demo)", amountMinor: 1_200_000 },
  { id: "ch-002", description: "Pharmacy (demo)", amountMinor: 345_000 },
  { id: "ch-003", description: "Laboratory (demo)", amountMinor: 180_000 },
];

export interface SeedResult {
  demoCaseId: string;
  patientAccessToken: string;
}

export async function seed(db: Db): Promise<SeedResult> {
  const existing = await db.select({ id: users.id }).from(users).limit(1);
  if (existing.length) throw new Error("Database already seeded. Run `pnpm db:reset` for a fresh demo database.");

  // The actor that writes the seed. Cannot sign in or pass can() (isSystem, inactive).
  await db.insert(users).values({ id: SYSTEM_ACTOR_ID, name: "Seed script (system)", role: "admin", active: false, isSystem: true });

  const token = randomBytes(24).toString("base64url");

  await audited(db, SYSTEM_ACTOR_ID, async (tx) => {
    const events: AuditEvent[] = [
      { action: "user.created", entityType: "user", entityId: SYSTEM_ACTOR_ID, details: { system: true } },
    ];

    await tx.insert(patients).values([...PATIENTS]);
    for (const p of PATIENTS) events.push({ action: "patient.created", entityType: "patient", entityId: p.id });

    await tx.insert(users).values([...STAFF]);
    await tx.insert(users).values({ id: "u-pt-nair", name: "Meera Nair (patient view)", role: "patient", patientId: "p-001" });
    for (const u of [...STAFF, { id: "u-pt-nair", role: "patient" }]) {
      events.push({ action: "user.created", entityType: "user", entityId: u.id, details: { role: u.role } });
    }

    await tx.insert(admissions).values([...ADMISSIONS]);
    for (const a of ADMISSIONS) events.push({ action: "admission.created", entityType: "admission", entityId: a.id });

    // ── CF-DEMO-001: Meera Nair, current admission a-001-2 ──
    const c = DEMO_CASE_ID;
    await tx.insert(dischargeCases).values({
      id: c,
      admissionId: "a-001-2",
      status: "requested",
      requestedById: "u-doc-mehta",
      requestedAt: "2026-12-01T06:30:00Z",
      expectedDischargeAt: "2026-12-01T14:00:00Z",
      patientAccessToken: token,
    });
    events.push({
      action: "case.created",
      entityType: "case",
      entityId: c,
      caseId: c,
      details: { admissionId: "a-001-2", requestedBy: "u-doc-mehta", seeded: true },
    });

    const acts = ACTIVITY_TEMPLATE.map((t, i) => ({
      id: `${c}-act-${i + 1}`,
      caseId: c,
      kind: t.kind,
      title: t.title,
      ownerDepartment: t.dept,
      // clinical decision goes to the attending doctor by name (Q-04); others sit in the department queue
      assigneeId: t.kind === "clinical_decision" ? "u-doc-mehta" : null,
      status: t.kind === "clinical_decision" ? ("assigned" as const) : ("not_started" as const),
      sortOrder: i + 1,
      dueAt: "2026-12-01T10:30:00Z", // Q-18 [ASSUMED] 4 h from request
    }));
    await tx.insert(activities).values(acts);
    for (const a of acts) {
      events.push({
        action: a.assigneeId ? "activity.assigned" : "activity.created",
        entityType: "activity",
        entityId: a.id,
        caseId: c,
        details: { kind: a.kind, ownerDepartment: a.ownerDepartment, assigneeId: a.assigneeId },
      });
    }

    await tx.insert(clearances).values([
      { id: `${c}-clr-nursing`, caseId: c, kind: "nursing" },
      { id: `${c}-clr-financial`, caseId: c, kind: "financial" },
    ]);
    events.push(
      { action: "clearance.created", entityType: "clearance", entityId: `${c}-clr-nursing`, caseId: c },
      { action: "clearance.created", entityType: "clearance", entityId: `${c}-clr-financial`, caseId: c },
    );

    await tx.insert(charges).values(DEMO_CHARGES.map((ch) => ({ ...ch, caseId: c, recordedById: "u-bill-rao" })));
    for (const ch of DEMO_CHARGES) {
      events.push({ action: "bill.charge_recorded", entityType: "charge", entityId: ch.id, caseId: c, details: { amountMinor: ch.amountMinor } });
    }

    // Sc-H groundwork: recorded but NOT verified — must not count as paid.
    await tx.insert(payments).values({
      id: "pay-001",
      caseId: c,
      amountMinor: 500_000,
      method: "upi",
      reference: "SYN-UPI-0001",
      verificationStatus: "unverified",
      recordedById: "u-bill-rao",
    });
    events.push({ action: "payment.recorded", entityType: "payment", entityId: "pay-001", caseId: c, details: { amountMinor: 500_000, verificationStatus: "unverified" } });

    await tx.insert(insuranceStatus).values({ caseId: c, status: "none" });
    events.push({ action: "insurance.updated", entityType: "insurance", entityId: c, caseId: c, details: { status: "none" } });

    return { result: undefined, events };
  });

  return { demoCaseId: DEMO_CASE_ID, patientAccessToken: token };
}
