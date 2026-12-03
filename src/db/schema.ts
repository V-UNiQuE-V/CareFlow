/**
 * CareFlow data model (P1). Synthetic data only.
 *
 * Key separations (PRD FR-02, §7 principles):
 *  - patient (a person) ≠ admission (one hospital stay); one patient → many admissions (AC-02.1)
 *  - discharge case links to exactly one admission (AC-02.2)
 *  - "requested" ≠ "ready for checkout" ≠ "discharged" — readiness is never stored as a
 *    free flag here; the P2 workflow engine (src/lib/workflow) computes it.
 *
 * Every mutation must go through `audited()` in ./audit.ts so its audit_log row is written
 * in the same transaction (D-05, FR-12). audit_log is append-only (DB triggers, migration 0001).
 */
import { sql } from "drizzle-orm";
import { sqliteTable, text, integer, uniqueIndex, index } from "drizzle-orm/sqlite-core";

const now = () => sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`;
const createdAt = () => text("created_at").notNull().default(now());

// ── Enums (PRD §10.1–10.2, Q-05, Q-19) ─────────────────────────────────────────
export const ROLES = ["doctor", "nurse", "billing", "admin", "patient"] as const;
export type Role = (typeof ROLES)[number];

export const DEPARTMENTS = ["clinical", "nursing", "billing", "administration"] as const;
export type Department = (typeof DEPARTMENTS)[number];

export const CASE_STATUSES = [
  "draft",
  "requested",
  "in_progress",
  "on_hold",
  "ready_for_checkout",
  "discharged",
  "cancelled",
] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];

export const ACTIVITY_STATUSES = [
  "not_started",
  "assigned",
  "in_progress",
  "blocked",
  "completed",
  "rejected",
  "not_applicable",
] as const;
export type ActivityStatus = (typeof ACTIVITY_STATUSES)[number];

/** Fixed activity template, Q-03 [ASSUMED]. Order = display order. */
export const ACTIVITY_KINDS = [
  "clinical_decision",
  "discharge_document",
  "nursing_checklist",
  "nursing_clearance",
  "bill_preparation",
  "payment_reconciliation",
  "patient_instructions",
  "final_checkout",
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export const CLEARANCE_KINDS = ["nursing", "financial"] as const;
export const CLEARANCE_STATUSES = ["pending", "granted", "revoked", "not_applicable"] as const;

export const DOCUMENT_KINDS = ["discharge_summary", "patient_instructions"] as const;
export const DOCUMENT_STATUSES = ["draft", "approved", "rejected", "superseded"] as const;
export const DOCUMENT_SOURCES = ["manual", "ai"] as const;

export const PAYMENT_STATUSES = ["unverified", "verified", "rejected"] as const;
export const INSURANCE_STATUSES = ["none", "pending", "approved", "denied"] as const;

// ── Users & roles (FR-01, D-04) ────────────────────────────────────────────────
export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  role: text("role", { enum: ROLES }).notNull(),
  department: text("department", { enum: DEPARTMENTS }),
  /** Only for role=patient: the patient record this login may see (AC-09.4). */
  patientId: text("patient_id").references(() => patients.id),
  /** AC-01.2: inactive users cannot sign in or act. */
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  /** Non-human actor (seed script). Can never sign in or be granted permissions. */
  isSystem: integer("is_system", { mode: "boolean" }).notNull().default(false),
  createdAt: createdAt(),
});

// ── Patient vs admission (FR-02) ───────────────────────────────────────────────
export const patients = sqliteTable(
  "patients",
  {
    id: text("id").primaryKey(),
    /** Synthetic medical record number. */
    mrn: text("mrn").notNull(),
    fullName: text("full_name").notNull(),
    /** ISO date; nullable so incomplete records can exist and be flagged (AC-02.3). */
    dateOfBirth: text("date_of_birth"),
    sex: text("sex"),
    phone: text("phone"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("patients_mrn_uq").on(t.mrn), index("patients_name_dob_ix").on(t.fullName, t.dateOfBirth)],
);

export const admissions = sqliteTable(
  "admissions",
  {
    id: text("id").primaryKey(),
    patientId: text("patient_id")
      .notNull()
      .references(() => patients.id),
    admissionNo: text("admission_no").notNull(),
    admittedAt: text("admitted_at").notNull(),
    ward: text("ward"),
    bed: text("bed"),
    attendingDoctorId: text("attending_doctor_id").references(() => users.id),
    /** "active" admissions can get a discharge request (Q-01). */
    status: text("status", { enum: ["active", "discharged", "cancelled"] }).notNull().default("active"),
    dischargedAt: text("discharged_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("admissions_no_uq").on(t.admissionNo), index("admissions_patient_ix").on(t.patientId)],
);

// ── Discharge case (FR-03) ─────────────────────────────────────────────────────
export const dischargeCases = sqliteTable(
  "discharge_cases",
  {
    /** Public case ID, format CF-… (AC-03.1). */
    id: text("id").primaryKey(),
    /** AC-02.2: exactly one admission per case. "One open case per admission" is a P2 engine rule. */
    admissionId: text("admission_id")
      .notNull()
      .references(() => admissions.id),
    status: text("status", { enum: CASE_STATUSES }).notNull().default("requested"),
    statusReason: text("status_reason"),
    requestedById: text("requested_by_id")
      .notNull()
      .references(() => users.id),
    requestedAt: text("requested_at").notNull().default(now()),
    expectedDischargeAt: text("expected_discharge_at"),
    /** Set only by final checkout (FR-11); readiness is computed, not stored. */
    dischargedById: text("discharged_by_id").references(() => users.id),
    dischargedAt: text("discharged_at"),
    /** Q-14 [ASSUMED]: unguessable synthetic access link for the patient view. */
    patientAccessToken: text("patient_access_token").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("cases_admission_ix").on(t.admissionId),
    uniqueIndex("cases_access_token_uq").on(t.patientAccessToken),
  ],
);

// ── Activities (FR-04) ─────────────────────────────────────────────────────────
export const activities = sqliteTable(
  "activities",
  {
    id: text("id").primaryKey(),
    caseId: text("case_id")
      .notNull()
      .references(() => dischargeCases.id),
    kind: text("kind", { enum: ACTIVITY_KINDS }).notNull(),
    title: text("title").notNull(),
    /** Q-04: owned by a department queue; named person optional. */
    ownerDepartment: text("owner_department", { enum: DEPARTMENTS }).notNull(),
    assigneeId: text("assignee_id").references(() => users.id),
    status: text("status", { enum: ACTIVITY_STATUSES }).notNull().default("not_started"),
    /** Required for blocked / rejected / not_applicable (AC-04.3, enforced in P2 engine). */
    statusReason: text("status_reason"),
    mandatory: integer("mandatory", { mode: "boolean" }).notNull().default(true),
    sortOrder: integer("sort_order").notNull(),
    dueAt: text("due_at"),
    completedById: text("completed_by_id").references(() => users.id),
    completedAt: text("completed_at"),
    updatedAt: text("updated_at").notNull().default(now()),
  },
  (t) => [uniqueIndex("activities_case_kind_uq").on(t.caseId, t.kind), index("activities_assignee_ix").on(t.assigneeId)],
);

// ── Clearances (FR-06, FR-07) ──────────────────────────────────────────────────
export const clearances = sqliteTable(
  "clearances",
  {
    id: text("id").primaryKey(),
    caseId: text("case_id")
      .notNull()
      .references(() => dischargeCases.id),
    kind: text("kind", { enum: CLEARANCE_KINDS }).notNull(),
    status: text("status", { enum: CLEARANCE_STATUSES }).notNull().default("pending"),
    reason: text("reason"),
    decidedById: text("decided_by_id").references(() => users.id),
    decidedAt: text("decided_at"),
  },
  (t) => [uniqueIndex("clearances_case_kind_uq").on(t.caseId, t.kind)],
);

// ── Documents + immutable versions (FR-05) ─────────────────────────────────────
export const documents = sqliteTable(
  "documents",
  {
    id: text("id").primaryKey(),
    caseId: text("case_id")
      .notNull()
      .references(() => dischargeCases.id),
    kind: text("kind", { enum: DOCUMENT_KINDS }).notNull(),
    /** Points at the approved version, if any. Only that one is official (AC-05.4). */
    approvedVersionId: text("approved_version_id"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("documents_case_kind_uq").on(t.caseId, t.kind)],
);

export const documentVersions = sqliteTable(
  "document_versions",
  {
    id: text("id").primaryKey(),
    documentId: text("document_id")
      .notNull()
      .references(() => documents.id),
    version: integer("version").notNull(),
    body: text("body").notNull(),
    /** AC-05.2: AI text is visibly distinguishable. source=ai can never be approved without a doctor. */
    source: text("source", { enum: DOCUMENT_SOURCES }).notNull(),
    status: text("status", { enum: DOCUMENT_STATUSES }).notNull().default("draft"),
    /** Sc-F / AC-05.5: what an AI draft could not fill in. Always [] for manual versions. */
    missingFields: text("missing_fields", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    authorId: text("author_id")
      .notNull()
      .references(() => users.id),
    reviewedById: text("reviewed_by_id").references(() => users.id),
    reviewedAt: text("reviewed_at"),
    reviewNote: text("review_note"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("doc_versions_doc_ver_uq").on(t.documentId, t.version)],
);

// ── Billing (FR-07) ────────────────────────────────────────────────────────────
/** Amounts in minor units (paise) as integers — no floating-point money. */
export const charges = sqliteTable("charges", {
  id: text("id").primaryKey(),
  caseId: text("case_id")
    .notNull()
    .references(() => dischargeCases.id),
  description: text("description").notNull(),
  amountMinor: integer("amount_minor").notNull(),
  recordedById: text("recorded_by_id")
    .notNull()
    .references(() => users.id),
  createdAt: createdAt(),
});

export const payments = sqliteTable("payments", {
  id: text("id").primaryKey(),
  caseId: text("case_id")
    .notNull()
    .references(() => dischargeCases.id),
  amountMinor: integer("amount_minor").notNull(),
  method: text("method").notNull(),
  reference: text("reference"),
  /** AC-07.2 / Sc-H: only "verified" payments count toward paid totals. */
  verificationStatus: text("verification_status", { enum: PAYMENT_STATUSES }).notNull().default("unverified"),
  recordedById: text("recorded_by_id")
    .notNull()
    .references(() => users.id),
  verifiedById: text("verified_by_id").references(() => users.id),
  verifiedAt: text("verified_at"),
  createdAt: createdAt(),
});

/** Q-21 [ASSUMED]: billing may record adjustments with a reason; no approval flow. */
export const adjustments = sqliteTable("adjustments", {
  id: text("id").primaryKey(),
  caseId: text("case_id")
    .notNull()
    .references(() => dischargeCases.id),
  amountMinor: integer("amount_minor").notNull(),
  reason: text("reason").notNull(),
  recordedById: text("recorded_by_id")
    .notNull()
    .references(() => users.id),
  createdAt: createdAt(),
});

/** AC-07.3: insurance status is separate from payment and never counts as paid (Q-07). */
export const insuranceStatus = sqliteTable("insurance_status", {
  caseId: text("case_id")
    .primaryKey()
    .references(() => dischargeCases.id),
  status: text("status", { enum: INSURANCE_STATUSES }).notNull().default("none"),
  payer: text("payer"),
  note: text("note"),
  updatedAt: text("updated_at").notNull().default(now()),
});

// ── Audit log (FR-12, D-05) — append-only ──────────────────────────────────────
export const auditLog = sqliteTable(
  "audit_log",
  {
    seq: integer("seq").primaryKey({ autoIncrement: true }),
    at: text("at").notNull().default(now()),
    /** AC-01.1: every action has an identifiable actor. */
    actorId: text("actor_id")
      .notNull()
      .references(() => users.id),
    actorRole: text("actor_role", { enum: ROLES }).notNull(),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    /** Case this event belongs to, for per-case history (AC-12.3). */
    caseId: text("case_id"),
    /** JSON: before/after values and reason. */
    details: text("details", { mode: "json" }).$type<Record<string, unknown>>(),
  },
  (t) => [index("audit_case_ix").on(t.caseId, t.seq), index("audit_entity_ix").on(t.entityType, t.entityId)],
);

export type User = typeof users.$inferSelect;
export type Patient = typeof patients.$inferSelect;
export type Admission = typeof admissions.$inferSelect;
export type DischargeCase = typeof dischargeCases.$inferSelect;
export type Activity = typeof activities.$inferSelect;
export type AuditEntry = typeof auditLog.$inferSelect;
