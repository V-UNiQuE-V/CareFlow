// Scenario B (FR-06, FR-08, FR-11): nursing clearance missing → checkout prevented, reason + owner shown.
import { describe, expect, it } from "vitest";
import { checkoutEligibility, confirmDischarge, DEPARTMENT_LABEL } from "..";
import { progressToCheckout } from "./fixtures";

describe("sc-b nursing clearance missing", () => {
  const s = progressToCheckout({ skipNursingClearance: true });

  it("is not ready, and names the missing item and its owner", () => {
    const e = checkoutEligibility(s);
    expect(e.ready).toBe(false);
    expect(e.reasons).toEqual([{ requirementId: "nursing_clearance", message: "Nursing clearance missing", owner: "nursing" }]);
    const r = e.reasons[0];
    expect(`${r.message} — owner: ${DEPARTMENT_LABEL[r.owner]}`).toBe("Nursing clearance missing — owner: Nursing");
  });

  it("case stays in progress and checkout confirmation is refused", () => {
    expect(s.status).toBe("in_progress");
    const r = confirmDischarge(s);
    expect(r).toMatchObject({ ok: false, code: "not_ready" });
    if (!r.ok) expect(r.reasons?.map((x) => x.requirementId)).toEqual(["nursing_clearance"]);
  });
});
