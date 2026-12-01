// State-machine rules (WF-02, WF-03, FR-03, FR-04, AC-04.3) and policy-as-data (Q-03, Q-08).
import { describe, expect, it } from "vitest";
import { ACTIVITY_KINDS, ACTIVITY_STATUSES, CASE_STATUSES } from "../../../db/schema";
import { ACTIVITY_TEMPLATE as SEED_TEMPLATE } from "../../../../data/seed/seed-data";
import {
  ACTIVITY_TRANSITIONS,
  CASE_TRANSITIONS,
  DEFAULT_POLICY,
  cancelCase,
  checkoutEligibility,
  confirmDischarge,
  reopenCase,
  requestCase,
  transitionActivity,
  type WorkflowPolicy,
} from "..";
import { id, must, newCase, progressToCheckout } from "./fixtures";

describe("transition tables cover the schema", () => {
  it("every case and activity status has a row", () => {
    expect(Object.keys(CASE_TRANSITIONS).sort()).toEqual([...CASE_STATUSES].sort());
    expect(Object.keys(ACTIVITY_TRANSITIONS).sort()).toEqual([...ACTIVITY_STATUSES].sort());
  });

  it("engine template matches schema kinds and the P1 seed template", () => {
    expect(DEFAULT_POLICY.template.map((t) => t.kind)).toEqual([...ACTIVITY_KINDS]);
    expect(DEFAULT_POLICY.template.map((t) => [t.kind, t.title, t.ownerDepartment])).toEqual(
      SEED_TEMPLATE.map((t) => [t.kind, t.title, t.dept]),
    );
  });
});

describe("case lifecycle (WF-02)", () => {
  it("a new request starts as requested with 8 not-started activities (FR-03, Q-03)", () => {
    const s = newCase();
    expect(s.status).toBe("requested");
    expect(s.activities).toHaveLength(8);
    expect(s.activities.every((a) => a.status === "not_started")).toBe(true);
  });

  it("first activity movement puts the case in progress", () => {
    const s = must(transitionActivity(newCase(), id("clinical_decision"), { to: "assigned", assigneeId: "u-doc" })).snapshot;
    expect(s.status).toBe("in_progress");
  });

  it("cannot request twice, and cancel requires a reason", () => {
    expect(requestCase(newCase())).toMatchObject({ ok: false, code: "invalid_transition" });
    expect(cancelCase(newCase(), "  ")).toMatchObject({ ok: false, code: "reason_required" });
    expect(must(cancelCase(newCase(), "Patient transferred")).snapshot.status).toBe("cancelled");
  });

  it("a ready case can be cancelled with a reason (PRD §10.1, Q-27); a cancelled case is locked", () => {
    expect(cancelCase(progressToCheckout(), "")).toMatchObject({ ok: false, code: "reason_required" });
    expect(must(cancelCase(progressToCheckout(), "Patient transferred to another facility")).snapshot.status).toBe("cancelled");
    const c = must(cancelCase(newCase(), "Duplicate request")).snapshot;
    expect(transitionActivity(c, id("clinical_decision"), { to: "assigned", assigneeId: "u" })).toMatchObject({ ok: false, code: "case_locked" });
  });

  it("discharge without readiness is refused with reasons; no override exists (Q-12)", () => {
    const r = confirmDischarge(newCase());
    expect(r).toMatchObject({ ok: false, code: "not_ready" });
    if (!r.ok) expect(r.reasons!.length).toBeGreaterThan(0);
  });

  it("a stale ready status cannot discharge: eligibility is re-checked", () => {
    const ready = progressToCheckout();
    const stale = { ...ready, clearances: ready.clearances.map((c) => ({ ...c, status: "pending" as const })) };
    expect(stale.status).toBe("ready_for_checkout");
    expect(confirmDischarge(stale)).toMatchObject({ ok: false, code: "not_ready" });
  });

  it("reopen needs a reason, reopens final checkout, and keeps the trace", () => {
    const done = must(confirmDischarge(progressToCheckout())).snapshot;
    expect(reopenCase(done, "")).toMatchObject({ ok: false, code: "reason_required" });
    const r = must(reopenCase(done, "Wrong discharge medication listed"));
    expect(r.events[0]).toMatchObject({ action: "case.reopened", details: { from: "discharged", to: "in_progress" } });
    expect(r.snapshot.activities.find((a) => a.kind === "final_checkout")?.status).toBe("in_progress");
  });
});

