import type { ReactNode } from "react";
import { when } from "../../components/case/format";
import { AppShell } from "../../components/ui/app-shell";
import { CASE_STATUS } from "../../components/ui/status";
import { getDb } from "../../db/client";
import { getCurrentUser } from "../../lib/auth/session";
import { listSignInUsers } from "../../lib/auth/users";
import { getDashboardAction, listNotificationsAction, signInAsAction } from "../../server/actions";

const ROLE_LABEL = { doctor: "doctor", nurse: "nurse", billing: "billing", admin: "discharge desk", patient: "patient" } as const;

export default async function StaffLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  const staff = (await listSignInUsers(getDb()))
    .filter((u) => u.active && u.role !== "patient" && u.department)
    .map((u) => ({ id: u.id, name: u.name, roleLabel: ROLE_LABEL[u.role] }));
  // Deny by default: nobody signed in (or a patient login) sees no cases here, only the demo sign-in.
  const viewer = user ? staff.find((p) => p.id === user.id) : undefined;
  if (!viewer) return <DemoSignIn people={staff} />;
  const [r, feed] = await Promise.all([getDashboardAction(), listNotificationsAction({ limit: 30 })]);
  const cases = r.ok
    ? r.data.cases.active.map((c) => ({ id: c.case.id, bed: c.patient.bed, patient: c.patient.name, status: CASE_STATUS[c.case.status].label }))
    : [];
  const asOf = r.ok ? r.data.asOf : new Date().toISOString();
  const notifications = feed.ok
    ? { unread: feed.data.unread, items: feed.data.items.map((n) => ({ key: n.key, caseId: n.caseId, text: n.text, atLabel: when(n.at, asOf), read: n.read })) }
    : null;
  return (
    <AppShell viewer={viewer} people={staff} cases={cases} asOf={when(asOf, asOf)} notifications={notifications}>
      {children}
    </AppShell>
  );
}

/** Demo sign-in (mock of signInAs). Replaced by the real session at merge. Synthetic staff only. */
function DemoSignIn({ people }: { people: { id: string; name: string; roleLabel: string }[] }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[460px] flex-col justify-center px-4 py-12">
      <h1 className="font-display text-[44px] leading-[1]">Who is signing in?</h1>
      <p className="mt-3 text-[14px] text-muted-foreground">
        This demo uses synthetic staff. Pick a person to see their department&rsquo;s work.
      </p>
      <ul className="mt-6 divide-y divide-hairline overflow-hidden rounded-lg border border-hairline bg-surface">
        {people.map((p) => (
          <li key={p.id}>
            <form action={signInAsAction}>
              <input type="hidden" name="uid" value={p.id} />
              <button
                type="submit"
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
              >
                <span className="font-medium">{p.name}</span>
                <span className="text-[13px] text-muted-foreground">{p.roleLabel}</span>
              </button>
            </form>
          </li>
        ))}
      </ul>
    </main>
  );
}
