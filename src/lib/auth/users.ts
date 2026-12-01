/**
 * User lookups and audited admin changes (FR-01: AC-01.2, AC-01.3).
 * Framework-free so it is unit-testable; session.ts adds the Next.js cookie layer.
 */
import { eq } from "drizzle-orm";
import type { Db, Queryable } from "../../db/client";
import { audited } from "../../db/audit";
import { dischargeCases, admissions, users, type Role, type User } from "../../db/schema";
import { assertCan } from "./permissions";

export async function findUser(db: Queryable, id: string): Promise<User | undefined> {
  const [u] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return u;
}

/** Who may sign in through the demo role switcher (D-04). */
export function canSignIn(u: User | undefined): u is User {
  return !!u && u.active && !u.isSystem;
}

/** Staff and patient logins offered by the role switcher. */
export function listSignInUsers(db: Queryable) {
  return db.select().from(users).where(eq(users.isSystem, false));
}

/** Patient access link (Q-14 [ASSUMED]): token → the patient login for that case's patient. */
export async function resolvePatientLink(db: Queryable, token: string): Promise<User | undefined> {
  if (!token || token.length < 16) return undefined;
  const [row] = await db
    .select({ patientId: admissions.patientId })
    .from(dischargeCases)
    .innerJoin(admissions, eq(admissions.id, dischargeCases.admissionId))
    .where(eq(dischargeCases.patientAccessToken, token))
    .limit(1);
  if (!row) return undefined;
  const [u] = await db.select().from(users).where(eq(users.patientId, row.patientId)).limit(1);
  return canSignIn(u) ? u : undefined;
}

async function loadActor(db: Db, actorId: string) {
  const actor = await findUser(db, actorId);
  assertCan(actor, "user.manage");
  return actor!;
}

/** AC-01.3: role grant/revoke is an audited event. */
export async function changeRole(db: Db, actorId: string, userId: string, role: Role, reason: string) {
  await loadActor(db, actorId);
  if (!reason.trim()) throw new Error("A reason is required to change a role.");
  return audited(db, actorId, async (tx) => {
    const before = await findUser(tx, userId);
    if (!before) throw new Error(`No user ${userId}`);
    if (before.isSystem) throw new Error("System accounts cannot be changed.");
    await tx.update(users).set({ role }).where(eq(users.id, userId));
    return {
      result: { ...before, role },
      events: {
        action: "user.role_changed",
        entityType: "user",
        entityId: userId,
        details: { from: before.role, to: role, reason },
      },
    };
  });
}

/** AC-01.2 + AC-01.3: withdraw (or restore) access; audited. */
export async function setActive(db: Db, actorId: string, userId: string, active: boolean, reason: string) {
  await loadActor(db, actorId);
  if (!reason.trim()) throw new Error("A reason is required to change access.");
  if (actorId === userId && !active) throw new Error("You cannot deactivate your own account.");
  return audited(db, actorId, async (tx) => {
    const before = await findUser(tx, userId);
    if (!before) throw new Error(`No user ${userId}`);
    if (before.isSystem) throw new Error("System accounts cannot be changed.");
    await tx.update(users).set({ active }).where(eq(users.id, userId));
    return {
      result: { ...before, active },
      events: {
        action: active ? "user.activated" : "user.deactivated",
        entityType: "user",
        entityId: userId,
        details: { from: before.active, to: active, reason },
      },
    };
  });
}
