/**
 * Case history (FR-12, BUILD-PLAN 3.4). Reads the append-only audit log for one case, newest first, and words
 * each row plainly: who, what, which item, when (AC-12.2). Staff only (AC-12.3); the patient view is P5.
 * The log never holds document text (documents.ts), so nothing clinical leaks through here.
 */
import { desc, eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { activities, auditLog, dischargeCases, users } from "../db/schema";
import { NURSING_CHECKLIST } from "../lib/nursing/checklist";
import { DEPARTMENT_LABEL, formatInr, type Department } from "../lib/workflow";
import { failure } from "./result";
import { runRead } from "./run";
import { DOC_TITLE } from "./view-model";

export interface HistoryEntry {
  seq: number;
  at: string;
  actor: string;
  /** Plain sentence, e.g. "Marked Nursing clearance not applicable". */
  what: string;
  /** Reason or note given with the change, if any. */
  reason: string | null;
  /** Grouping for the filter: case, task, document, nursing, billing, access. */
  area: "case" | "task" | "document" | "nursing" | "billing" | "access";
}

type Details = Record<string, unknown> | null | undefined;
const str = (v: unknown) => (typeof v === "string" ? v : null);
const words = (s: unknown) => String(s ?? "").replace(/_/g, " ");
const money = (v: unknown) => (typeof v === "number" ? formatInr(v) : "");
const ACT_TITLE: Record<string, string> = {
  clinical_decision: "Clinical discharge decision",
  discharge_document: "Discharge summary",
  nursing_checklist: "Nursing discharge checklist",
  nursing_clearance: "Nursing clearance",
  bill_preparation: "Final bill preparation",
  payment_reconciliation: "Payment reconciliation",
  patient_instructions: "Patient discharge instructions",
  final_checkout: "Final checkout",
};
/** Activity ids are `<case>:<kind>` (new cases) or `<case>-act-<n>` (seed); the title comes from the row map. */
type Titles = Map<string, string>;

/** Pure: one audit row → one plain line. Unknown actions fall back to their own name, never hidden. */
export function describe(row: { action: string; entityType: string; entityId: string; details: Details }, titles: Titles, names: Map<string, string>): Pick<HistoryEntry, "what" | "reason" | "area"> {
  const d = (row.details ?? {}) as Record<string, unknown>;
  const reason = str(d.reason) ?? str(d.note);
  const task = titles.get(row.entityId) ?? ACT_TITLE[str(d.kind) ?? ""] ?? "a task";
  const person = (id: unknown) => (typeof id === "string" ? (names.get(id) ?? id) : "nobody");
  const doc = DOC_TITLE[(str(d.kind) ?? "discharge_summary") as keyof typeof DOC_TITLE] ?? "Document";
  const item = NURSING_CHECKLIST.find((i) => i.key === d.item)?.title ?? words(d.item);
  const t = (what: string, area: HistoryEntry["area"]) => ({ what, reason, area });

  switch (row.action) {
    case "case.created":
      return t("Discharge request created", "case");
    case "case.requested":
      return t("Discharge requested", "case");
    case "case.status_changed":
      return t(`Case moved from ${words(d.from)} to ${words(d.to)}${d.by === "engine" ? " (workflow engine)" : ""}`, "case");
    case "case.discharged":
      return t("Discharge confirmed; case locked", "case");
    case "case.reopened":
      return t("Discharged case reopened", "case");
    case "case.cancelled":
      return t("Discharge request cancelled", "case");
    case "activity.created":
      return t(`${task} added to the ${DEPARTMENT_LABEL[d.ownerDepartment as Department] ?? words(d.ownerDepartment)} queue`, "task");
    case "activity.assigned":
      return t(`${task} assigned to ${person(d.assigneeTo ?? d.assigneeId)}`, "task");
    case "activity.reassigned":
      return t(`${task} reassigned from ${person(d.assigneeFrom)} to ${person(d.assigneeTo)}`, "task");
    case "activity.started":
      return t(`${task} started`, "task");
    case "activity.completed":
      return t(`${task} completed`, "task");
    case "activity.blocked":
      return t(`${task} blocked`, "task");
    case "activity.unblocked":
      return t(`${task} unblocked`, "task");
    case "activity.rejected":
      return t(`${task} rejected`, "task");
    case "activity.rework_started":
      return t(`${task} reworked after rejection`, "task");
    case "activity.reopened_for_correction":
      return t(`${task} reopened for correction`, "task");
    case "activity.marked_not_applicable":
      return t(`${task} marked not applicable`, "task");
    case "document.created":
      return t(`${doc} started`, "document");
    case "document.draft_saved":
      return t(`${doc} version ${d.version ?? "?"} saved as a draft${d.source === "ai" ? " (AI draft)" : ""}`, "document");
    case "document.approved":
      return t(`${doc} version ${d.version ?? "?"} approved as official`, "document");
    case "document.rejected":
      return t(`${doc} version ${d.version ?? "?"} rejected`, "document");
    case "nursing_item.completed":
      return t(`Checklist: ${item} done`, "nursing");
    case "nursing_item.marked_not_applicable":
      return t(`Checklist: ${item} not applicable`, "nursing");
    case "nursing_item.cannot_complete":
      return t(`Checklist: ${item} cannot be completed`, "nursing");
    case "nursing_item.corrected":
      return t(`Checklist: ${item} corrected from ${words(d.from)} to ${words(d.to)}`, "nursing");
    case "clearance.created":
      return t(`${row.entityId.includes("financial") ? "Financial" : "Nursing"} clearance opened`, row.entityId.includes("financial") ? "billing" : "nursing");
    case "clearance.nursing_granted":
      return t("Nursing clearance submitted", "nursing");
    case "clearance.nursing_revoked":
      return t("Nursing clearance revoked", "nursing");
    case "clearance.nursing_not_applicable":
      return t("Nursing clearance marked not applicable", "nursing");
    case "clearance.financial_granted":
      return t("Financial clearance granted", "billing");
    case "clearance.financial_revoked":
      return t("Financial clearance revoked", "billing");
    case "clearance.financial_not_applicable":
      return t("Financial clearance marked not applicable", "billing");
    case "bill.charge_recorded":
      return t(`Charge recorded: ${str(d.description) ?? "item"}, ${money(d.amountMinor)}`, "billing");
    case "bill.adjustment_recorded":
      return t(`Adjustment recorded: ${money(d.amountMinor)} off`, "billing");
    case "payment.recorded":
      return t(`Payment of ${money(d.amountMinor)} recorded${d.method ? ` by ${d.method === "upi" ? "UPI" : words(d.method)}` : ""}, not verified`, "billing");
    case "payment.verified":
      return t(`Payment of ${money(d.amountMinor)} verified`, "billing");
    case "payment.rejected":
      return t(`Payment of ${money(d.amountMinor)} rejected`, "billing");
    case "insurance.updated":
      return t(`Insurance status set to ${words(d.to ?? d.status)}${d.payer ? ` (${d.payer})` : ""}`, "billing");
    case "permission.denied":
      return t(`Refused: tried to ${words(String(d.attempted ?? "act").replace(/\./g, " "))}`, "access");
    default:
      return t(words(row.action.replace(/\./g, " ")), "case");
  }
}

export function getCaseHistory(db: Db, actorId: string, caseId: string) {
  return runRead(db, actorId, "audit.read", undefined, async (actor) => {
    if (actor.role === "patient") failure("forbidden", "Case history is staff-only.");
    const [c] = await db.select({ id: dischargeCases.id }).from(dischargeCases).where(eq(dischargeCases.id, caseId)).limit(1);
    if (!c) failure("not_found", `Case ${caseId} not found.`);
    const [rows, people, acts] = await Promise.all([
      db.select().from(auditLog).where(eq(auditLog.caseId, caseId)).orderBy(desc(auditLog.seq)),
      db.select({ id: users.id, name: users.name }).from(users),
      db.select({ id: activities.id, title: activities.title }).from(activities).where(eq(activities.caseId, caseId)),
    ]);
    const names = new Map(people.map((p) => [p.id, p.name]));
    const titles = new Map(acts.map((a) => [a.id, a.title]));
    return rows.map<HistoryEntry>((r) => ({ seq: r.seq, at: r.at, actor: names.get(r.actorId) ?? r.actorId, ...describe(r, titles, names) }));
  });
}
