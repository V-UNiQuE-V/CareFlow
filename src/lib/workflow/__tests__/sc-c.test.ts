// Scenario C (FR-07, FR-08, FR-11): financial clearance missing → never shown as ready for checkout.
import { describe, expect, it } from "vitest";
import { checkoutEligibility, confirmDischarge, revokeClearance } from "..";
import { must, progressToCheckout } from "./fixtures";

describe("sc-c financial clearance missing", () => {
  it("case is not ready_for_checkout and the reason is shown", () => {
    const s = progressToCheckout({ skipFinancialClearance: true });
    expect(s.status).toBe("in_progress");
    expect(checkoutEligibility(s).reasons).toEqual([
      { requirementId: "financial_clearance", message: "Financial clearance missing", owner: "billing" },
    ]);
    expect(confirmDischarge(s).ok).toBe(false);
  });

  it("revoking financial clearance on a ready case regresses it to in_progress with the reason", () => {
    const ready = progressToCheckout();
    expect(ready.status).toBe("ready_for_checkout");
    const r = must(revokeClearance(ready, "financial", "Late pharmacy charge added"));
    expect(r.snapshot.status).toBe("in_progress");
    expect(r.snapshot.statusReason).toBe("Financial clearance missing");
    expect(r.events.map((e) => e.action)).toEqual(["clearance.financial_revoked", "case.status_changed"]);
  });
});
