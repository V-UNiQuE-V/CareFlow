/**
 * P3b view model tests. FR-08 (AC-08.1–08.4), FR-13 (AC-13.1, 13.2), B-07 (status not by colour alone),
 * Sc-B / Sc-H shapes in the mock. The mock must never decide readiness itself.
 */
import { describe, expect, it } from "vitest";
import { ACTIVITY_STATUSES, CASE_STATUSES } from "../../../db/schema";
import { checkoutEligibility, DEFAULT_POLICY } from "../../../lib/workflow";
import { ACTIVITY_STATUS, CASE_STATUS } from "../../ui/status";
import { getCaseViewMock, getDashboardMock } from "../mock/api";
import { mockCases } from "../mock/data";
import { buildSignOff } from "../sign-off";

async function view(id: string) {
  const r = await getCaseViewMock(id, "u-admin-sen");
  if (!r.ok) throw new Error(r.message);
  return r.data;
}

describe("mock cases are legal engine histories (AC-08.4)", () => {
  it("every script replays through the engine and its eligibility is the engine's", async () => {
    for (const m of mockCases()) {
      const v = await view(m.snapshot.id);
      expect(v.case.eligibility).toEqual(checkoutEligibility(m.snapshot, DEFAULT_POLICY));
      expect(v.case.status).toBe(m.snapshot.status);
    }
  });

  it("covers the states the screens must show", async () => {
    const status = Object.fromEntries(mockCases().map((m) => [m.snapshot.id, m.snapshot.status]));
    expect(status).toEqual({
      "CF-DEMO-001": "in_progress",
      "CF-2026-0137": "on_hold",
      "CF-2026-0138": "ready_for_checkout",
      "CF-2026-0139": "requested",
      "CF-2026-0131": "discharged",
    });
  });

  it("Sc-H: an unverified payment leaves financial clearance missing on CF-DEMO-001", async () => {
    const v = await view("CF-DEMO-001");
    expect(v.money.unverifiedMinor).toBeGreaterThan(0);
    expect(v.case.eligibility.reasons.map((r) => r.requirementId)).toContain("financial_clearance");
  });

  it("unknown case is a typed not_found failure, not an empty page", async () => {
    const r = await getCaseViewMock("CF-NOPE", "u-admin-sen");
    expect(r).toMatchObject({ ok: false, code: "not_found" });
  });
});

describe("why not ready (AC-08.3)", () => {
  it("a sign-off line is unmet exactly when the engine gave a reason for it", async () => {
    for (const m of mockCases()) {
      const v = await view(m.snapshot.id);
      const sheet = buildSignOff(v);
      const shown = [...sheet.holds, ...sheet.lines.flatMap((l) => l.reasons), ...(sheet.notEvaluable ? [sheet.notEvaluable] : [])];
      if (v.case.status !== "discharged") expect(shown).toEqual(expect.arrayContaining(v.case.eligibility.reasons));
      expect(shown.length).toBe(v.case.status === "discharged" ? 0 : v.case.eligibility.reasons.length);
      expect(sheet.ready).toBe(v.case.eligibility.ready);
      for (const l of sheet.lines) expect(l.owner).toBeTruthy();
    }
  });

  it("Sc-B shape: on-hold case lists the blocked activity with its reason and owner", async () => {
    const sheet = buildSignOff(await view("CF-2026-0137"));
    expect(sheet.holds).toHaveLength(1);
    expect(sheet.holds[0]).toMatchObject({ owner: "nursing" });
    expect(sheet.holds[0].message).toContain("Dressing supplies");
  });

  it("a line waiting on several departments names all of them (AC-08.3 owner per reason)", async () => {
    const sheet = buildSignOff(await view("CF-DEMO-001"));
    const tasks = sheet.lines.find((l) => l.id === "mandatory_activities_closed")!;
    expect(tasks.waitingOn).toEqual(expect.arrayContaining(["nursing", "billing"]));
    for (const l of sheet.lines) for (const r of l.reasons) expect(l.waitingOn).toContain(r.owner);
  });

  it("ready case has every line signed by a named person", async () => {
    const sheet = buildSignOff(await view("CF-2026-0138"));
    expect(sheet.ready).toBe(true);
    for (const l of sheet.lines) expect(l.signed?.by ?? l.note).toBeTruthy();
  });

  it("a requested case's open-tasks line waits on the departments that own those tasks, not on Administration", async () => {
    const sheet = buildSignOff(await view("CF-2026-0139"));
    const tasks = sheet.lines.find((l) => l.id === "mandatory_activities_closed")!;
    expect(tasks.waitingOn).toEqual(["nursing", "billing"]);
  });

  it("a requested case says it cannot be judged yet rather than inventing gaps", async () => {
    const sheet = buildSignOff(await view("CF-2026-0139"));
    expect(sheet.notEvaluable?.message).toBe("Case is requested");
    expect(sheet.lines.every((l) => !l.met)).toBe(true);
  });
});

