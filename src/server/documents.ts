/**
 * Doctor documents (FR-05, BUILD-PLAN 4.1, Scenarios D, F).
 *  - Every save is a new immutable version (AC-05.3). Older open drafts become `superseded`.
 *  - Only a doctor approves (`document.approve`; `instructions.approve` for patient instructions). AI never does (B-01..B-04).
 *  - Only the approved version is official (AC-05.4); approving a newer one supersedes it.
 *  - Approval completes the mirror activity (`discharge_document` / `patient_instructions`); a draft starts it.
 */
import { and, desc, eq, inArray } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { Db, Tx } from "../db/client";
import { documents, documentVersions, DOCUMENT_KINDS, DOCUMENT_SOURCES } from "../db/schema";
import { isLocked, type ActivityKind, type DocumentKind } from "../lib/workflow";
import { drive } from "./activity-sync";
import { failure, hasText } from "./result";
import { runCaseAction, runRead } from "./run";

export type DocumentSource = (typeof DOCUMENT_SOURCES)[number];
export type DocumentVersion = typeof documentVersions.$inferSelect;

const MIRROR: Record<DocumentKind, ActivityKind> = {
  discharge_summary: "discharge_document",
  patient_instructions: "patient_instructions",
};
const APPROVE_ACTION = { discharge_summary: "document.approve", patient_instructions: "instructions.approve" } as const;

function assertKind(kind: unknown): asserts kind is DocumentKind {
  if (!DOCUMENT_KINDS.includes(kind as DocumentKind)) failure("invalid_input", `Unknown document kind ${String(kind)}.`);
}

async function documentRow(tx: Tx, caseId: string, kind: DocumentKind) {
  const [d] = await tx.select().from(documents).where(and(eq(documents.caseId, caseId), eq(documents.kind, kind))).limit(1);
  return d;
}

async function versionOf(tx: Tx, caseId: string, versionId: string) {
  const [row] = await tx
    .select({ v: documentVersions, d: documents })
    .from(documentVersions)
    .innerJoin(documents, eq(documents.id, documentVersions.documentId))
    .where(and(eq(documentVersions.id, versionId), eq(documents.caseId, caseId)))
    .limit(1);
  if (!row) failure("not_found", "That document version was not found on this case.");
  return row!;
}

export interface SaveDraftInput {
  caseId: string;
  kind: DocumentKind;
  body: string;
  /** "ai" only when the text came from the P5 drafting assist; it stays a draft like any other (B-04). */
  source?: DocumentSource;
  /** AI drafts only (Sc-F, AC-05.5): facts the draft could not fill in. */
  missingFields?: string[];
  /** AI drafts only: which mode/model produced it, for the audit trail. Never the prompt or patient text. */
  ai?: { mode: string; model: string };
}

/** Write or revise a document: always a new draft version. */
export function saveDocumentDraft(db: Db, actorId: string, input: SaveDraftInput) {
  return runCaseAction(db, actorId, input.caseId, async ({ tx, loaded, require }) => {
    assertKind(input.kind);
    require("document.write");
    if (isLocked(loaded.snapshot)) failure("case_locked", `Case is ${loaded.snapshot.status}; it must be reopened before changes.`);
    if (!hasText(input.body)) failure("invalid_input", "The document is empty.");
    const source = input.source ?? "manual";
    if (!DOCUMENT_SOURCES.includes(source)) failure("invalid_input", `Unknown source ${source}.`);
    if (source !== "ai" && (input.missingFields?.length || input.ai)) failure("invalid_input", "Only AI drafts carry missing fields.");
    const missingFields = source === "ai" ? (input.missingFields ?? []).filter(hasText).map((m) => m.trim()) : [];

    let doc = await documentRow(tx, input.caseId, input.kind);
    const events = [];
    if (!doc) {
      doc = { id: randomUUID(), caseId: input.caseId, kind: input.kind, approvedVersionId: null, createdAt: new Date().toISOString() };
      await tx.insert(documents).values({ id: doc.id, caseId: doc.caseId, kind: doc.kind });
      events.push({ action: "document.created", entityType: "document", entityId: doc.id, caseId: input.caseId, details: { kind: input.kind } });
    }
    const [last] = await tx
      .select({ version: documentVersions.version })
      .from(documentVersions)
      .where(eq(documentVersions.documentId, doc.id))
      .orderBy(desc(documentVersions.version))
      .limit(1);
    const superseded = await tx
      .update(documentVersions)
      .set({ status: "superseded" })
      .where(and(eq(documentVersions.documentId, doc.id), eq(documentVersions.status, "draft")))
      .returning({ id: documentVersions.id });

    const version: DocumentVersion = {
      id: randomUUID(),
      documentId: doc.id,
      version: (last?.version ?? 0) + 1,
      body: input.body,
      source,
      status: "draft",
      missingFields,
      authorId: actorId,
      reviewedById: null,
      reviewedAt: null,
      reviewNote: null,
      createdAt: new Date().toISOString(),
    };
    await tx.insert(documentVersions).values(version);
    events.push({
      action: "document.draft_saved",
      entityType: "document_version",
      entityId: version.id,
      caseId: input.caseId,
      // No document text in the audit log: history says who/what/when, the version row holds the content.
      details: {
        kind: input.kind,
        version: version.version,
        source,
        supersededVersionIds: superseded.map((r) => r.id),
        ...(source === "ai" ? { missingCount: missingFields.length, ...(input.ai ? { aiMode: input.ai.mode, aiModel: input.ai.model } : {}) } : {}),
      },
    });

    const step = drive(loaded.snapshot, MIRROR[input.kind], "in_progress", actorId);
    return { value: version, snapshot: step.snapshot, events: [...events, ...step.events], reload: true };
  });
}

