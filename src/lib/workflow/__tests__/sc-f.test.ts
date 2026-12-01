// Scenario F (FR-05): an AI draft is only a draft. It never satisfies a requirement until a doctor approves it.
import { describe, expect, it } from "vitest";
import { checkoutEligibility } from "..";
import { approveDoc, progressToCheckout } from "./fixtures";

describe("sc-f AI draft is not official", () => {
  it("unapproved discharge summary and instructions block checkout", () => {
    // Documents exist with only draft versions (AI or manual): approvedVersionId stays null.
    const s = progressToCheckout({ skipDocs: true });
    expect(s.status).toBe("in_progress");
    expect(checkoutEligibility(s).reasons.map((r) => [r.requirementId, r.owner])).toEqual([
      ["discharge_summary_approved", "clinical"],
      ["patient_instructions_approved", "clinical"],
    ]);
  });

  it("doctor approval of both documents makes the case eligible", () => {
    const s = approveDoc(approveDoc(progressToCheckout({ skipDocs: true }), "discharge_summary"), "patient_instructions");
    expect(checkoutEligibility(s).ready).toBe(true);
  });
});
