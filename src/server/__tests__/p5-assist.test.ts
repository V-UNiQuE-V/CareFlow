// BUILD-PLAN 5.2 / 5.3 on the server: Sc-F (AI draft saved as draft only), Sc-E (AI off → manual path), FR-08 (summary
// restates the engine), FR-07 / Sc-H (billing explanation), B-02 (AI never approves).
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { documents, documentVersions } from "../../db/schema";
import { draftDischargeSummaryWithAi, summariseForStaff } from "../assist";
import { saveDocumentDraft } from "../documents";
import { getCaseView } from "../views";
import { BILL, CASE, caseAudit, DOC, err, NURSE, ok, PATIENT, useDb } from "./helpers";

const { db } = useDb();

describe("5.2 AI discharge-summary draft (Sc-F)", () => {
  it("saves a new version as source=ai, status=draft, with its missing fields; nothing becomes official", async () => {
    const v = ok(await draftDischargeSummaryWithAi(db(), DOC, { caseId: CASE }, { mode: "fixture" })).value;
    expect(v).toMatchObject({ source: "ai", status: "draft", version: 1 });
    expect(v.missingFields).toEqual(expect.arrayContaining(["diagnoses", "discharge medications", "follow-up plan"]));
    expect(v.body).toContain("[missing]"); // no notes → nothing clinical is invented
    expect(v.body).toContain("Discharge medications");
    const [doc] = await db().select().from(documents).where(eq(documents.caseId, CASE));
    expect(doc.approvedVersionId).toBeNull();
    const view = ok(await getCaseView(db(), DOC, CASE));
    expect(view.case.eligibility.reasons.map((r) => r.requirementId)).toContain("discharge_summary_approved");
    expect(view.documents.find((d) => d.kind === "discharge_summary")?.versions[0].missingFields.length).toBeGreaterThan(0);
  });

  it("the audit row records AI mode/model but no document text", async () => {
    ok(await draftDischargeSummaryWithAi(db(), DOC, { caseId: CASE, notes: "Some note" }, { mode: "fixture" }));
    const [e] = await caseAudit(db(), "document.draft_saved");
    expect(e.details).toMatchObject({ source: "ai", aiMode: "fixture", aiModel: "claude-sonnet-5-5" });
    expect(JSON.stringify(e.details)).not.toMatch(/Meera|Some note/);
  });

  it("Sc-E: AI off → ai_unavailable, nothing written; manual drafting still works", async () => {
    const r = err(await draftDischargeSummaryWithAi(db(), DOC, { caseId: CASE }, { mode: "off" }));
    expect(r.code).toBe("ai_unavailable");
    expect(r.message).toMatch(/continue manually/i);
    expect(await db().select().from(documentVersions)).toHaveLength(0);
    ok(await saveDocumentDraft(db(), DOC, { caseId: CASE, kind: "discharge_summary", body: "Hand-written." }));
  });

  it("only doctors may request an AI draft, and the model is never called for others", async () => {
    const callModel = vi.fn();
    expect(err(await draftDischargeSummaryWithAi(db(), NURSE, { caseId: CASE }, { mode: "live", callModel })).code).toBe("forbidden");
    expect(callModel).not.toHaveBeenCalled();
  });

  it("missing fields are refused on manual versions", async () => {
    const r = await saveDocumentDraft(db(), DOC, { caseId: CASE, kind: "discharge_summary", body: "x", missingFields: ["y"] });
    expect(err(r).code).toBe("invalid_input");
  });
});

describe("5.3 staff summaries", () => {
  it("FR-08: coordination summary is a draft and the case's readiness is unchanged", async () => {
    const before = ok(await getCaseView(db(), DOC, CASE)).case;
    const s = ok(await summariseForStaff(db(), DOC, { caseId: CASE, topic: "coordination" }, { mode: "fixture" }));
    expect(s).toMatchObject({ generated: true, status: "draft", source: "fixture" });
    expect(s.text).toMatch(/not ready for checkout/);
    expect(ok(await getCaseView(db(), DOC, CASE)).case).toEqual(before);
  });

  it("FR-07 / Sc-H: billing explanation is built from real billing reads and passes the guard", async () => {
    const s = ok(await summariseForStaff(db(), BILL, { caseId: CASE, topic: "billing" }, { mode: "fixture" }));
    expect(s.text).toMatch(/outstanding|not yet verified/i);
    expect(s.text).not.toMatch(/paid|payment (was |has been )?received/i);
  });

  it("FR-06: nursing summary lists pending items", async () => {
    const s = ok(await summariseForStaff(db(), NURSE, { caseId: CASE, topic: "nursing" }, { mode: "fixture" }));
    expect(s.points.length).toBeGreaterThan(0);
  });

  it("patients cannot request staff summaries", async () => {
    expect(err(await summariseForStaff(db(), PATIENT, { caseId: CASE, topic: "coordination" }, { mode: "fixture" })).code).toBe("forbidden");
  });

  it("Sc-E: AI off → ai_unavailable", async () => {
    expect(err(await summariseForStaff(db(), DOC, { caseId: CASE, topic: "billing" }, { mode: "off" })).code).toBe("ai_unavailable");
  });
});
