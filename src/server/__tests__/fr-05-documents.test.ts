// FR-05 doctor documents · Scenario D (unauthorized approval) · Scenario F (AI-assisted draft stays draft).
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { documents, documentVersions } from "../../db/schema";
import { approveDocumentVersion, listCaseDocuments, rejectDocumentVersion, saveDocumentDraft } from "../documents";
import { activity, ADMIN, CASE, caseAudit, DOC, DOC2, err, NURSE, ok, useDb } from "./helpers";

const { db } = useDb();

const draft = (body = "Synthetic discharge summary text.", source: "manual" | "ai" = "manual", actor = DOC, kind: "discharge_summary" | "patient_instructions" = "discharge_summary") =>
  saveDocumentDraft(db(), actor, { caseId: CASE, kind, body, source });

describe("FR-05 drafts and versions (AC-05.3)", () => {
  it("each save is a new immutable version; the older draft is superseded; the activity starts", async () => {
    const v1 = ok(await draft("v1 text")).value;
    const v2 = ok(await draft("v2 text")).value;
    expect([v1.version, v2.version]).toEqual([1, 2]);
    const rows = await db().select().from(documentVersions);
    expect(rows.find((r) => r.id === v1.id)).toMatchObject({ status: "superseded", body: "v1 text" });
    expect(rows.find((r) => r.id === v2.id)).toMatchObject({ status: "draft", body: "v2 text", authorId: DOC });
    expect((await activity(db(), "discharge_document")).status).toBe("in_progress");
    // History has who/what/when but not the document text.
    const saved = await caseAudit(db(), "document.draft_saved");
    expect(saved).toHaveLength(2);
    expect(JSON.stringify(saved)).not.toContain("v2 text");
  });

  it("an empty draft is refused and nothing is written", async () => {
    expect(err(await draft("   ")).code).toBe("invalid_input");
    expect(await db().select().from(documents)).toHaveLength(0);
  });

  it("only doctors write documents", async () => {
    expect(err(await draft("x", "manual", NURSE)).code).toBe("forbidden");
  });
});

describe("FR-05 approval (AC-05.4) and Scenario D", () => {
  it("doctor approval makes the version official, completes the activity, and is audited", async () => {
    const v = ok(await draft()).value;
    const out = ok(await approveDocumentVersion(db(), DOC2, { caseId: CASE, versionId: v.id }));
    expect(out.value).toMatchObject({ status: "approved", reviewedById: DOC2 });
    const [doc] = await db().select().from(documents);
    expect(doc.approvedVersionId).toBe(v.id);
    expect((await activity(db(), "discharge_document")).status).toBe("completed");
    expect(out.case.eligibility.reasons.map((r) => r.requirementId)).not.toContain("discharge_summary_approved");
    const [ev] = await caseAudit(db(), "document.approved");
    expect(ev).toMatchObject({ actorId: DOC2, actorRole: "doctor", entityId: v.id });
  });

  it("Sc-D: a nurse or admin cannot approve; the refusal is shown plainly and logged; nothing changes", async () => {
    const v = ok(await draft()).value;
    for (const who of [NURSE, ADMIN]) {
      const r = err(await approveDocumentVersion(db(), who, { caseId: CASE, versionId: v.id }));
      expect(r.code).toBe("forbidden");
      expect(r.message).toMatch(/not allowed/);
    }
    const [row] = await db().select().from(documentVersions).where(eq(documentVersions.id, v.id));
    expect(row.status).toBe("draft");
    const denied = await caseAudit(db(), "permission.denied");
    expect(denied.map((d) => d.actorId)).toEqual([NURSE, ADMIN]);
    expect(denied[0].details).toMatchObject({ attempted: "document.approve" });
  });

  it("Sc-F: an AI-assisted draft is marked ai and is not official until a doctor approves it", async () => {
    const v = ok(await draft("AI-assisted text. missing: follow-up date", "ai")).value;
    expect(v).toMatchObject({ source: "ai", status: "draft" });
    const [doc] = await db().select().from(documents);
    expect(doc.approvedVersionId).toBeNull();
    const listed = ok(await listCaseDocuments(db(), NURSE, CASE));
    expect(listed[0].versions[0].source).toBe("ai");
    ok(await approveDocumentVersion(db(), DOC, { caseId: CASE, versionId: v.id }));
    const [after] = await db().select().from(documents);
    expect(after.approvedVersionId).toBe(v.id);
  });

  it("approving a newer version supersedes the old official one; a superseded version cannot be approved", async () => {
    const v1 = ok(await draft("one")).value;
    ok(await approveDocumentVersion(db(), DOC, { caseId: CASE, versionId: v1.id }));
    const v2 = ok(await draft("two")).value;
    // Until v2 is approved, v1 stays official.
    expect((await db().select().from(documents))[0].approvedVersionId).toBe(v1.id);
    ok(await approveDocumentVersion(db(), DOC, { caseId: CASE, versionId: v2.id }));
    const rows = await db().select().from(documentVersions);
    expect(rows.find((r) => r.id === v1.id)!.status).toBe("superseded");
    expect(err(await approveDocumentVersion(db(), DOC, { caseId: CASE, versionId: v1.id })).code).toBe("invalid_transition");
  });

  it("patient instructions need instructions.approve (doctor) and complete their own activity", async () => {
    const v = ok(await draft("Synthetic instructions", "manual", DOC, "patient_instructions")).value;
    expect(err(await approveDocumentVersion(db(), NURSE, { caseId: CASE, versionId: v.id })).code).toBe("forbidden");
    ok(await approveDocumentVersion(db(), DOC, { caseId: CASE, versionId: v.id }));
    expect((await activity(db(), "patient_instructions")).status).toBe("completed");
  });
});

describe("FR-05 rejection", () => {
  it("needs a reason, leaves the official version alone, and records the reviewer", async () => {
    const v = ok(await draft()).value;
    expect(err(await rejectDocumentVersion(db(), DOC2, { caseId: CASE, versionId: v.id, reason: " " })).code).toBe("reason_required");
    const out = ok(await rejectDocumentVersion(db(), DOC2, { caseId: CASE, versionId: v.id, reason: "Wrong follow-up interval" }));
    expect(out.value).toMatchObject({ status: "rejected", reviewedById: DOC2, reviewNote: "Wrong follow-up interval" });
    expect((await db().select().from(documents))[0].approvedVersionId).toBeNull();
    expect(err(await approveDocumentVersion(db(), DOC, { caseId: CASE, versionId: v.id })).code).toBe("invalid_transition");
  });

  it("a version id from another case is not found", async () => {
    expect(err(await approveDocumentVersion(db(), DOC, { caseId: CASE, versionId: "nope" })).code).toBe("not_found");
  });
});
