/**
 * Staff read actions for P3b screens: the case view (FR-08) and the role dashboard (FR-13).
 * Framework-free core like the other src/server modules: permission → load → shape. Nothing here decides
 * readiness; status comes from the DB (written by the engine) and eligibility from checkoutEligibility().
 *
 * Deny by default: an unknown, deactivated or system actor fails the case.read check in runRead, and a
 * patient fails it too because no patient resource is named. The patient view is P5 and has its own read.
 * Identity is checked before the case is loaded, so ids cannot be probed without signing in.
 */
import { asc, desc, eq, inArray } from "drizzle-orm";
import type { Db, Queryable } from "../db/client";
import { admissions, clearances, dischargeCases, documents, documentVersions, patients, payments, users } from "../db/schema";
import { balance, checkoutEligibility, type Department } from "../lib/workflow";
import { loadCase } from "./case-store";
import { failure } from "./result";
import { runRead } from "./run";
import { buildDashboard, DOC_TITLE, isOverdue } from "./view-model";
import type { ActionResult, CaseView, Dashboard, Person } from "./view-types";

type Names = Map<string, string>;

async function nameMap(q: Queryable): Promise<Names> {
  const rows = await q.select({ id: users.id, name: users.name }).from(users);
  return new Map(rows.map((r) => [r.id, r.name]));
}

const stamp = (names: Names, by: string | null, at: string | null) => (by && at ? { by: names.get(by) ?? by, at } : null);

/** Builds one case view from the DB. Throws ActionFailure("not_found") for an unknown id. */
export async function loadCaseView(q: Queryable, caseId: string, now: string, names?: Names): Promise<CaseView> {
  // Independent reads run together: against a remote database every sequential query costs a network round trip.
  const [loaded, nm, docRows, payRows, clrRows] = await Promise.all([
    loadCase(q, caseId),
    names ?? nameMap(q),
    q.select().from(documents).where(eq(documents.caseId, caseId)),
    q.select().from(payments).where(eq(payments.caseId, caseId)).orderBy(asc(payments.createdAt)),
    q.select().from(clearances).where(eq(clearances.caseId, caseId)),
  ]);
  names = nm;
  const s = loaded.snapshot;
  const row = loaded.row;

  const [[adm], versionRows] = await Promise.all([
    q
      .select({
        admissionNo: admissions.admissionNo,
        ward: admissions.ward,
        bed: admissions.bed,
        attendingDoctorId: admissions.attendingDoctorId,
        name: patients.fullName,
        mrn: patients.mrn,
      })
      .from(admissions)
      .innerJoin(patients, eq(patients.id, admissions.patientId))
      .where(eq(admissions.id, row.admissionId))
      .limit(1),
    docRows.length
      ? q
          .select()
          .from(documentVersions)
          .where(
            inArray(
              documentVersions.documentId,
              docRows.map((d) => d.id),
            ),
          )
          .orderBy(desc(documentVersions.version))
      : Promise.resolve([] as (typeof documentVersions.$inferSelect)[]),
  ]);

  const discharged = stamp(names, row.dischargedById, row.dischargedAt);
  const b = balance(s);
  return {
    case: { id: s.id, status: s.status, statusReason: s.statusReason, eligibility: checkoutEligibility(s) },
    patient: {
      name: adm?.name ?? "Unknown patient",
      mrn: adm?.mrn ?? "",
      ward: adm?.ward ?? "",
      bed: adm?.bed ?? "",
      admissionNo: adm?.admissionNo ?? "",
      attendingDoctor: adm?.attendingDoctorId ? (names.get(adm.attendingDoctorId) ?? adm.attendingDoctorId) : "Not recorded",
    },
    requested: { by: names.get(row.requestedById) ?? row.requestedById, at: row.requestedAt },
    expectedDischargeAt: row.expectedDischargeAt,
    discharged,
    activities: loaded.activityRows.map((a) => ({
      id: a.id,
      kind: a.kind,
      title: a.title,
      ownerDepartment: a.ownerDepartment,
      assignee: a.assigneeId ? (names.get(a.assigneeId) ?? a.assigneeId) : null,
      assigneeId: a.assigneeId,
      status: a.status,
      statusReason: a.statusReason,
      dueAt: a.dueAt,
      overdue: isOverdue(a.dueAt, a.status, now),
      updatedAt: a.updatedAt,
      completed: a.kind === "final_checkout" && discharged ? discharged : a.status === "completed" ? stamp(names, a.completedById, a.completedAt) : null,
    })),
    documents: docRows.map((d) => ({
      kind: d.kind,
      title: DOC_TITLE[d.kind],
      approvedVersionId: d.approvedVersionId,
      versions: versionRows
        .filter((v) => v.documentId === d.id)
        .map((v) => ({
          id: v.id,
          versionNo: v.version,
          status: v.status,
          source: v.source,
          author: names.get(v.authorId) ?? v.authorId,
          createdAt: v.createdAt,
          decided: v.status === "approved" || v.status === "rejected" ? stamp(names, v.reviewedById, v.reviewedAt) : null,
          missingFields: v.missingFields ?? [],
        })),
    })),
    clearances: clrRows.map((c) => ({
      kind: c.kind,
      status: c.status,
      decided: c.status === "granted" ? stamp(names, c.decidedById, c.decidedAt) : null,
      reason: c.reason,
    })),
    money: {
      chargesMinor: b.chargesMinor,
      adjustmentsMinor: b.adjustmentsMinor,
      verifiedPaidMinor: b.verifiedPaidMinor,
      unverifiedMinor: b.unverifiedMinor,
      outstandingMinor: b.outstandingMinor,
      payments: payRows.map((p) => ({ amountMinor: p.amountMinor, method: p.method, status: p.verificationStatus, recordedAt: p.createdAt })),
    },
  };
}

