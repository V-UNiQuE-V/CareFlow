/**
 * Frame for the P4 department screens: who the patient is, where the case stands, and the section links.
 * The status pill and lock notice come from the server's case view; nothing here decides readiness.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { CaseView } from "../../server/view-types";
import { CaseStatusBadge } from "../ui/badges";
import { Icon, type IconName } from "../ui/icons";
import { BedTag } from "./dashboard";

export type CaseSection = "overview" | "documents" | "nursing" | "billing" | "checkout" | "history";

const SECTIONS: { key: CaseSection; label: string; icon: IconName; path: string }[] = [
  { key: "overview", label: "Overview", icon: "clipboard-list", path: "" },
  { key: "documents", label: "Documents", icon: "file-text", path: "/documents" },
  { key: "nursing", label: "Nursing", icon: "stethoscope", path: "/nursing" },
  { key: "billing", label: "Billing", icon: "receipt", path: "/billing" },
  { key: "checkout", label: "Checkout", icon: "door-open", path: "/checkout" },
  { key: "history", label: "History", icon: "history", path: "/history" },
];

export function CaseNav({ caseId, current }: { caseId: string; current: CaseSection }) {
  const base = `/case/${encodeURIComponent(caseId)}`;
  return (
    <nav aria-label="Case sections" className="-mx-1 overflow-x-auto">
      <ul className="flex min-w-max gap-1 border-b border-hairline px-1">
        {SECTIONS.map((s) => {
          const active = s.key === current;
          return (
            <li key={s.key}>
              <Link
                href={base + s.path}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm",
                  active ? "border-ink font-medium text-ink" : "border-transparent text-muted-foreground hover:text-ink",
                )}
              >
                <Icon name={s.icon} size={16} />
                {s.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function CaseSubpage({ view, section, title, intro, children }: { view: CaseView; section: CaseSection; title: string; intro?: ReactNode; children: ReactNode }) {
  const locked = view.case.status === "discharged" || view.case.status === "cancelled";
  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-6 px-4 py-8 md:px-8">
      <div className="space-y-4">
        <Link href={`/case/${encodeURIComponent(view.case.id)}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-ink">
          <Icon name="chevron-left" size={16} />
          {view.patient.name}, case overview
        </Link>
        <div className="flex flex-wrap items-center gap-4">
          <BedTag patient={view.patient} />
          <div className="min-w-0">
            <h1 className="font-display text-[40px] leading-[1] md:text-[48px]">{title}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {view.patient.name} · <span className="font-mono text-[13px] tabular">{view.case.id}</span>
            </p>
          </div>
          <CaseStatusBadge status={view.case.status} />
        </div>
        <CaseNav caseId={view.case.id} current={section} />
      </div>
      {locked ? (
        <p className="flex items-start gap-2 rounded-md border border-hairline bg-surface-2 px-4 py-3 text-sm">
          <Icon name="lock" size={16} className="mt-0.5" />
          <span>
            This case is {view.case.status} and locked. Nothing here can change until an administrator reopens it from{" "}
            <Link className="underline underline-offset-2" href={`/case/${encodeURIComponent(view.case.id)}/checkout`}>
              Checkout
            </Link>
            .
          </span>
        </p>
      ) : null}
      {intro ? <div className="max-w-[68ch] text-[15px] text-muted-foreground">{intro}</div> : null}
      {children}
    </div>
  );
}

/** Shown in place of a page when the case cannot be read (not signed in, forbidden, error). */
export function CaseReadError({ message }: { message: string }) {
  return (
    <div role="alert" className="mx-auto w-full max-w-[1100px] space-y-3 px-4 py-8 md:px-8">
      <Link href="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-ink">
        <Icon name="chevron-left" size={16} />
        All discharges
      </Link>
      <h1 className="font-display text-[40px] leading-[1] md:text-[48px]">This page could not be opened</h1>
      <p className="text-muted-foreground">{message}</p>
    </div>
  );
}
