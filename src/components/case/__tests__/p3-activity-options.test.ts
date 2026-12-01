// BUILD-PLAN 3.3 (FR-04, AC-04.4, Q-06): which task controls each role is offered. The server re-checks (D-33).
import { describe, expect, it } from "vitest";
import { activityOptions } from "../activity-options";

const staff = [
  { id: "u-nurse-das", name: "Nurse Priya Das", department: "nursing" },
  { id: "u-nurse-khan", name: "Nurse Imran Khan", department: "nursing" },
  { id: "u-bill-rao", name: "Sneha Rao", department: "billing" },
];
const ctx = { caseId: "CF-1", locked: false, staff, assigneeId: null };
const nurse = { id: "u-nurse-das", role: "nurse" as const, active: true };
const admin = { id: "u-admin-sen", role: "admin" as const, active: true };
const billing = { id: "u-bill-rao", role: "billing" as const, active: true };

describe("FR-04 activity options", () => {
  it("own department gets start / N/A; other departments get nothing but a reassign for admins", () => {
    const checklist = { kind: "nursing_checklist" as const, status: "not_started" as const, ownerDepartment: "nursing" as const };
    expect(activityOptions(checklist, nurse, ctx)).toMatchObject({ start: true, notApplicable: true, reassign: null, completeAt: { href: "/case/CF-1/nursing" } });
    const b = activityOptions(checklist, billing, ctx);
    expect(b.start || b.notApplicable || b.block || b.completeAt !== null).toBe(false);
    const a = activityOptions(checklist, admin, ctx);
    expect(a.start).toBe(false);
    expect(a.reassign!.staff.map((s) => s.id)).toEqual(["u-nurse-das", "u-nurse-khan"]);
  });

  it("Q-06: nursing clearance N/A is admin only; clinical decision never", () => {
    const clr = { kind: "nursing_clearance" as const, status: "not_started" as const, ownerDepartment: "nursing" as const };
    expect(activityOptions(clr, nurse, ctx).notApplicable).toBe(false);
    expect(activityOptions(clr, admin, ctx).notApplicable).toBe(true);
    const doc = { id: "u-doc-mehta", role: "doctor" as const, active: true };
    expect(activityOptions({ kind: "clinical_decision", status: "assigned", ownerDepartment: "clinical" }, doc, ctx).notApplicable).toBe(false);
  });

  it("in progress → block/reject; blocked → unblock (not for the item-driven checklist); locked or signed out → nothing", () => {
    const bill = { kind: "bill_preparation" as const, ownerDepartment: "billing" as const };
    expect(activityOptions({ ...bill, status: "in_progress" }, billing, ctx)).toMatchObject({ block: true, reject: true, start: false });
    expect(activityOptions({ ...bill, status: "blocked" }, billing, ctx).unblock).toBe(true);
    expect(activityOptions({ kind: "nursing_checklist", status: "blocked", ownerDepartment: "nursing" }, nurse, ctx).unblock).toBe(false);
    const locked = activityOptions({ ...bill, status: "in_progress" }, billing, { ...ctx, locked: true });
    expect(Object.values(locked).every((v) => v === false || v === null)).toBe(true);
    expect(activityOptions({ ...bill, status: "in_progress" }, null, ctx).block).toBe(false);
  });

  it("closed tasks cannot be reassigned", () => {
    expect(activityOptions({ kind: "bill_preparation", status: "completed", ownerDepartment: "billing" }, admin, ctx).reassign).toBeNull();
  });
});
