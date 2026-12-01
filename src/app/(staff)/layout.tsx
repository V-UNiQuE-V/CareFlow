import type { ReactNode } from "react";
import { when } from "../../components/case/format";
import { getDashboardMock } from "../../components/case/mock/api";
import { MOCK_NOW, PEOPLE } from "../../components/case/mock/data";
import { getDemoViewerId } from "../../components/case/mock/viewer";
import { AppShell } from "../../components/ui/app-shell";
import { CASE_STATUS } from "../../components/ui/status";

const ROLE_LABEL = { doctor: "doctor", nurse: "nurse", billing: "billing", admin: "discharge desk", patient: "patient" } as const;

export default async function StaffLayout({ children }: { children: ReactNode }) {
  const viewerId = await getDemoViewerId();
  const r = await getDashboardMock(viewerId);
  const people = PEOPLE.map((p) => ({ id: p.id, name: p.name, roleLabel: ROLE_LABEL[p.role] }));
  const viewer = people.find((p) => p.id === viewerId) ?? people[0];
  const cases = r.ok
    ? r.data.cases.active.map((c) => ({ id: c.case.id, bed: c.patient.bed, patient: c.patient.name, status: CASE_STATUS[c.case.status].label }))
    : [];
  return (
    <AppShell viewer={viewer} people={people} cases={cases} asOf={when(MOCK_NOW, MOCK_NOW)}>
      {children}
    </AppShell>
  );
}
