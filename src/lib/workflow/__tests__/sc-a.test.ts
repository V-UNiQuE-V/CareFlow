// Scenario A (FR-03, FR-04, FR-11): full discharge → Discharged, locked, history complete.
import { describe, expect, it } from "vitest";
import { checkoutEligibility, confirmDischarge, transitionActivity, type AuditEvent } from "..";
import { id, must, progressToCheckout } from "./fixtures";

describe("sc-a happy-path discharge", () => {
  const events: AuditEvent[] = [];
  const ready = progressToCheckout({}, events);

  it("engine moves the case to ready_for_checkout once every mandatory requirement is met", () => {
    expect(checkoutEligibility(ready)).toEqual({ ready: true, reasons: [] });
    expect(ready.status).toBe("ready_for_checkout");
  });

  it("authorized confirmation discharges the case and completes final checkout", () => {
    const r = must(confirmDischarge(ready));
    expect(r.snapshot.status).toBe("discharged");
    expect(r.snapshot.activities.find((a) => a.kind === "final_checkout")?.status).toBe("completed");
    expect(r.events.map((e) => e.action)).toEqual(["activity.completed", "case.discharged"]);
  });

  it("a discharged case is locked against further changes", () => {
    const done = must(confirmDischarge(ready)).snapshot;
    const r = transitionActivity(done, id("nursing_checklist"), { to: "in_progress", reason: "edit" });
    expect(r).toMatchObject({ ok: false, code: "case_locked" });
  });

  it("history has an event for every step, each scoped to the case", () => {
    const all = [...events, ...must(confirmDischarge(ready)).events];
    const actions = all.map((e) => e.action);
    expect(actions.filter((a) => a === "activity.completed")).toHaveLength(8);
    expect(actions).toContain("clearance.nursing_granted");
    expect(actions).toContain("clearance.financial_granted");
    expect(actions.at(-1)).toBe("case.discharged");
    expect(all.every((e) => e.caseId === "CF-TEST-001")).toBe(true);
    const statusPath = all.filter((e) => e.entityType === "case").map((e) => e.details?.to);
    expect(statusPath).toEqual(["in_progress", "ready_for_checkout", "discharged"]);
  });
});
