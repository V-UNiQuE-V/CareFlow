/**
 * Patient view (FR-09, BUILD-PLAN 5.5). Read-only; reached by the synthetic access link (Q-14 [ASSUMED]).
 *  - Stateless: every request resolves the token → the case it belongs to → that case's patient login, then checks
 *    permission with the patient's own patientId (AC-09.4). No cookie, no staff session, no write path (AC-09.3).
 *  - Shows only permitted progress (plain-language steps), the APPROVED version of each document (AC-05.4, AC-09.1)
 *    and whether the desk confirmed discharge. No drafts, no staff notes, no money, no reasons text [ASSUMED] (Q-41).
 *  - The AI explanation is built from that same approved content only, labelled, and never stored.
 */
import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "../db/client";
import { admissions, dischargeCases, documents, documentVersions, patients, users } from "../db/schema";
import { resolvePatientLink } from "../lib/auth/users";
import type { ActivityKind, ActivityStatus, CaseStatus, DocumentKind } from "../lib/workflow";
import { explainStatusToPatient, patientStatusInput, type CallModel, type LlmMode } from "../lib/llm";
import { failure, type ActionResult } from "./result";
import { runRead } from "./run";
import { loadCase } from "./case-store";

const INVALID = "This link is not valid any more. Please ask the ward desk for a new one.";

/** Patient-language steps (AC-09.2). A step is done when each of its tasks is completed or not applicable. */
export const PATIENT_STEPS: { label: string; kinds: ActivityKind[] }[] = [
  { label: "Your doctor confirms you can go home", kinds: ["clinical_decision"] },
  { label: "Your discharge summary is written and approved", kinds: ["discharge_document"] },
  { label: "Your care-at-home instructions are approved", kinds: ["patient_instructions"] },
  { label: "Nursing checks before you leave", kinds: ["nursing_checklist", "nursing_clearance"] },
  { label: "Your final bill", kinds: ["bill_preparation", "payment_reconciliation"] },
  { label: "The discharge desk confirms you can leave", kinds: ["final_checkout"] },
];

const DONE: ActivityStatus[] = ["completed", "not_applicable"];

export interface PatientView {
  caseId: string;
  patientName: string;
  status: CaseStatus;
  steps: { label: string; state: "done" | "pending" }[];
  documents: { kind: DocumentKind; title: string; body: string; approvedBy: string; approvedAt: string; aiAssisted: boolean }[];
  discharged: { at: string } | null;
}

const DOC_TITLE: Record<DocumentKind, string> = { discharge_summary: "Discharge summary", patient_instructions: "Care-at-home instructions" };

async function readByToken(db: Db, token: string) {
  const user = await resolvePatientLink(db, token);
  if (!user) return { ok: false as const, code: "not_found" as const, message: INVALID };
  const [row] = await db
    .select({ caseId: dischargeCases.id, patientId: admissions.patientId })
    .from(dischargeCases)
    .innerJoin(admissions, eq(admissions.id, dischargeCases.admissionId))
    .where(eq(dischargeCases.patientAccessToken, token))
    .limit(1);
  if (!row) return { ok: false as const, code: "not_found" as const, message: INVALID };
  return { ok: true as const, user, ...row };
}

export async function getPatientView(db: Db, token: string): Promise<ActionResult<PatientView>> {
  const who = await readByToken(db, token);
  if (!who.ok) return who;
  return runRead(db, who.user.id, "document.read_approved", { patientId: who.patientId }, async () => {
    const [{ snapshot }, [c], docs] = await Promise.all([
      loadCase(db, who.caseId),
      db
        .select({ status: dischargeCases.status, dischargedAt: dischargeCases.dischargedAt, name: patients.fullName })
        .from(dischargeCases)
        .innerJoin(admissions, eq(admissions.id, dischargeCases.admissionId))
        .innerJoin(patients, eq(patients.id, admissions.patientId))
        .where(eq(dischargeCases.id, who.caseId)),
      db.select().from(documents).where(eq(documents.caseId, who.caseId)),
    ]);
    if (!c) failure("not_found", INVALID);
    const approvedIds = docs.map((d) => d.approvedVersionId).filter((x): x is string => !!x);
    const versions = approvedIds.length
      ? await db
          .select({ v: documentVersions, by: users.name })
          .from(documentVersions)
          .leftJoin(users, eq(users.id, documentVersions.reviewedById))
          .where(and(inArray(documentVersions.id, approvedIds), eq(documentVersions.status, "approved")))
      : [];

    const steps = PATIENT_STEPS.map((s) => {
      const acts = snapshot.activities.filter((a) => s.kinds.includes(a.kind));
      return { label: s.label, state: acts.length > 0 && acts.every((a) => DONE.includes(a.status)) ? ("done" as const) : ("pending" as const) };
    });
    const official = docs.flatMap((d) => {
      const hit = versions.find((x) => x.v.id === d.approvedVersionId);
      return hit
        ? [{ kind: d.kind, title: DOC_TITLE[d.kind], body: hit.v.body, approvedBy: hit.by ?? "a doctor", approvedAt: hit.v.reviewedAt ?? hit.v.createdAt, aiAssisted: hit.v.source === "ai" }]
        : [];
    });
    return {
      caseId: who.caseId,
      patientName: c!.name,
      status: c!.status,
      steps,
      documents: official.sort((a, b) => (a.kind < b.kind ? -1 : 1)),
      discharged: c!.status === "discharged" && c!.dischargedAt ? { at: c!.dischargedAt } : null,
    };
  });
}

/** FR-09 + 5.3: a plain-language AI explanation from approved content only. Returned, never stored. */
export async function explainForPatient(
  db: Db,
  token: string,
  opts: { mode?: LlmMode; callModel?: CallModel } = {},
): Promise<ActionResult<{ message: string; source: "fixture" | "live" }>> {
  const view = await getPatientView(db, token);
  if (!view.ok) return view;
  const v = view.data;
  // patientStatusInput only accepts the approved version of each document; drafts cannot reach the model.
  const input = patientStatusInput(
    v.caseId,
    v.steps.map((s) => ({ step: s.label, state: s.state })),
    v.documents.map((d) => ({ kind: d.kind, approvedVersionId: "approved", versions: [{ id: "approved", status: "approved", body: d.body }] })),
  );
  const r = await explainStatusToPatient(input, opts);
  if (!r.ok) return { ok: false, code: "ai_unavailable", message: "A plain-language explanation is not available right now. The steps above show your progress." };
  return { ok: true, data: { message: r.output.message, source: r.source } };
}
