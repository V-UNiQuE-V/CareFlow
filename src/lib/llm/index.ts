/**
 * CareFlow AI layer (P5.1–5.3). Drafts and summaries only; it never approves, clears, signs, verifies payment
 * or discharges (PRD §9, B-01…B-04). Readiness is decided only in src/lib/workflow; this module does not import it.
 */
import { generate, type AiResult, type CallModel } from "./client";
import type {
  BillingExplanationInput,
  CoordinationSummaryInput,
  DischargeSummaryInput,
  NursingPendingInput,
  PatientStatusInput,
} from "./schemas";
import type { LlmMode } from "./mode";

export { generate, FEATURE_MODEL } from "./client";
export type { AiResult, AiDraft, AiUnavailable, AiUnavailableReason, CallModel } from "./client";
export { aiAvailability, getLlmMode, getProvider, hasApiKey, LLM_MODES, PROVIDERS, type LlmMode, type Provider } from "./mode";
export { AI_FEATURES, type AiFeature, type FeatureInput, type FeatureOutput } from "./schemas";

type Opts = { mode?: LlmMode; callModel?: CallModel };

/** Sc-F / FR-05: discharge-summary DRAFT. Persist only as document_versions(source="ai", status="draft"). */
export const draftDischargeSummary = (i: DischargeSummaryInput, o?: Opts): Promise<AiResult<"discharge_summary_draft">> =>
  generate("discharge_summary_draft", i, o);

/** FR-06: what nursing work is still pending. */
export const summariseNursingPending = (i: NursingPendingInput, o?: Opts): Promise<AiResult<"nursing_pending_summary">> =>
  generate("nursing_pending_summary", i, o);

/** FR-07: plain explanation of charges / verified payments / outstanding / insurance. */
export const explainBilling = (i: BillingExplanationInput, o?: Opts): Promise<AiResult<"billing_explanation">> =>
  generate("billing_explanation", i, o);

/** FR-09: patient-friendly status. Build the input with `patientStatusInput()` so only approved text is sent. */
export const explainStatusToPatient = (i: PatientStatusInput, o?: Opts): Promise<AiResult<"patient_status">> =>
  generate("patient_status", i, o);

/** FR-08: coordinator summary. `readiness` must come from checkoutEligibility() (the engine), not from AI. */
export const summariseCoordination = (i: CoordinationSummaryInput, o?: Opts): Promise<AiResult<"coordination_summary">> =>
  generate("coordination_summary", i, o);

type DocWithVersions = {
  kind: "discharge_summary" | "patient_instructions";
  approvedVersionId: string | null;
  versions: { id: string; status: string; body: string }[];
};

/**
 * FR-09 / AC-05.4: the ONLY way patient text reaches the model. Takes the document's approved version
 * (approvedVersionId AND status "approved"); drafts, rejected and superseded text are dropped.
 */
export function patientStatusInput(
  caseRef: string,
  progress: PatientStatusInput["progress"],
  documents: DocWithVersions[],
): PatientStatusInput {
  const approvedDocuments = documents.flatMap((d) => {
    const v = d.versions.find((x) => x.id === d.approvedVersionId && x.status === "approved");
    return v ? [{ kind: d.kind, text: v.body }] : [];
  });
  return { caseRef, progress, approvedDocuments };
}
