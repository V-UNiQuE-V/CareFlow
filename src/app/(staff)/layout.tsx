import Link from "next/link";
import type { ReactNode } from "react";
import { PEOPLE } from "../../components/case/mock/data";
import { getDemoViewerId } from "../../components/case/mock/viewer";
import { RoleSwitcher } from "../../components/ui/role-switcher";

const ROLE_LABEL = { doctor: "doctor", nurse: "nurse", billing: "billing", admin: "discharge desk", patient: "patient" } as const;

export default async function StaffLayout({ children }: { children: ReactNode }) {
  const viewer = await getDemoViewerId();
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-10 focus:bg-surface focus:p-2">
        Skip to content
      </a>
      <header className="border-b border-hairline bg-surface">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
          <div className="flex items-baseline gap-4">
            <Link href="/" className="text-lg font-semibold tracking-tight">
              CareFlow
            </Link>
            <span className="text-sm text-ink-muted">Prototype with synthetic patients</span>
          </div>
          <RoleSwitcher
            current={viewer}
            options={PEOPLE.map((p) => ({ id: p.id, name: p.name, roleLabel: ROLE_LABEL[p.role] }))}
          />
        </div>
      </header>
      <main id="main" className="mx-auto max-w-[1200px] px-4 pb-24 pt-8 sm:px-6">
        {children}
      </main>
    </>
  );
}
