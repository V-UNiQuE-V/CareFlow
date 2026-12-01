"use server";
/** Mock of signInAs (src/lib/auth/session.ts) for the role switcher. Swap at merge. */
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { PEOPLE } from "./data";
import { DEMO_COOKIE } from "./viewer";

export async function switchDemoUser(formData: FormData): Promise<void> {
  const id = String(formData.get("uid") ?? "");
  if (!PEOPLE.some((p) => p.id === id)) return; // unknown id: keep the current user
  (await cookies()).set(DEMO_COOKIE, id, { httpOnly: true, sameSite: "lax", path: "/" });
  redirect("/");
}
