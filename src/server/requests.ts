/**
 * Patient / admission lookup and the new discharge request (FR-02, FR-03, BUILD-PLAN 3.1).
 *  - Lookup is staff only (`patient.read`). Duplicate / incomplete flags are shown, never merged (AC-02.3).
 *  - Only a doctor creates a request (`case.create`, Q-02). A request never discharges: it starts at `requested`
 *    (AC-03.4) with the policy's activity template (Q-03), both clearances pending and no insurance.
 *  - Q-01 [ASSUMED]: the admission must exist, be active, and have no other open discharge case (AC-03.5).
 *  - Case id `CF-<year>-<nnnn>`, unique (AC-03.1). Initiator + time are on the row and the audit event (AC-03.2).
 *  - Q-04 [ASSUMED]: the clinical decision is assigned to the attending doctor (or the requester if none);
 *    every other task waits in its department's queue. Q-18 [ASSUMED]: tasks are due 4 h after the request.
 */
import { randomBytes } from "node:crypto";
import { and, eq, inArray, like, notInArray, or } from "drizzle-orm";
import type { AuditEvent } from "../db/audit";
import type { Db } from "../db/client";
import { missingFields, patientFlags, type PatientFlag } from "../db/queries/patients";
import { activities, admissions, clearances, dischargeCases, insuranceStatus, patients, users } from "../db/schema";
import { findUser } from "../lib/auth/users";
import { activityTitle, DEFAULT_POLICY, instantiateActivities, type CaseStatus } from "../lib/workflow";
import { failure, hasText } from "./result";
import { runAudited, runRead } from "./run";

const CLOSED: CaseStatus[] = ["discharged", "cancelled"];
export const DUE_HOURS = 4;

export interface AdmissionHit {
  id: string;
  admissionNo: string;
  admittedAt: string;
  ward: string | null;
  bed: string | null;
  status: "active" | "discharged" | "cancelled";
  attendingDoctor: string | null;
  /** The open discharge case on this admission, if any (Q-01: at most one). */
  openCase: { id: string; status: CaseStatus } | null;
}

export interface PatientHit {
  id: string;
  mrn: string;
  name: string;
  dateOfBirth: string | null;
  sex: string | null;
  flags: PatientFlag[];
  missing: string[];
  admissions: AdmissionHit[];
}