/** Doctor approves a draft. It becomes the only official version (AC-05.4). */
export function approveDocumentVersion(db: Db, actorId: string, input: { caseId: string; versionId: string; note?: string }) {
  return runCaseAction(db, actorId, input.caseId, async ({ tx, loaded, require }) => {
    const { v, d } = await versionOf(tx, input.caseId, input.versionId);
    require(APPROVE_ACTION[d.kind]);
    if (isLocked(loaded.snapshot)) failure("case_locked", `Case is ${loaded.snapshot.status}; it must be reopened before changes.`);
    if (v.status !== "draft") failure("invalid_transition", `Version ${v.version} is ${v.status}; only a current draft can be approved.`);

    const now = new Date().toISOString();
    const note = hasText(input.note) ? input.note.trim() : null;
    if (d.approvedVersionId) {
      await tx.update(documentVersions).set({ status: "superseded" }).where(eq(documentVersions.id, d.approvedVersionId));
    }
    await tx.update(documentVersions).set({ status: "approved", reviewedById: actorId, reviewedAt: now, reviewNote: note }).where(eq(documentVersions.id, v.id));
    await tx.update(documents).set({ approvedVersionId: v.id }).where(eq(documents.id, d.id));

    const events = [
      {
        action: "document.approved",
        entityType: "document_version",
        entityId: v.id,
        caseId: input.caseId,
        details: { kind: d.kind, version: v.version, source: v.source, previousApprovedVersionId: d.approvedVersionId, ...(note ? { note } : {}) },
      },
    ];
    const step = drive(loaded.snapshot, MIRROR[d.kind], "completed", actorId);
    return { value: { ...v, status: "approved" as const, reviewedById: actorId, reviewedAt: now, reviewNote: note }, snapshot: step.snapshot, events: [...events, ...step.events], reload: true };
  });
}

/** Doctor rejects a draft with a reason. The official version (if any) is unchanged. */
export function rejectDocumentVersion(db: Db, actorId: string, input: { caseId: string; versionId: string; reason: string }) {
  return runCaseAction(db, actorId, input.caseId, async ({ tx, loaded, require }) => {
    const { v, d } = await versionOf(tx, input.caseId, input.versionId);
    require("document.reject");
    if (isLocked(loaded.snapshot)) failure("case_locked", `Case is ${loaded.snapshot.status}; it must be reopened before changes.`);
    if (v.status !== "draft") failure("invalid_transition", `Version ${v.version} is ${v.status}; only a current draft can be rejected.`);
    if (!hasText(input.reason)) failure("reason_required", "A reason is required to reject a draft.");

    const now = new Date().toISOString();
    const reason = input.reason.trim();
    await tx.update(documentVersions).set({ status: "rejected", reviewedById: actorId, reviewedAt: now, reviewNote: reason }).where(eq(documentVersions.id, v.id));
    return {
      value: { ...v, status: "rejected" as const, reviewedById: actorId, reviewedAt: now, reviewNote: reason },
      events: [{ action: "document.rejected", entityType: "document_version", entityId: v.id, caseId: input.caseId, details: { kind: d.kind, version: v.version, source: v.source, authorId: v.authorId, reason } }],
      reload: true,
    };
  });
}

export interface CaseDocument {
  kind: DocumentKind;
  documentId: string;
  approvedVersionId: string | null;
  /** Newest first. Staff see drafts; patients only ever get the approved version (P5, AC-05.4). */
  versions: DocumentVersion[];
}

/** All versions of a case's documents, for staff. */
export function listCaseDocuments(db: Db, actorId: string, caseId: string) {
  return runRead(db, actorId, "case.read", undefined, async (actor) => {
    if (actor.role === "patient") failure("forbidden", "Draft documents are staff-only.");
    const docs = await db.select().from(documents).where(eq(documents.caseId, caseId));
    const versions = docs.length
      ? await db.select().from(documentVersions).where(inArray(documentVersions.documentId, docs.map((d) => d.id))).orderBy(desc(documentVersions.version))
      : [];
    return docs.map<CaseDocument>((d) => ({
      kind: d.kind,
      documentId: d.id,
      approvedVersionId: d.approvedVersionId,
      versions: versions.filter((v) => v.documentId === d.id),
    }));
  });
}
