/**
 * Demo identity for the mocked UI. At merge, replace with getCurrentUser() from src/lib/auth/session.ts
 * (which re-validates against the DB). Who you are here only picks which mock dashboard to show.
 */
import { cookies } from "next/headers";
import { DEFAULT_VIEWER, PEOPLE } from "./data";

export const DEMO_COOKIE = "cf_demo_uid";

export async function getDemoViewerId(): Promise<string> {
  const id = (await cookies()).get(DEMO_COOKIE)?.value;
  return id && PEOPLE.some((p) => p.id === id) ? id : DEFAULT_VIEWER;
}
