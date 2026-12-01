/**
 * One status vocabulary for the whole app (PRD §12 "consistent and understandable"; §10.1, §10.2 names).
 * Every status has its own icon AND its own words; tone is a third, redundant signal (AC-08.2, B-07).
 */
import type { ItemStatus } from "../../lib/nursing/checklist";
import type { ActivityStatus, CaseStatus, PaymentStatus } from "../../lib/workflow";
import type { IconName } from "./icons";

export type Tone = "done" | "attention" | "blocked" | "neutral" | "accent";
export interface StatusMeta {
  label: string;
  icon: IconName;
  tone: Tone;
}

export const ACTIVITY_STATUS: Record<ActivityStatus, StatusMeta> = {
  not_started: { label: "Not started", icon: "circle-dashed", tone: "neutral" },
  assigned: { label: "Assigned", icon: "user-check", tone: "neutral" },
  in_progress: { label: "In progress", icon: "circle-half", tone: "attention" },
  blocked: { label: "Blocked", icon: "octagon-alert", tone: "blocked" },
  completed: { label: "Completed", icon: "circle-check", tone: "done" },
  rejected: { label: "Rejected", icon: "circle-x", tone: "blocked" },
  not_applicable: { label: "Not applicable", icon: "circle-slash", tone: "neutral" },
};

export const CASE_STATUS: Record<CaseStatus, StatusMeta> = {
  draft: { label: "Draft", icon: "pencil-line", tone: "neutral" },
  requested: { label: "Requested", icon: "inbox", tone: "neutral" },
  in_progress: { label: "In progress", icon: "circle-half", tone: "attention" },
  on_hold: { label: "On hold", icon: "octagon-pause", tone: "blocked" },
  ready_for_checkout: { label: "Ready for checkout", icon: "door-open", tone: "done" },
  discharged: { label: "Discharged", icon: "house", tone: "neutral" },
  cancelled: { label: "Cancelled", icon: "circle-x", tone: "neutral" },
};

export const OVERDUE: StatusMeta = { label: "Overdue", icon: "clock-alert", tone: "blocked" };

/** Nursing checklist items (AC-06.2). */
export const ITEM_STATUS: Record<ItemStatus, StatusMeta> = {
  pending: { label: "Not recorded", icon: "circle-dashed", tone: "neutral" },
  completed: { label: "Done", icon: "circle-check", tone: "done" },
  not_applicable: { label: "Not applicable", icon: "circle-slash", tone: "neutral" },
  cannot_complete: { label: "Cannot complete", icon: "octagon-alert", tone: "blocked" },
};

/** Payments (AC-07.2, Sc-H): unverified money is never shown as received. */
export const PAYMENT_STATUS: Record<PaymentStatus, StatusMeta> = {
  unverified: { label: "Not verified", icon: "hourglass", tone: "attention" },
  verified: { label: "Verified", icon: "badge-check", tone: "done" },
  rejected: { label: "Rejected", icon: "circle-x", tone: "blocked" },
};

/** Patient record flags (AC-02.3): advisory, never merged automatically. */
export const PATIENT_FLAG: Record<"possible_duplicate" | "incomplete", StatusMeta> = {
  possible_duplicate: { label: "Possible duplicate", icon: "copy", tone: "attention" },
  incomplete: { label: "Incomplete record", icon: "circle-alert", tone: "attention" },
};