describe("deny by default (FR-01, AC-09.4)", () => {
  it("nobody signed in, or an unknown id, cannot read a case, and cannot tell whether it exists", async () => {
    for (const id of [null, undefined, "", "garbage", "p-001"]) {
      expect(await getCaseViewMock("CF-DEMO-001", id)).toMatchObject({ ok: false, code: "forbidden" });
      expect(await getCaseViewMock("CF-NOPE", id)).toMatchObject({ ok: false, code: "forbidden" });
    }
  });

  it("every staff member can read a case; the role check is the permissions matrix", async () => {
    for (const uid of ["u-nurse-das", "u-bill-rao", "u-doc-mehta", "u-admin-sen"]) {
      expect(await getCaseViewMock("CF-DEMO-001", uid)).toMatchObject({ ok: true });
    }
  });
});

describe("status is never colour alone (B-07, AC-08.2)", () => {
  for (const [name, table, keys] of [
    ["activity", ACTIVITY_STATUS, ACTIVITY_STATUSES],
    ["case", CASE_STATUS, CASE_STATUSES],
  ] as const) {
    it(`every ${name} status has its own words and its own icon`, () => {
      const metas = keys.map((k) => (table as Record<string, { label: string; icon: string }>)[k]);
      for (const m of metas) {
        expect(m.label.trim()).not.toBe("");
        expect(m.icon).toBeTruthy();
      }
      expect(new Set(metas.map((m) => m.label)).size).toBe(keys.length);
      // Cancelled and rejected share the x-circle across tables, but within one table each icon is unique,
      // except where words differ AND tone differs (none today).
      expect(new Set(metas.map((m) => m.icon)).size).toBe(keys.length);
    });
  }
});

describe("role dashboards (FR-13)", () => {
  it("each role's queue holds only its own department's open work, overdue first", async () => {
    for (const [uid, dept] of [
      ["u-nurse-das", "nursing"],
      ["u-bill-rao", "billing"],
      ["u-doc-mehta", "clinical"],
      ["u-admin-sen", "administration"],
    ] as const) {
      const r = await getDashboardMock(uid);
      if (!r.ok) throw new Error(r.message);
      const work = r.data.myWork;
      expect(work.every((w) => w.activity.ownerDepartment === dept)).toBe(true);
      expect(work.every((w) => !["completed", "not_applicable"].includes(w.activity.status))).toBe(true);
      const firstNotOverdue = work.findIndex((w) => !w.activity.overdue);
      if (firstNotOverdue >= 0) expect(work.slice(firstNotOverdue).some((w) => w.activity.overdue)).toBe(false);
    }
  });

  it("AC-13.1 counts match their lists; AC-13.2 delays are grouped by department", async () => {
    const r = await getDashboardMock("u-admin-sen");
    if (!r.ok) throw new Error(r.message);
    for (const k of Object.keys(r.data.counts) as (keyof typeof r.data.counts)[]) {
      expect(r.data.counts[k]).toBe(r.data.cases[k].length);
    }
    expect(r.data.counts).toMatchObject({ active: 4, ready: 1, completed: 1 });
    expect(r.data.overdueByDepartment.map((d) => d.department)).toContain("nursing");
  });

  it("doctor sees the AI-drafted instructions as work that needs their review", async () => {
    const r = await getDashboardMock("u-doc-mehta");
    if (!r.ok) throw new Error(r.message);
    const item = r.data.myWork.find((w) => w.caseId === "CF-DEMO-001" && w.activity.kind === "patient_instructions");
    expect(item?.aiDraft).toEqual({ document: "Patient discharge instructions", versionNo: 1 });
  });

  it("an unknown or non-staff id gets a typed forbidden failure, not a dashboard", async () => {
    for (const id of ["p-001", "garbage", "", null, undefined]) expect(await getDashboardMock(id)).toMatchObject({ ok: false, code: "forbidden" });
  });

  it("tasks with a due time come before tasks without one, earliest first (after overdue)", async () => {
    for (const uid of ["u-nurse-das", "u-bill-rao", "u-doc-mehta", "u-admin-sen"]) {
      const r = await getDashboardMock(uid);
      if (!r.ok) throw new Error(r.message);
      const rest = r.data.myWork.filter((w) => !w.activity.overdue).map((w) => w.activity.dueAt);
      const firstMissing = rest.indexOf(null);
      if (firstMissing >= 0) expect(rest.slice(firstMissing).every((d) => d === null)).toBe(true);
      const dated = rest.filter((d): d is string => d !== null);
      expect(dated).toEqual([...dated].sort());
    }
  });

  it('"Waiting on <my department>" lists exactly the cases that have a task in my queue', async () => {
    for (const uid of ["u-nurse-das", "u-bill-rao", "u-doc-mehta", "u-admin-sen"]) {
      const r = await getDashboardMock(uid);
      if (!r.ok) throw new Error(r.message);
      const waiting = new Set(r.data.cases.waiting.map((c) => c.case.id));
      const queued = new Set(r.data.myWork.map((w) => w.caseId));
      expect(waiting).toEqual(queued);
    }
  });
});
