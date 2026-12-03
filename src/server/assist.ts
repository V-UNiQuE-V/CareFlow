/**
 * AI assist on the server (BUILD-PLAN 5.2, 5.3). Thin glue between staff reads and src/lib/llm.
 *  - Permission and facts are read first; the model is called OUTSIDE any DB transaction.
 *  - A discharge-summary draft is saved through saveDocumentDraft as source "ai", status "draft" (Sc-F, B-04).
 *    Only a doctor's approval (documents.ts) makes it official. Nothing here approves, clears or changes status.
 *  - Staff summaries are returned, never stored.
 *  - AI unavailable → { ok:false, code:"ai_unavailable" } with a "continue manually" message (Sc-E, B-05).
 */
import { eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { admissions, dischargeCases, patients, users } from "../db/schema";
import { isLocked } from "../lib/workflow";
import {
  draftDischargeSummary,
  explainBilling,
  getLlmMode,
  summariseCoordination,
  summariseNursingPending,
  type AiResult,
  type AiUnavailable,
  type CallModel,
  type LlmMode,
} from "../lib/llm";
import { getBilling } from "./billing";
import { loadCase } from "./case-store";
import { saveDocumentDraft } from "./documents";
import { getNursingChecklist } from "./nursing";
import { failure, hasText, type ActionResult } from "./result";
import { runRead } from "./run";
import { getCaseView } from "./views";

export type AiOpts = { mode?: LlmMode; callModel?: CallModel };

const unavailable = (r: AiUnavailable): ActionResult<never> => ({ ok: false, code: "ai_unavailable", message: r.message });

function ageOn(dob: string | null, today: string): number | undefined {
  if (!dob) return undefined;
  const [y, m, d] = dob.split("-").map(Number);
  const [ty, tm, td] = today.slice(0, 10).split("-").map(Number);
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
}

// ── 5.2 Discharge-summary draft (Sc-F) ───────────────────────────────────────
export interface AiDraftInput {
  caseId: string;
  /** The doctor's own notes for this draft (diagnoses, medicines, follow-up). Optional; gaps are listed. */
  notes?: string;
}

export async function draftDischargeSummaryWithAi(db: Db, actorId: string, input: AiDraftInput, opts: AiOpts = {}) {
  const facts = await runRead(db, actorId, "document.write", undefined, async () => {
    const { snapshot } = await loadCase(db, input.caseId);
    if (isLocked(snapshot)) failure("case_locked", `Case is ${snapshot.status}; it must be reopened before changes.`);
    const [row] = await db
      .select({ p: patients, a: admissions, doctor: users.name })
      .from(dischargeCases)
      .innerJoin(admissions, eq(admissions.id, dischargeCases.admissionId))
      .innerJoin(patients, eq(patients.id, admissions.patientId))
      .leftJoin(users, eq(users.id, admissions.attendingDoctorId))
      .where(eq(dischargeCases.id, input.caseId))
      .limit(1);
    if (!row) failure("not_found", "Case not found.");
    return row!;
  });
  if (!facts.ok) return facts;
  const { p, a, doctor } = facts.data;

  const notes = hasText(input.notes) ? input.notes.split(/\n+/).map((l) => l.trim()).filter(Boolean) : [];
  const ai = await draftDischargeSummary(
    {
      caseRef: input.caseId,
      patient: { displayName: p.fullName, age: ageOn(p.dateOfBirth, new Date().toISOString()), sex: p.sex ?? undefined },
      admission: { admittedOn: a.admittedAt?.slice(0, 10), ward: a.ward ?? undefined, attendingDoctor: doctor ?? undefined },
      clinicalNotes: notes,
    },
    opts,
  );
  if (!ai.ok) return unavailable(ai);

  const body = ai.output.sections.map((s) => `${s.heading}\n${s.text}`).join("\n\n");
  return saveDocumentDraft(db, actorId, {
    caseId: input.caseId,
    kind: "discharge_summary",
    body,
    source: "ai",
    missingFields: ai.missing,
    ai: { mode: opts.mode ?? getLlmMode(), model: ai.model },
  });
}

// ── 5.3 Staff summaries (returned, never stored) ─────────────────────────────
export const SUMMARY_TOPICS = ["coordination", "nursing", "billing"] as const;
export type SummaryTopic = (typeof SUMMARY_TOPICS)[number];

export interface StaffSummary {
  topic: SummaryTopic;
  text: string;
  points: string[];
  missing: string[];
  generated: true;
  status: "draft";
  /** "fixture" = a hand-written sample response (prototype), "live" = the AI service. */
  source: "fixture" | "live";
}

function toSummary<F extends "coordination_summary" | "nursing_pending_summary" | "billing_explanation">(
  topic: SummaryTopic,
  r: AiResult<F>,
): ActionResult<StaffSummary> {
  if (!r.ok) return unavailable(r);
  const o = r.output as { summary?: string; explanation?: string; blockers?: string[]; pendingItems?: string[] };
  return {
    ok: true,
    data: {
      topic,
      text: o.summary ?? o.explanation ?? "",
      points: o.blockers ?? o.pendingItems ?? [],
      missing: r.missing,
      generated: true,
      status: "draft",
      source: r.source,
    },
  };
}

export async function summariseForStaff(
  db: Db,
  actorId: string,
  input: { caseId: string; topic: SummaryTopic },
  opts: AiOpts = {},
): Promise<ActionResult<StaffSummary>> {
  // getCaseView is staff-only and permission-checked; it also gives the engine's eligibility (AC-08.4).
  const view = await getCaseView(db, actorId, input.caseId);
  if (!view.ok) return view;
  const v = view.data;

  if (input.topic === "coordination") {
    return toSummary(
      "coordination",
      await summariseCoordination(
        {
          caseRef: v.case.id,
          caseStatus: v.case.status,
          activities: v.activities.map((x) => ({
            title: x.title,
            department: x.ownerDepartment,
            status: x.status,
            owner: x.assignee ?? undefined,
            overdue: x.overdue,
            reason: x.statusReason ?? undefined,
          })),
          readiness: {
            ready: v.case.eligibility.ready,
            reasons: v.case.eligibility.reasons.map((r) => ({ requirement: r.message, owner: r.owner })),
          },
        },
        opts,
      ),
    );
  }

  if (input.topic === "nursing") {
    const list = await getNursingChecklist(db, actorId, input.caseId);
    if (!list.ok) return list;
    const clearance = v.clearances.find((c) => c.kind === "nursing")?.status ?? "pending";
    return toSummary(
      "nursing",
      await summariseNursingPending(
        {
          caseRef: v.case.id,
          clearance,
          items: list.data.items.map((i) => ({ label: i.title, status: i.status, reason: i.reason ?? undefined })),
        },
        opts,
      ),
    );
  }

  const bill = await getBilling(db, actorId, input.caseId);
  if (!bill.ok) return bill;
  const financialClearance = v.clearances.find((c) => c.kind === "financial")?.status ?? "pending";
  return toSummary(
    "billing",
    await explainBilling(
      {
        caseRef: v.case.id,
        charges: bill.data.charges.map((c) => ({ description: c.description, amountMinor: c.amountMinor })),
        payments: bill.data.payments.map((pm) => ({ amountMinor: pm.amountMinor, status: pm.verificationStatus })),
        insuranceStatus: bill.data.insurance.status,
        outstandingMinor: bill.data.balance.outstandingMinor,
        financialClearance,
      },
      opts,
    ),
  );
}
