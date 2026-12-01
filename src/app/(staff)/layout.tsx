import type { ReactNode } from "react";
import { when } from "../../components/case/format";
import { getDashboardMock } from "../../components/case/mock/api";
import { MOCK_NOW, PEOPLE } from "../../components/case/mock/data";
import { switchDemoUser } from "../../components/case/mock/switch-user";
import { getDemoViewerId } from "../../components/case/mock/viewer";
import { AppShell } from "../../components/ui/app-shell";
import { CASE_STATUS } from "../../components/ui/status";

const ROLE_LABEL = { doctor: "doctor", nurse: "nurse", billing: "billing", admin: "discharge desk", patient: "patient" } as const;

export default async function StaffLayout({ children }: { children: ReactNode }) {
  const viewerId = await getDemoViewerId();
  const people = PEOPLE.map((p) => ({ id: p.id, name: p.name, roleLabel: ROLE_LABEL[p.role] }));
  const viewer = people.find((p) => p.id === viewerId);
  // Deny by default: nobody signed in sees no cases, only the demo sign-in.
  if (!viewer) return <DemoSignIn people={people} />;
  const r = await getDashboardMock(viewerId);
  const cases = r.ok
    ? r.data.cases.active.map((c) => ({ id: c.case.id, bed: c.patient.bed, patient: c.patient.name, status: CASE_STATUS[c.case.status].label }))
    : [];
  return (
    <AppShell viewer={viewer} people={people} cases={cases} asOf={when(MOCK_NOW, MOCK_NOW)}>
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
            <form action={switchDemoUser}>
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
