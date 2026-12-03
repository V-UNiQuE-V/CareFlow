"use server";
/**
 * Next.js server actions for P3a. Each one only resolves the signed-in user from the session cookie and calls the
 * framework-free core function, which does permission → engine → audited write. Never trust a user id from the client.
 * Every action returns ActionResult (src/server/result.ts): show `message` on `ok: false` and keep the user's input.
 */
import { getDb } from "../db/client";
import { redirect } from "next/navigation";
import { getCurrentUser, signInAs } from "../lib/auth/session";
import type { ActionResult } from "./result";
import * as activityUpdates from "./activities";
import * as assist from "./assist";
import * as assignment from "./assignment";
import * as billing from "./billing";
import * as checkout from "./checkout";
import * as docs from "./documents";
import * as history from "./history";
import * as notifications from "./notifications";
import * as nursing from "./nursing";
import * as patient from "./patient";
import * as requests from "./requests";
import * as views from "./views";

type Core<I, O> = (db: ReturnType<typeof getDb>, actorId: string, input: I) => Promise<ActionResult<O>>;

async function asUser<I, O>(fn: Core<I, O>, input: I): Promise<ActionResult<O>> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, code: "forbidden", message: "You are not signed in." };
  return fn(getDb(), user.id, input);
}

// ── Doctor documents (FR-05) ──
/** Hand-written (or hand-revised) text is always "manual"; only assist.ts saves source "ai" (D-41). */
export async function saveDocumentDraftAction(input: { caseId: string; kind: docs.SaveDraftInput["kind"]; body: string }) {
  return asUser(docs.saveDocumentDraft, { caseId: input.caseId, kind: input.kind, body: input.body, source: "manual" });
}
export async function approveDocumentAction(input: { caseId: string; versionId: string; note?: string }) {
  return asUser(docs.approveDocumentVersion, input);
}
export async function rejectDocumentAction(input: { caseId: string; versionId: string; reason: string }) {
  return asUser(docs.rejectDocumentVersion, input);
}
export async function listCaseDocumentsAction(caseId: string) {
  return asUser(docs.listCaseDocuments, caseId);
}

// ── Nursing (FR-06) ──
export async function updateChecklistItemAction(input: nursing.UpdateItemInput) {
  return asUser(nursing.updateChecklistItem, input);
}
export async function submitNursingClearanceAction(input: { caseId: string }) {
  return asUser(nursing.submitNursingClearance, input);
}
export async function revokeNursingClearanceAction(input: { caseId: string; reason: string }) {
  return asUser(nursing.revokeNursingClearance, input);
}
export async function getNursingChecklistAction(caseId: string) {
  return asUser(nursing.getNursingChecklist, caseId);
}

// ── Billing (FR-07) ──
export async function recordChargeAction(input: { caseId: string; description: string; amountMinor: number }) {
  return asUser(billing.recordCharge, input);
}
export async function recordAdjustmentAction(input: { caseId: string; amountMinor: number; reason: string }) {
  return asUser(billing.recordAdjustment, input);
}
export async function recordPaymentAction(input: { caseId: string; amountMinor: number; method: string; reference?: string }) {
  return asUser(billing.recordPayment, input);
}
export async function verifyPaymentAction(input: { caseId: string; paymentId: string; verdict: "verified" | "rejected"; reason?: string }) {
  return asUser(billing.verifyPayment, input);
}
export async function updateInsuranceAction(input: Parameters<typeof billing.updateInsurance>[2]) {
  return asUser(billing.updateInsurance, input);
}
export async function markBillPreparedAction(input: { caseId: string }) {
  return asUser(billing.markBillPrepared, input);
}
export async function grantFinancialClearanceAction(input: { caseId: string }) {
  return asUser(billing.grantFinancialClearance, input);
}
export async function revokeFinancialClearanceAction(input: { caseId: string; reason: string }) {
  return asUser(billing.revokeFinancialClearance, input);
}
export async function getBillingAction(caseId: string) {
  return asUser(billing.getBilling, caseId);
}

// ── Clinical decision (FR-03) + checkout (FR-11, BUILD-PLAN 4.4) ──
export async function recordClinicalDecisionAction(input: { caseId: string }) {
  return asUser(checkout.recordClinicalDecision, input);
}
export async function confirmCheckoutAction(input: { caseId: string }) {
  return asUser(checkout.confirmCheckout, input);
}
export async function reopenCaseAction(input: { caseId: string; reason: string }) {
  return asUser(checkout.reopenDischargedCase, input);
}

// ── Lookup + new discharge request (FR-02, FR-03, BUILD-PLAN 3.1) ──
export async function searchPatientsAction(query: string) {
  return asUser(requests.searchPatients, query);
}
export async function createDischargeRequestAction(input: requests.CreateRequestInput) {
  return asUser(requests.createDischargeRequest, input);
}

// ── Activity update (FR-04, BUILD-PLAN 3.3) ──
export async function updateActivityAction(input: activityUpdates.UpdateActivityInput) {
  return asUser(activityUpdates.updateActivity, input);
}
export async function listStaffAction() {
  return asUser((db, actorId) => views.listStaff(db, actorId), undefined);
}

// ── Case history (FR-12, BUILD-PLAN 3.4) ──
export async function getCaseHistoryAction(caseId: string) {
  return asUser(history.getCaseHistory, caseId);
}

// ── Reassignment (FR-04) ──
export async function assignActivityAction(input: assignment.AssignInput) {
  return asUser(assignment.assignActivity, input);
}

// ── Notifications (FR-10) ──
export async function listNotificationsAction(opts: { unreadOnly?: boolean; limit?: number } = {}) {
  return asUser(notifications.listNotifications, opts);
}
export async function markNotificationsReadAction(keys: string[]) {
  return asUser(notifications.markNotificationsRead, keys);
}

// ── Staff reads (P3b: FR-08 case view, FR-13 dashboard) ──
export async function getCaseViewAction(caseId: string) {
  return asUser((db, actorId, id: string) => views.getCaseView(db, actorId, id), caseId);
}
export async function getStaffNamesAction() {
  return asUser((db, actorId) => views.getStaffNames(db, actorId), undefined);
}
export async function getDashboardAction() {
  return asUser((db, actorId) => views.getDashboard(db, actorId), undefined);
}

// ── Demo sign-in (D-04 role switcher). signInAs refuses unknown, deactivated and system accounts. ──
export async function signInAsAction(formData: FormData): Promise<void> {
  const r = await signInAs(String(formData.get("uid") ?? ""));
  if (r.ok) redirect("/");
}

// ── AI assist (BUILD-PLAN 5.2, 5.3). Draft-only; "ai_unavailable" means continue manually (Sc-E). ──
export async function draftDischargeSummaryWithAiAction(input: assist.AiDraftInput) {
  return asUser((db, actorId, i: assist.AiDraftInput) => assist.draftDischargeSummaryWithAi(db, actorId, i), input);
}
export async function summariseForStaffAction(input: { caseId: string; topic: assist.SummaryTopic }) {
  return asUser((db, actorId, i: { caseId: string; topic: assist.SummaryTopic }) => assist.summariseForStaff(db, actorId, i), input);
}

// ── Patient view (FR-09, BUILD-PLAN 5.5). The token is the only credential; read-only. ──
export async function explainForPatientAction(token: string) {
  return patient.explainForPatient(getDb(), token);
}
