/**
 * Nursing discharge checklist (FR-06, Q-16). Pure: no DB.
 *
 * Q-16 [ASSUMED]: 6 generic synthetic items, labelled "demo checklist — not hospital-approved". PRD §13.2 says the
 * real list must come from the hospital, so it is data here, never hard-wired into the engine.
 *
 * Storage: there is no checklist_item table yet (DATA-MODEL "planned"). Each item change is an append-only audit
 * event (entityType "checklist_item", entityId `${caseId}:${key}`); the current state is the latest event per item.
 * That keeps every earlier value in history for free (AC-06.4).
 */
export const CHECKLIST_LABEL = "Demo checklist — not hospital-approved";

export const NURSING_CHECKLIST = [
  { key: "iv_line_removed", title: "IV line / cannula removed" },
  { key: "vitals_recorded", title: "Discharge vitals recorded" },
  { key: "medicines_explained", title: "Discharge medicines explained to patient" },
  { key: "belongings_returned", title: "Patient belongings returned" },
  { key: "instructions_explained", title: "Discharge instructions explained" },
  { key: "follow_up_explained", title: "Follow-up appointment explained" },
] as const;

export type ChecklistKey = (typeof NURSING_CHECKLIST)[number]["key"];
/** AC-06.2: completed, not applicable (reason), or cannot complete (reason). `pending` = nothing recorded yet. */
export const ITEM_STATUSES = ["pending", "completed", "not_applicable", "cannot_complete"] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];
export type SettableItemStatus = Exclude<ItemStatus, "pending">;

export const CHECKLIST_ENTITY = "checklist_item";
export const itemEntityId = (caseId: string, key: ChecklistKey) => `${caseId}:${key}`;
export const ITEM_ACTION: Record<SettableItemStatus, string> = {
  completed: "nursing_item.completed",
  not_applicable: "nursing_item.marked_not_applicable",
  cannot_complete: "nursing_item.cannot_complete",
};

export interface ChecklistItem {
  key: ChecklistKey;
  title: string;
  status: ItemStatus;
  reason: string | null;
  updatedById: string | null;
  updatedAt: string | null;
}

/** Minimal audit row shape (structurally compatible with audit_log rows). */
export interface ItemEvent {
  seq: number;
  at: string;
  actorId: string;
  entityId: string;
  details: unknown;
}

export function isChecklistKey(k: unknown): k is ChecklistKey {
  return NURSING_CHECKLIST.some((i) => i.key === k);
}

/** Fold item events (any order) into the current checklist. */
export function checklistState(caseId: string, events: ItemEvent[]): ChecklistItem[] {
  const sorted = [...events].sort((a, b) => a.seq - b.seq);
  return NURSING_CHECKLIST.map(({ key, title }) => {
    const last = sorted.filter((e) => e.entityId === itemEntityId(caseId, key)).at(-1);
    const d = (last?.details ?? {}) as { to?: ItemStatus; reason?: string };
    return {
      key,
      title,
      status: d.to ?? "pending",
      reason: d.reason ?? null,
      updatedById: last?.actorId ?? null,
      updatedAt: last?.at ?? null,
    };
  });
}

export interface ChecklistSummary {
  /** Every item completed or N/A: the nursing checklist activity can complete. */
  closed: boolean;
  pending: ChecklistKey[];
  cannotComplete: ChecklistItem[];
}

export function summarize(items: ChecklistItem[]): ChecklistSummary {
  return {
    closed: items.every((i) => i.status === "completed" || i.status === "not_applicable"),
    pending: items.filter((i) => i.status === "pending").map((i) => i.key),
    cannotComplete: items.filter((i) => i.status === "cannot_complete"),
  };
}

/** Plain reason for the activity's `blocked` status, built from the items that cannot be completed. */
export function blockReason(s: ChecklistSummary): string {
  return s.cannotComplete.map((i) => `${i.title}: ${i.reason ?? "cannot be completed"}`).join("; ");
}
