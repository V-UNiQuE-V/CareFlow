// Scenario D (FR-01, FR-05, FR-07): unauthorized actions refused; nothing changes.
// Role-to-action authority lives in can()/decide() (src/lib/auth); the engine adds per-activity N/A authority (Q-06).
import { describe, expect, it } from "vitest";
import { decide } from "../../auth/permissions";
import { markClearanceNotApplicable, transitionActivity, type ActivityKind } from "..";
import { id, must, newCase } from "./fixtures";

const assigned = (kind: ActivityKind) =>
  must(transitionActivity(newCase(), id(kind), { to: "assigned", assigneeId: "u-x" })).snapshot;

describe("sc-d authority", () => {
  it("non-doctors cannot approve clinical items; doctors/nurses cannot verify payment or grant financial clearance", () => {
    const u = (role: "doctor" | "nurse" | "billing" | "patient") => ({ id: `u-${role}`, role, active: true });
    for (const role of ["nurse", "billing", "patient"] as const) {
      expect(decide(u(role), "document.approve").allowed).toBe(false);
      expect(decide(u(role), "clinical_decision.record").allowed).toBe(false);
    }
    for (const role of ["doctor", "nurse"] as const) {
      expect(decide(u(role), "payment.verify").allowed).toBe(false);
      expect(decide(u(role), "financial_clearance.grant").allowed).toBe(false);
    }
  });

  it("clinical decision can never be marked N/A, even by its owner", () => {
    const s = assigned("clinical_decision");
    const r = transitionActivity(s, id("clinical_decision"), { to: "not_applicable", reason: "x", actorRole: "doctor" });
    expect(r).toMatchObject({ ok: false, code: "not_allowed" });
  });

  it("nursing clearance activity N/A is admin-only", () => {
    const s = assigned("nursing_clearance");
    expect(transitionActivity(s, id("nursing_clearance"), { to: "not_applicable", reason: "x", actorRole: "nurse" })).toMatchObject({ ok: false, code: "not_allowed" });
    expect(transitionActivity(s, id("nursing_clearance"), { to: "not_applicable", reason: "Day-care patient", actorRole: "admin" }).ok).toBe(true);
  });

  it("another department cannot mark an activity N/A; the owner can", () => {
    const s = assigned("nursing_checklist");
    expect(transitionActivity(s, id("nursing_checklist"), { to: "not_applicable", reason: "x", actorRole: "billing" })).toMatchObject({ ok: false, code: "not_allowed" });
    expect(transitionActivity(s, id("nursing_checklist"), { to: "not_applicable", reason: "Transfer, not home", actorRole: "nurse" }).ok).toBe(true);
  });

  it("clearance N/A is admin-only", () => {
    const s = newCase();
    for (const role of ["doctor", "nurse", "billing"] as const) {
      expect(markClearanceNotApplicable(s, "financial", "x", role)).toMatchObject({ ok: false, code: "not_allowed" });
    }
    expect(markClearanceNotApplicable(s, "financial", "Charity case, no bill", "admin").ok).toBe(true);
  });
});
