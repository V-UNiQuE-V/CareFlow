/**
 * Money typed by staff → whole paise (D-24). Accepts the messy forms people type (Postel):
 * "12000", "12,000", "1,20,000.50", "₹ 3,450", "Rs. 99.5". Refuses anything ambiguous instead of guessing:
 * negatives, more than 2 decimals, letters, empty. Pure: no DB.
 */
export type ParsedAmount = { ok: true; minor: number } | { ok: false; message: string };

export function parseInrToMinor(raw: string, label = "Amount"): ParsedAmount {
  const s = raw.trim().replace(/^(₹|rs\.?|inr)\s*/i, "").replace(/[,\s]/g, "");
  if (s === "") return { ok: false, message: `${label} is empty.` };
  if (s.startsWith("-")) return { ok: false, message: `${label} cannot be negative. Record a correction as an adjustment.` };
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return { ok: false, message: `${label} must be rupees, like 12,000 or 3450.50.` };
  const minor = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  if (!Number.isSafeInteger(minor)) return { ok: false, message: `${label} is too large.` };
  if (minor === 0) return { ok: false, message: `${label} must be more than zero.` };
  return { ok: true, minor };
}
