import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "../../../db/__tests__/helpers";
import type { Db } from "../../../db/client";
import { entityHistory } from "../../../db/audit";
import { canSignIn, changeRole, findUser, resolvePatientLink, setActive } from "../users";
import { PermissionDenied } from "../permissions";
import { SYSTEM_ACTOR_ID } from "../../../../data/seed/seed-data";

let db: Db;
let token: string;
let cleanup: () => void;
beforeAll(async () => {
  const t = await createTestDb({ seeded: true });
  db = t.db;
  cleanup = t.cleanup;
  token = t.seeded!.patientAccessToken;
});
afterAll(() => cleanup());

describe("FR-01 identity, access withdrawal and traceable permission events", () => {
  it("FR-01 AC-01.3: role change is applied and appears in the audit history with reason", async () => {
    await changeRole(db, "u-admin-roy", "u-bill-paul", "nurse", "moved to ward duty (demo)");
    expect((await findUser(db, "u-bill-paul"))!.role).toBe("nurse");
    const [e] = (await entityHistory(db, "user", "u-bill-paul")).filter((x) => x.action === "user.role_changed");
    expect(e).toMatchObject({ actorId: "u-admin-roy", details: { from: "billing", to: "nurse" } });
  });

  it("FR-01 AC-01.2 AC-01.3: deactivation withdraws sign-in and is audited", async () => {
    await setActive(db, "u-admin-roy", "u-nurse-khan", false, "left the hospital (demo)");
    expect(canSignIn(await findUser(db, "u-nurse-khan"))).toBe(false);
    const h = await entityHistory(db, "user", "u-nurse-khan");
    expect(h.map((x) => x.action)).toContain("user.deactivated");
  });

  it("Sc-D FR-01: a non-admin cannot manage users; nothing changes and nothing is logged", async () => {
    const before = (await entityHistory(db, "user", "u-doc-iyer")).length;
    await expect(changeRole(db, "u-doc-mehta", "u-doc-iyer", "admin", "self-promotion")).rejects.toBeInstanceOf(PermissionDenied);
    expect((await findUser(db, "u-doc-iyer"))!.role).toBe("doctor");
    expect((await entityHistory(db, "user", "u-doc-iyer")).length).toBe(before);
  });

  it("FR-01: the seed system account can never sign in or be changed", async () => {
    expect(canSignIn(await findUser(db, SYSTEM_ACTOR_ID))).toBe(false);
    await expect(setActive(db, "u-admin-roy", SYSTEM_ACTOR_ID, true, "x")).rejects.toThrow(/System accounts/);
  });

  it("FR-01: a reason is required for permission changes", async () => {
    await expect(changeRole(db, "u-admin-roy", "u-doc-iyer", "admin", "  ")).rejects.toThrow(/reason/);
  });

  it("FR-09 AC-09.5 (Q-14): the access link resolves to that case's patient only; bad links fail", async () => {
    const u = await resolvePatientLink(db, token);
    expect(u).toMatchObject({ role: "patient", patientId: "p-001" });
    expect(await resolvePatientLink(db, "not-a-real-token-at-all")).toBeUndefined();
    expect(await resolvePatientLink(db, "")).toBeUndefined();
  });
});
