/**
 * Demo identity for the mocked UI. At merge, replace with getCurrentUser() from src/lib/auth/session.ts
 * (which re-validates against the DB). Deny by default: no cookie or an unknown id means nobody is signed in.
 */
import { cookies } from "next/headers";
import { PEOPLE } from "./data";

export const DEMO_COOKIE = "cf_demo_uid";

export async function getDemoViewerId(): Promise<string | null> {
  const id = (await cookies()).get(DEMO_COOKIE)?.value;
  return id && PEOPLE.some((p) => p.id === id) ? id : null;
}
