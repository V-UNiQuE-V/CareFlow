import { describe, expect, it } from "vitest";
import { assertCan, can, decide, PermissionDenied, type Action, type Principal } from "../permissions";
import type { Role } from "../../../db/schema";

const u = (role: Role, extra: Partial<Principal> = {}): Principal => ({ id: `u-${role}`, role, active: true, ...extra });
const doctor = u("doctor");
const nurse = u("nurse");
const billing = u("billing");
const admin = u("admin");
const patient = u("patient", { patientId: "p-001" });

const CLINICAL_APPROVALS: Action[] = ["document.approve", "clinical_decision.record", "instructions.approve"];
const FINANCIAL_APPROVALS: Action[] = ["payment.verify", "financial_clearance.grant"];

describe("FR-01 / Sc-D role permissions (Q-05 matrix)", () => {
  it.each(CLINICAL_APPROVALS)("Sc-D FR-01 FR-05: only a doctor may %s", (action) => {
    expect(can(doctor, action)).toBe(true);
    for (const p of [nurse, billing, admin, patient]) expect(can(p, action, { patientId: "p-001" })).toBe(false);
  });

  it.each(FINANCIAL_APPROVALS)("Sc-D FR-01 FR-07: only billing may %s", (action) => {
    expect(can(billing, action)).toBe(true);
    for (const p of [doctor, nurse, admin, patient]) expect(can(p, action, { patientId: "p-001" })).toBe(false);
  });

  it("FR-06 AC-06.3: only a nurse may submit nursing clearance", () => {
    expect(can(nurse, "nursing_clearance.submit")).toBe(true);
    for (const p of [doctor, billing, admin, patient]) expect(can(p, "nursing_clearance.submit")).toBe(false);
  });

  it("FR-11 AC-11.1 (Q-09): only an admin may confirm final checkout; never the doctor", () => {
    expect(can(admin, "checkout.confirm")).toBe(true);
    for (const p of [doctor, nurse, billing, patient]) expect(can(p, "checkout.confirm")).toBe(false);
  });

  it("FR-03: only a doctor may create a discharge request", () => {
    expect(can(doctor, "case.create")).toBe(true);
    for (const p of [nurse, billing, admin, patient]) expect(can(p, "case.create")).toBe(false);
  });

  it("Sc-D: refusal carries a plain-language reason", () => {
    const d = decide(nurse, "document.approve");
    expect(d).toEqual({ allowed: false, reason: expect.stringMatching(/nurse.*not allowed/) });
    expect(() => assertCan(nurse, "payment.verify")).toThrow(PermissionDenied);
  });

  it("FR-01 AC-01.2: a deactivated user can do nothing", () => {
    const gone = u("doctor", { active: false });
    expect(decide(gone, "case.read")).toEqual({ allowed: false, reason: expect.stringMatching(/deactivated/) });
  });

  it("FR-01: system accounts and anonymous callers are refused everything", () => {
    expect(can(u("admin", { isSystem: true }), "user.manage")).toBe(false);
    expect(can(null, "case.read")).toBe(false);
  });

  it("FR-09 AC-09.3 AC-09.4: patient is read-only and sees only their own case", () => {
    expect(can(patient, "case.read", { patientId: "p-001" })).toBe(true);
    expect(can(patient, "case.read", { patientId: "p-002" })).toBe(false);
    expect(can(patient, "case.read")).toBe(false); // missing resource → deny
    expect(can(patient, "audit.read", { patientId: "p-001" })).toBe(false);
    const writes = (["activity.update_own", "document.write", "payment.record", "case.cancel"] as Action[]);
    for (const a of writes) expect(can(patient, a, { patientId: "p-001" })).toBe(false);
  });

  it("FR-04 AC-04.4: users update only activities inside their department or assigned to them", () => {
    expect(can(nurse, "activity.update_own", { ownerDepartment: "nursing" })).toBe(true);
    expect(can(nurse, "activity.update_own", { ownerDepartment: "billing" })).toBe(false);
    expect(can(billing, "activity.update_own", { ownerDepartment: "billing" })).toBe(true);
    expect(can(doctor, "activity.update_own", { ownerDepartment: "nursing", assigneeId: doctor.id })).toBe(true);
    expect(can(doctor, "activity.update_own", {})).toBe(false);
  });

  it("FR-12 AC-12.3: staff can read history; patients cannot", () => {
    for (const p of [doctor, nurse, billing, admin]) expect(can(p, "audit.read")).toBe(true);
  });
});
