/**
 * One result shape for every server operation (B-06: never show success on failure).
 * The UI shows `message` as plain text and keeps the user's input on `ok: false`.
 */
import type { EngineErrorCode, UnmetReason } from "../lib/workflow";

export type ActionErrorCode = EngineErrorCode | "forbidden" | "invalid_input" | "conflict" | "error" | "ai_unavailable";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: ActionErrorCode; message: string; reasons?: UnmetReason[] };

/** Thrown inside a transaction to roll it back and return a typed failure. */
export class ActionFailure extends Error {
  constructor(
    readonly code: ActionErrorCode,
    message: string,
    readonly reasons?: UnmetReason[],
  ) {
    super(message);
    this.name = "ActionFailure";
  }
}

export const failure = (code: ActionErrorCode, message: string, reasons?: UnmetReason[]): never => {
  throw new ActionFailure(code, message, reasons);
};

export function hasText(s: unknown): s is string {
  return typeof s === "string" && s.trim().length > 0;
}

/** Non-negative whole paise (D-24). Zero is refused for new money rows: it records nothing. */
export function assertAmount(amountMinor: unknown, label = "Amount"): number {
  if (typeof amountMinor !== "number" || !Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    failure("invalid_input", `${label} must be a positive whole number of paise.`);
  }
  return amountMinor as number;
}