/** Find patients by name, MRN or admission number. Empty query → active admissions (the ward list). */
export function searchPatients(db: Db, actorId: string, query: string) {
  return runRead(db, actorId, "patient.read", undefined, async (actor) => {
    if (actor.role === "patient") failure("forbidden", "Patient lookup is staff-only.");
    const q = (query ?? "").trim().slice(0, 80);
    let ids: string[];
    if (q) {
      const pat = `%${q.replace(/[%_]/g, "")}%`;
      const [byPatient, byAdmission] = await Promise.all([
        db.select({ id: patients.id }).from(patients).where(or(like(patients.fullName, pat), like(patients.mrn, pat))),
        db.select({ id: admissions.patientId }).from(admissions).where(like(admissions.admissionNo, pat)),
      ]);
      ids = [...new Set([...byPatient, ...byAdmission].map((r) => r.id))];
    } else {
      ids = [...new Set((await db.select({ id: admissions.patientId }).from(admissions).where(eq(admissions.status, "active"))).map((r) => r.id))];
    }
    if (!ids.length) return [] as PatientHit[];
    const [pts, adms, flags, names] = await Promise.all([
      db.select().from(patients).where(inArray(patients.id, ids)),
      db.select().from(admissions).where(inArray(admissions.patientId, ids)),
      patientFlags(db),
      db.select({ id: users.id, name: users.name }).from(users),
    ]);
    const open = adms.length
      ? await db
          .select({ id: dischargeCases.id, status: dischargeCases.status, admissionId: dischargeCases.admissionId })
          .from(dischargeCases)
          .where(and(inArray(dischargeCases.admissionId, adms.map((a) => a.id)), notInArray(dischargeCases.status, CLOSED)))
      : [];
    const nameOf = new Map(names.map((n) => [n.id, n.name]));
    return pts
      .map<PatientHit>((p) => ({
        id: p.id,
        mrn: p.mrn,
        name: p.fullName,
        dateOfBirth: p.dateOfBirth,
        sex: p.sex,
        flags: flags.get(p.id) ?? [],
        missing: missingFields(p).map(String),
        admissions: adms
          .filter((a) => a.patientId === p.id)
          .sort((a, b) => b.admittedAt.localeCompare(a.admittedAt))
          .map((a) => {
            const c = open.find((x) => x.admissionId === a.id);
            return {
              id: a.id,
              admissionNo: a.admissionNo,
              admittedAt: a.admittedAt,
              ward: a.ward,
              bed: a.bed,
              status: a.status,
              attendingDoctor: a.attendingDoctorId ? (nameOf.get(a.attendingDoctorId) ?? null) : null,
              openCase: c ? { id: c.id, status: c.status } : null,
            };
          }),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  });
}

export interface CreateRequestInput {
  admissionId: string;
  /** ISO time the doctor expects the patient to leave. Optional. */
  expectedDischargeAt?: string | null;
}

/** Doctor starts a discharge request for an admission (FR-03). Returns the new case id. */
export function createDischargeRequest(db: Db, actorId: string, input: CreateRequestInput) {
  return runAudited(db, actorId, "case.create", async (tx) => {
    const [adm] = await tx.select().from(admissions).where(eq(admissions.id, String(input.admissionId ?? ""))).limit(1);
    if (!adm) failure("not_found", "That admission was not found.");
    if (adm!.status !== "active") failure("not_allowed", `Admission ${adm!.admissionNo} is ${adm!.status}; only a current admission can be discharged.`);
    const [existing] = await tx
      .select({ id: dischargeCases.id })
      .from(dischargeCases)
      .where(and(eq(dischargeCases.admissionId, adm!.id), notInArray(dischargeCases.status, CLOSED)))
      .limit(1);
    if (existing) failure("conflict", `Admission ${adm!.admissionNo} already has an open discharge request, ${existing.id}.`);

    let expected: string | null = null;
    if (hasText(input.expectedDischargeAt)) {
      const t = Date.parse(input.expectedDischargeAt);
      if (Number.isNaN(t)) failure("invalid_input", "The expected discharge time is not a valid date and time.");
      expected = new Date(t).toISOString();
    }

    const now = new Date();
    const year = now.getUTCFullYear();
    const sameYear = await tx.select({ id: dischargeCases.id }).from(dischargeCases).where(like(dischargeCases.id, `CF-${year}-%`));
    const next = Math.max(0, ...sameYear.map((r) => Number(r.id.split("-")[2]) || 0)) + 1;
    const caseId = `CF-${year}-${String(next).padStart(4, "0")}`;
    const requestedAt = now.toISOString();
    const dueAt = new Date(now.getTime() + DUE_HOURS * 3600_000).toISOString();

    const attending = adm!.attendingDoctorId ? await findUser(tx, adm!.attendingDoctorId) : undefined;
    const decisionOwner = attending && attending.active && attending.role === "doctor" ? attending.id : actorId;

    await tx.insert(dischargeCases).values({
      id: caseId,
      admissionId: adm!.id,
      status: "requested",
      requestedById: actorId,
      requestedAt,
      expectedDischargeAt: expected,
      patientAccessToken: randomBytes(24).toString("base64url"),
    });
    const events: AuditEvent[] = [
      { action: "case.created", entityType: "case", entityId: caseId, caseId, details: { admissionId: adm!.id, requestedBy: actorId } },
    ];

    const acts = instantiateActivities(caseId).map((a, i) => {
      const isDecision = a.kind === "clinical_decision";
      return {
        id: a.id,
        caseId,
        kind: a.kind,
        title: activityTitle(DEFAULT_POLICY, a.kind),
        ownerDepartment: a.ownerDepartment,
        assigneeId: isDecision ? decisionOwner : null,
        status: isDecision ? ("assigned" as const) : ("not_started" as const),
        mandatory: a.mandatory,
        sortOrder: i + 1,
        dueAt,
      };
    });
    await tx.insert(activities).values(acts);
    for (const a of acts) {
      events.push({
        action: a.assigneeId ? "activity.assigned" : "activity.created",
        entityType: "activity",
        entityId: a.id,
        caseId,
        details: { kind: a.kind, ownerDepartment: a.ownerDepartment, assigneeId: a.assigneeId },
      });
    }
    await tx.insert(clearances).values([
      { id: `${caseId}-clr-nursing`, caseId, kind: "nursing" },
      { id: `${caseId}-clr-financial`, caseId, kind: "financial" },
    ]);
    await tx.insert(insuranceStatus).values({ caseId, status: "none" });
    events.push(
      { action: "clearance.created", entityType: "clearance", entityId: `${caseId}-clr-nursing`, caseId },
      { action: "clearance.created", entityType: "clearance", entityId: `${caseId}-clr-financial`, caseId },
    );
    return { result: { caseId, status: "requested" as const }, events };
  });
}
