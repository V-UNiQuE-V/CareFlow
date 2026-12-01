// FR-07 money input (D-24): staff type rupees, the server receives whole paise.
import { describe, expect, it } from "vitest";
import { parseInrToMinor } from "../amount";

describe("FR-07 parseInrToMinor", () => {
  it.each([
    ["12000", 1_200_000],
    ["12,000", 1_200_000],
    ["1,20,000.50", 12_000_050],
    ["₹ 3,450", 345_000],
    ["Rs. 99.5", 9_950],
    ["0.01", 1],
  ])("%s → %i paise", (raw, minor) => {
    expect(parseInrToMinor(raw)).toEqual({ ok: true, minor });
  });

  it.each(["", "  ", "-5", "12.345", "abc", "0", "1e5"])("refuses %j with a plain message", (raw) => {
    const r = parseInrToMinor(raw, "Charge amount");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/^Charge amount/);
  });
});
