// FR-09 patient view (AC-09.1 approved only, AC-09.3 read-only, AC-09.4 own case only), Q-14 access link, B-04.
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { dischargeCases } from "../../db/schema";
import { approveDocumentVersion, saveDocumentDraft } from "../documents";
import { explainForPatient, getPatientView } from "../patient";
import * as patientModule from "../patient";
import { CASE, DOC, ok, useDb } from "./helpers";

const { db } = useDb();

async function token() {
  const [c] = await db().select({ t: dischargeCases.patientAccessToken }).from(dischargeCases).where(eq(dischargeCases.id, CASE));
  return c.t;
}

describe("FR-09 patient view", () => {
  it("a valid link shows the patient's own case with plain-language steps", async () => {
    const v = ok(await getPatientView(db(), await token()));
    expect(v.caseId).toBe(CASE);
    expect(v.patientName).toBe("Meera Nair");
    expect(v.steps).toHaveLength(6);
    expect(v.steps.every((s) => s.state === "pending")).toBe(true);
    expect(v.documents).toEqual([]);
  });

  it("unknown, short or empty tokens are refused with one plain message (no leakage)", async () => {
    for (const t of ["", "short", "x".repeat(32)]) {
      const r = await getPatientView(db(), t);
      expect(r).toMatchObject({ ok: false, code: "not_found" });
    }
  });

  it("AC-09.1 / AC-05.4: drafts never show; only the approved version does, with its approver", async () => {
    await saveDocumentDraft(db(), DOC, { caseId: CASE, kind: "discharge_summary", body: "DRAFT TEXT ONLY" });
    expect(ok(await getPatientView(db(), await token())).documents).toEqual([]);

    const v2 = ok(await saveDocumentDraft(db(), DOC, { caseId: CASE, kind: "discharge_summary", body: "Approved text." })).value;
    ok(await approveDocumentVersion(db(), DOC, { caseId: CASE, versionId: v2.id }));
    await saveDocumentDraft(db(), DOC, { caseId: CASE, kind: "discharge_summary", body: "NEWER DRAFT" });

    const v = ok(await getPatientView(db(), await token()));
    expect(v.documents).toHaveLength(1);
    expect(v.documents[0]).toMatchObject({ body: "Approved text.", approvedBy: "Dr. Kavya Mehta (demo)", aiAssisted: false });
    expect(JSON.stringify(v)).not.toMatch(/DRAFT TEXT ONLY|NEWER DRAFT/);
    expect(v.steps.find((s) => s.label.includes("discharge summary"))?.state).toBe("done");
  });

  it("AC-09.3: the patient module exposes reads only", () => {
    expect(Object.keys(patientModule).sort()).toEqual(["PATIENT_STEPS", "explainForPatient", "getPatientView"]);
  });

  it("AI explanation uses approved content only and is a labelled draft; off → unavailable", async () => {
    const callModel = vi.fn(async (req: { user: string }) => {
      expect(req.user).not.toContain("SECRET DRAFT");
      return { parsed: { message: "Your discharge is being prepared.", missing: [] }, stopReason: "end_turn", model: "claude-haiku-5-5" };
    });
    await saveDocumentDraft(db(), DOC, { caseId: CASE, kind: "patient_instructions", body: "SECRET DRAFT" });
    const r = ok(await explainForPatient(db(), await token(), { mode: "live", callModel }));
    expect(r.message).toMatch(/being prepared/);
    expect(callModel).toHaveBeenCalledOnce();
    expect(await explainForPatient(db(), await token(), { mode: "off" })).toMatchObject({ ok: false, code: "ai_unavailable" });
  });

  it("an invalid link never reaches the AI", async () => {
    const callModel = vi.fn();
    expect(await explainForPatient(db(), "nope-nope-nope-nope", { mode: "live", callModel })).toMatchObject({ ok: false, code: "not_found" });
    expect(callModel).not.toHaveBeenCalled();
  });
});
