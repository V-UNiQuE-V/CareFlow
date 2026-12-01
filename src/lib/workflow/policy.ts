/**
 * Default hospital policy, as data. Change the hospital's rules here, not in engine code.
 * Entries are [ASSUMED] defaults unless a PRD-SOURCE section is cited (Q-27…Q-31 resolved from the PRD, 1 Dec):
 *  - template: Q-03 (8 activities, same for every case), Q-04 (department owns), Q-06 (N/A authority)
 *  - requirements: Q-08 (PRD §10.4 example mandatory set)
 */
import type { ActivityKind, Department, Requirement, WorkflowPolicy } from "./types";

export const DEFAULT_POLICY: WorkflowPolicy = {
  template: [
    { kind: "clinical_decision", title: "Clinical discharge decision", ownerDepartment: "clinical", mandatory: true, naPolicy: "never" },
    { kind: "discharge_document", title: "Discharge summary", ownerDepartment: "clinical", mandatory: true, naPolicy: "never" },
    { kind: "nursing_checklist", title: "Nursing discharge checklist", ownerDepartment: "nursing", mandatory: true, naPolicy: "owner" },
    { kind: "nursing_clearance", title: "Nursing clearance", ownerDepartment: "nursing", mandatory: true, naPolicy: "admin" },
    { kind: "bill_preparation", title: "Final bill preparation", ownerDepartment: "billing", mandatory: true, naPolicy: "owner" },
    { kind: "payment_reconciliation", title: "Payment reconciliation", ownerDepartment: "billing", mandatory: true, naPolicy: "owner" },
    { kind: "patient_instructions", title: "Patient discharge instructions", ownerDepartment: "clinical", mandatory: true, naPolicy: "owner" },
    { kind: "final_checkout", title: "Final checkout", ownerDepartment: "administration", mandatory: true, naPolicy: "never" },
  ],
  requirements: [
    {
      id: "clinical_decision",
      missingMessage: "Clinical discharge decision not recorded",
      owner: "clinical",
      check: { type: "activity_done", activity: "clinical_decision" },
    },
    {
      id: "discharge_summary_approved",
      missingMessage: "Discharge summary not approved by a doctor",
      owner: "clinical",
      check: { type: "document_approved", document: "discharge_summary" },
    },
    {
      id: "nursing_clearance",
      missingMessage: "Nursing clearance missing",
      owner: "nursing",
      check: { type: "clearance_granted", clearance: "nursing", acceptNotApplicable: true, orActivityNotApplicable: "nursing_clearance" },
    },
    {
      id: "financial_clearance",
      missingMessage: "Financial clearance missing",
      owner: "billing",
      check: { type: "clearance_granted", clearance: "financial", acceptNotApplicable: true, requireSettledBalance: true },
    },
    {
      id: "patient_instructions_approved",
      missingMessage: "Patient instructions not approved by a doctor",
      owner: "clinical",
      check: { type: "document_approved", document: "patient_instructions", orActivityNotApplicable: "patient_instructions" },
    },
    // "No blocked or rejected activity" is an engine invariant (eligibility.ts HOLD_STATUSES), not policy.
    {
      // Activities that mirror a record (documents, clearances) are judged by the record above, not twice.
      // final_checkout is completed by the discharge confirmation itself.
      id: "mandatory_activities_closed",
      missingMessage: "is still open",
      owner: "administration",
      check: {
        type: "mandatory_activities_closed",
        except: ["clinical_decision", "discharge_document", "nursing_clearance", "patient_instructions", "final_checkout"],
      },
    },
  ] satisfies Requirement[],
};

export const DEPARTMENT_LABEL: Record<Department, string> = {
  clinical: "Clinical",
  nursing: "Nursing",
  billing: "Billing",
  administration: "Administration",
};

export function activityTitle(policy: WorkflowPolicy, kind: ActivityKind): string {
  return policy.template.find((t) => t.kind === kind)?.title ?? kind;
}
