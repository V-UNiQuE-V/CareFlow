/**
 * Demo session (D-04): seeded users + role switcher, identity held in an httpOnly cookie.
 * Not real authentication — prototype on synthetic data only. Every server action must still
 * re-load the user here and call assertCan(); the cookie alone grants nothing.
 */
import { cookies } from "next/headers";
import { getDb } from "../../db/client";
import type { User } from "../../db/schema";
import { canSignIn, findUser, resolvePatientLink } from "./users";

const COOKIE = "cf_uid";
const COOKIE_OPTS = { httpOnly: true, sameSite: "lax" as const, path: "/", secure: process.env.NODE_ENV === "production" };

/** Current user, re-validated against the DB on every call (deactivation takes effect immediately). */
export async function getCurrentUser(): Promise<User | null> {
  const id = (await cookies()).get(COOKIE)?.value;
  if (!id) return null;
  const u = await findUser(getDb(), id);
  return canSignIn(u) ? u : null;
}

export type SignInResult = { ok: true; user: User } | { ok: false; error: string };

/** Role switcher: sign in as a seeded staff/patient user. */
export async function signInAs(userId: string): Promise<SignInResult> {
  const u = await findUser(getDb(), userId);
  if (!canSignIn(u)) return { ok: false, error: "That account can't sign in (unknown or deactivated)." };
  (await cookies()).set(COOKIE, u.id, COOKIE_OPTS);
  return { ok: true, user: u };
}

/** Patient/attendant arrives via their case's access link (Q-14 [ASSUMED]). */
export async function signInWithPatientLink(token: string): Promise<SignInResult> {
  const u = await resolvePatientLink(getDb(), token);
  if (!u) return { ok: false, error: "This link is not valid." };
  (await cookies()).set(COOKIE, u.id, COOKIE_OPTS);
  return { ok: true, user: u };
}

export async function signOut(): Promise<void> {
  (await cookies()).delete(COOKIE);
}