/** Staff only: the reader must belong to a department. Patients read their own case in P5. */
function staffPerson(actor: { id: string; name: string; role: Person["role"]; department: Department | null }): Person & { department: Department } {
  if (actor.role === "patient" || !actor.department) failure("forbidden", "This page is for hospital staff.");
  return { id: actor.id, name: actor.name, role: actor.role, department: actor.department! };
}

export function getCaseView(db: Db, actorId: string, caseId: string, now = new Date().toISOString()): Promise<ActionResult<CaseView>> {
  return runRead(db, actorId, "case.read", undefined, async (actor) => {
    staffPerson(actor);
    return loadCaseView(db, caseId, now);
  });
}

export function getDashboard(db: Db, actorId: string, now = new Date().toISOString()): Promise<ActionResult<Dashboard>> {
  return runRead(db, actorId, "case.read", undefined, async (actor) => {
    const viewer = staffPerson(actor);
    const names = await nameMap(db);
    const ids = await db.select({ id: dischargeCases.id }).from(dischargeCases).orderBy(asc(dischargeCases.requestedAt));
    const views = await Promise.all(ids.map((c) => loadCaseView(db, c.id, now, names)));
    return buildDashboard(views, viewer, now);
  });
}

/** Staff id → display name, for "recorded by" / "verified by" columns on the P4 screens. Staff only. */
export function getStaffNames(db: Db, actorId: string): Promise<ActionResult<Record<string, string>>> {
  return runRead(db, actorId, "case.read", undefined, async (actor) => {
    if (actor.role === "patient") failure("forbidden", "Staff names are staff-only.");
    return Object.fromEntries(await nameMap(db));
  });
}

export interface StaffMember {
  id: string;
  name: string;
  role: "doctor" | "nurse" | "billing" | "admin";
  department: Department;
}

/** Active staff, for the admin's assign / reassign picker (FR-04). Staff only. */
export function listStaff(db: Db, actorId: string): Promise<ActionResult<StaffMember[]>> {
  return runRead(db, actorId, "case.read", undefined, async (actor) => {
    if (actor.role === "patient") failure("forbidden", "The staff list is staff-only.");
    const rows = await db.select({ id: users.id, name: users.name, role: users.role, active: users.active, isSystem: users.isSystem }).from(users);
    const dept = { doctor: "clinical", nurse: "nursing", billing: "billing", admin: "administration" } as const;
    return rows
      .filter((u) => u.active && !u.isSystem && u.role !== "patient")
      .map((u) => ({ id: u.id, name: u.name, role: u.role as StaffMember["role"], department: dept[u.role as StaffMember["role"]] }))
      .sort((a, b) => a.name.localeCompare(b.name));
  });
}