describe("activity lifecycle (WF-03, AC-04.3)", () => {
  const started = () => {
    let s = must(transitionActivity(newCase(), id("nursing_checklist"), { to: "assigned", assigneeId: "u-n" })).snapshot;
    s = must(transitionActivity(s, id("nursing_checklist"), { to: "in_progress" })).snapshot;
    return s;
  };

  it.each(["blocked", "rejected"] as const)("%s requires a reason", (to) => {
    expect(transitionActivity(started(), id("nursing_checklist"), { to })).toMatchObject({ ok: false, code: "reason_required" });
  });

  it("not applicable requires a reason", () => {
    const s = must(transitionActivity(newCase(), id("nursing_checklist"), { to: "assigned", assigneeId: "u-n" })).snapshot;
    expect(transitionActivity(s, id("nursing_checklist"), { to: "not_applicable", actorRole: "nurse" })).toMatchObject({ ok: false, code: "reason_required" });
  });

  it("assignment requires an assignee", () => {
    expect(transitionActivity(newCase(), id("nursing_checklist"), { to: "assigned" })).toMatchObject({ ok: false, code: "assignee_required" });
  });

  it("transitions outside the table are refused", () => {
    expect(transitionActivity(newCase(), id("nursing_checklist"), { to: "completed" })).toMatchObject({ ok: false, code: "invalid_transition" });
    expect(transitionActivity(newCase(), "nope", { to: "assigned", assigneeId: "u" })).toMatchObject({ ok: false, code: "not_found" });
  });

  it("rejected activity puts the case on hold; rework resumes it", () => {
    let s = must(transitionActivity(started(), id("nursing_checklist"), { to: "rejected", reason: "Checklist incomplete" })).snapshot;
    expect(s).toMatchObject({ status: "on_hold" });
    expect(s.statusReason).toContain("Checklist incomplete");
    s = must(transitionActivity(s, id("nursing_checklist"), { to: "in_progress" })).snapshot;
    expect(s.status).toBe("in_progress");
  });

  it("correcting a completed activity needs a reason and regresses a ready case", () => {
    const ready = progressToCheckout();
    expect(transitionActivity(ready, id("bill_preparation"), { to: "in_progress" })).toMatchObject({ ok: false, code: "reason_required" });
    const r = must(transitionActivity(ready, id("bill_preparation"), { to: "in_progress", reason: "Missed a charge" }));
    expect(r.snapshot.status).toBe("in_progress");
    expect(checkoutEligibility(r.snapshot).reasons[0]).toMatchObject({ message: "Final bill preparation is still open", owner: "billing" });
  });

  it("a blocked activity is reported with its reason and owner", () => {
    const s = must(transitionActivity(progressToCheckout(), id("final_checkout"), { to: "assigned", assigneeId: "u-a" })).snapshot;
    const s2 = must(transitionActivity(s, id("final_checkout"), { to: "in_progress" })).snapshot;
    const b = must(transitionActivity(s2, id("final_checkout"), { to: "blocked", reason: "Transport not arranged" })).snapshot;
    expect(b.status).toBe("on_hold");
    expect(checkoutEligibility(b).reasons).toEqual([
      { requirementId: "no_blocked_activity", message: "Final checkout is blocked: Transport not arranged", owner: "administration", activityId: id("final_checkout") },
    ]);
  });
});

describe("requirements are data (Q-08)", () => {
  it("a hospital policy without nursing clearance makes the Sc-B case ready", () => {
    const policy: WorkflowPolicy = { ...DEFAULT_POLICY, requirements: DEFAULT_POLICY.requirements.filter((r) => r.id !== "nursing_clearance") };
    expect(checkoutEligibility(progressToCheckout({ skipNursingClearance: true }), policy).ready).toBe(true);
  });

  it("adding a balance_settled requirement is enforced without code changes", () => {
    const policy: WorkflowPolicy = {
      ...DEFAULT_POLICY,
      requirements: [...DEFAULT_POLICY.requirements, { id: "paid", missingMessage: "Balance not settled", owner: "billing", check: { type: "balance_settled" } }],
    };
    const ready = progressToCheckout();
    const extraCharge = { ...ready, charges: [...ready.charges, { amountMinor: 120_000 }] };
    expect(checkoutEligibility(extraCharge, policy).reasons.filter((r) => r.requirementId === "paid")).toEqual([
      { requirementId: "paid", message: "Balance not settled: ₹1,200.00 outstanding", owner: "billing" },
    ]);
    // Default policy catches it through the financial clearance (PRD §12 consistency, Q-29).
    expect(checkoutEligibility(extraCharge).reasons.map((r) => r.requirementId)).toEqual(["financial_clearance"]);
  });

  it("evaluation is deterministic: same input, same output", () => {
    const s = progressToCheckout({ skipFinancialClearance: true });
    expect(checkoutEligibility(s)).toEqual(checkoutEligibility(structuredClone(s)));
  });
});
