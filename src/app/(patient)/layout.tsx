import type { ReactNode } from "react";
import { Icon } from "../../components/ui/icons";

/** Patient pages (FR-09): no staff navigation, no sign-in switcher. Always says it is a prototype (DESIGN-SYSTEM §1.15). */
export default function PatientLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="border-b border-hairline px-4 py-3 md:px-8">
        <div className="mx-auto flex w-full max-w-[720px] items-center gap-2">
          <span className="inline-flex size-7 items-center justify-center rounded-md bg-ink text-background">
            <Icon name="clipboard-list" size={16} />
          </span>
          <span className="font-medium">CareFlow</span>
          <span className="text-sm text-muted-foreground">· your discharge</span>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-[720px] flex-1 px-4 py-8 md:px-8">
        {children}
      </main>
      <footer className="border-t border-hairline px-4 py-4 text-[13px] text-muted-foreground md:px-8">
        <p className="mx-auto max-w-[720px]">Prototype with synthetic patients only. This page is read-only; ask the ward desk if anything looks wrong.</p>
      </footer>
    </div>
  );
}
