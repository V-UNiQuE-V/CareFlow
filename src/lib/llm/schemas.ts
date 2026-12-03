/**
 * Input and output shapes for every AI feature (P5.2, P5.3).
 * Inputs are plain read-only data the caller already holds; the LLM layer never queries the DB.
 * Outputs are validated with zod whatever their source (live, recorded or hand-written fixture).
 */
import { z } from "zod";

const caseRef = z.string().min(1).max(40);
const text = z.string().max(4000);

// ── Feature ids ──────────────────────────────────────────────────────────────
export const AI_FEATURES = [
  "discharge_summary_draft",
  "nursing_pending_summary",
  "billing_explanation",
  "patient_status",
  "coordination_summary",
] as const;
export type AiFeature = (typeof AI_FEATURES)[number];

// ── Inputs ───────────────────────────────────────────────────────────────────
/** FR-05 / Sc-F: only facts the requesting doctor can access (AC-05.1). Optional = may be missing. */
export const DischargeSummaryInput = z.object({
  caseRef,
  patient: z.object({ displayName: z.string().optional(), age: z.number().int().optional(), sex: z.string().optional() }),
  admission: z.object({
    admittedOn: z.string().optional(),
    ward: z.string().optional(),
    attendingDoctor: z.string().optional(),
  }),
  diagnoses: z.array(text).default([]),
  procedures: z.array(text).default([]),
  medications: z
    .array(z.object({ name: z.string(), dose: z.string().optional(), frequency: z.string().optional() }))
    .default([]),
  followUp: z.string().optional(),
  clinicalNotes: z.array(text).default([]),
});
export type DischargeSummaryInput = z.input<typeof DischargeSummaryInput>;

/** FR-06: nursing checklist state as recorded. */
export const NursingPendingInput = z.object({
  caseRef,
  clearance: z.enum(["pending", "granted", "revoked", "not_applicable"]),
  items: z.array(
    z.object({
      label: z.string(),
      status: z.enum(["pending", "completed", "not_applicable", "cannot_complete"]),
      reason: z.string().optional(),
    }),
  ),
});
export type NursingPendingInput = z.input<typeof NursingPendingInput>;

/** FR-07: amounts in minor units (paise), computed by the caller. Only `verified` payments count as paid (AC-07.2). */
export const BillingExplanationInput = z.object({
  caseRef,
  charges: z.array(z.object({ description: z.string(), amountMinor: z.number().int() })),
  payments: z.array(z.object({ amountMinor: z.number().int(), status: z.enum(["unverified", "verified", "rejected"]) })),
  insuranceStatus: z.enum(["none", "pending", "approved", "denied"]),
  outstandingMinor: z.number().int(),
  financialClearance: z.enum(["pending", "granted", "revoked", "not_applicable"]),
});
export type BillingExplanationInput = z.input<typeof BillingExplanationInput>;

/** FR-09: only permitted progress + APPROVED document text. Build with `patientStatusInput()`. */
export const PatientStatusInput = z.object({
  caseRef,
  progress: z.array(z.object({ step: z.string(), state: z.enum(["done", "pending"]) })),
  approvedDocuments: z.array(z.object({ kind: z.enum(["discharge_summary", "patient_instructions"]), text })),
});
export type PatientStatusInput = z.input<typeof PatientStatusInput>;

/** FR-08: readiness comes from the deterministic engine; the AI only restates it (AC-08.4, B-03). */
export const CoordinationSummaryInput = z.object({
  caseRef,
  caseStatus: z.string(),
  activities: z.array(
    z.object({
      title: z.string(),
      department: z.string(),
      status: z.string(),
      owner: z.string().optional(),
      overdue: z.boolean().optional(),
      reason: z.string().optional(),
    }),
  ),
  readiness: z.object({
    ready: z.boolean(),
    reasons: z.array(z.object({ requirement: z.string(), owner: z.string() })),
  }),
});
export type CoordinationSummaryInput = z.input<typeof CoordinationSummaryInput>;

// ── Outputs (what the model must return) ─────────────────────────────────────
const missing = z.array(z.string().max(300)).max(40);

export const DischargeSummaryOutput = z.object({
  sections: z.array(z.object({ heading: z.string().max(120), text: z.string().max(3000) })).max(12),
  missing,
});
export const NursingPendingOutput = z.object({
  summary: z.string().max(1200),
  pendingItems: z.array(z.string().max(300)).max(40),
  missing,
});
export const BillingExplanationOutput = z.object({ explanation: z.string().max(1500), missing });
export const PatientStatusOutput = z.object({ message: z.string().max(1500), missing });
export const CoordinationSummaryOutput = z.object({
  summary: z.string().max(1500),
  blockers: z.array(z.string().max(300)).max(40),
  missing,
});

export const FEATURE_SCHEMAS = {
  discharge_summary_draft: { input: DischargeSummaryInput, output: DischargeSummaryOutput },
  nursing_pending_summary: { input: NursingPendingInput, output: NursingPendingOutput },
  billing_explanation: { input: BillingExplanationInput, output: BillingExplanationOutput },
  patient_status: { input: PatientStatusInput, output: PatientStatusOutput },
  coordination_summary: { input: CoordinationSummaryInput, output: CoordinationSummaryOutput },
} as const;

export type FeatureInput<F extends AiFeature> = z.input<(typeof FEATURE_SCHEMAS)[F]["input"]>;
export type FeatureOutput<F extends AiFeature> = z.infer<(typeof FEATURE_SCHEMAS)[F]["output"]>;
