/**
 * Money rules (FR-07, Q-07, Scenario H). Integer minor units (paise).
 * Only VERIFIED payments count. Unverified or rejected payments never reduce the balance.
 * Insurance status is ignored entirely: it is never payment (AC-07.3).
 */
import type { CaseSnapshot, UnmetReason } from "./types";

export function sumMinor(rows: { amountMinor: number }[]): number {
  return rows.reduce((s, r) => s + r.amountMinor, 0);
}

export interface Balance {
  chargesMinor: number;
  adjustmentsMinor: number;
  verifiedPaidMinor: number;
  /** Recorded but not verified: shown, never counted. */
  unverifiedMinor: number;
  outstandingMinor: number;
}

export function balance(c: CaseSnapshot): Balance {
  const chargesMinor = sumMinor(c.charges);
  const adjustmentsMinor = sumMinor(c.adjustments);
  const verifiedPaidMinor = sumMinor(c.payments.filter((p) => p.verificationStatus === "verified"));
  const unverifiedMinor = sumMinor(c.payments.filter((p) => p.verificationStatus === "unverified"));
  return {
    chargesMinor,
    adjustmentsMinor,
    verifiedPaidMinor,
    unverifiedMinor,
    outstandingMinor: chargesMinor - adjustmentsMinor - verifiedPaidMinor,
  };
}

export function formatInr(minor: number): string {
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  return `${sign}₹${Math.floor(abs / 100).toLocaleString("en-IN")}.${String(abs % 100).padStart(2, "0")}`;
}

/** Amounts must be non-negative integer paise. Anything else is a data error: fail closed, never guess. */
export function invalidAmounts(c: CaseSnapshot): number {
  return [...c.charges, ...c.adjustments, ...c.payments].filter((r) => !Number.isSafeInteger(r.amountMinor) || r.amountMinor < 0).length;
}

/**
 * May billing grant financial clearance? (Q-07 default: bill prepared and outstanding = 0 from verified payments.)
 * Role authority (`financial_clearance.grant`) is checked separately by `can()`.
 */
export function financialClearanceCheck(c: CaseSnapshot): { allowed: boolean; reasons: UnmetReason[] } {
  const reasons: UnmetReason[] = [];
  const bad = invalidAmounts(c);
  if (bad > 0) {
    reasons.push({ requirementId: "valid_amounts", message: `${bad} billing amount(s) are invalid (must be whole paise, not negative)`, owner: "billing" });
  }
  const bill = c.activities.find((a) => a.kind === "bill_preparation");
  if (bill && bill.status !== "completed" && bill.status !== "not_applicable") {
    reasons.push({ requirementId: "bill_prepared", message: "Final bill not prepared", owner: "billing", activityId: bill.id });
  }
  const b = balance(c);
  if (b.outstandingMinor > 0) {
    const unverified = b.unverifiedMinor > 0 ? ` (${formatInr(b.unverifiedMinor)} recorded but not verified, not counted)` : "";
    reasons.push({
      requirementId: "balance_settled",
      message: `Outstanding balance ${formatInr(b.outstandingMinor)} from verified payments${unverified}`,
      owner: "billing",
    });
  }
  return { allowed: reasons.length === 0, reasons };
}
