/**
 * Shared loader for the case sub-pages. Reads the case view through the permission-checked action and works out
 * which controls to offer the signed-in user. `can` only hides controls the role could never use; the server
 * still checks every mutation (deny by default, Sc-D).
 */
import { notFound } from "next/navigation";
import { decide, type Action } from "../../../../lib/auth/permissions";
import { getCurrentUser } from "../../../../lib/auth/session";
import { getCaseViewAction, getStaffNamesAction } from "../../../../server/actions";
import type { CaseView } from "../../../../server/view-types";

export type CasePage =
  | { ok: true; view: CaseView; names: Record<string, string>; role: string; can: (a: Action) => boolean }
  | { ok: false; message: string };

export async function loadCasePage(rawId: string): Promise<CasePage> {
  const id = decodeURIComponent(rawId);
  const [user, r, names] = await Promise.all([getCurrentUser(), getCaseViewAction(id), getStaffNamesAction()]);
  if (!r.ok && r.code === "not_found") notFound();
  if (!r.ok) return { ok: false, message: r.message };
  const locked = r.data.case.status === "discharged" || r.data.case.status === "cancelled";
  return {
    ok: true,
    view: r.data,
    names: names.ok ? names.data : {},
    role: user?.role ?? "none",
    // Reopen is the one action that makes sense on a locked case.
    can: (a) => (!locked || a === "case.reopen") && decide(user ?? undefined, a).allowed,
  };
}
