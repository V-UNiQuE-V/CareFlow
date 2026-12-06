"use client";

/**
 * CareFlow app shell, same structure as NiryatIQ's AppShell: collapsible sidebar, mobile drawer,
 * breadcrumb header, theme toggle. The sidebar lists today's active discharges like a ward board.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { ClipboardCheck, LayoutDashboard, Menu, Search, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { signInAsAction } from "../../server/actions";
import { NotificationBell, type BellItem } from "./notification-bell";
import { ThemeToggle } from "./theme-toggle";

export interface ShellCase {
  id: string;
  bed: string;
  patient: string;
  /** Plain words for the case status, shown next to an icon-free dot only as a hint; the page carries the badge. */
  status: string;
}

export interface ShellViewer {
  id: string;
  name: string;
  roleLabel: string;
}

interface Props {
  viewer: ShellViewer;
  people: ShellViewer[];
  cases: ShellCase[];
  asOf: string;
  /** FR-10 feed for the signed-in user; null when it could not be read (the bell is then hidden, never faked). */
  notifications: { unread: number; items: BellItem[] } | null;
  children: React.ReactNode;
}

function titleFor(path: string, cases: ShellCase[]): string {
  const m = path.match(/^\/case\/([^/]+)/);
  if (m) return cases.find((c) => c.id === decodeURIComponent(m[1]))?.patient ?? decodeURIComponent(m[1]);
  if (path.startsWith("/patients")) return "Patients";
  return "Dashboard";
}

export function AppShell({ viewer, people, cases, asOf, notifications, children }: Props) {
  const path = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState(false);
  const title = titleFor(path, cases);

  return (
    <div className="flex min-h-dvh bg-background">
      <aside
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-hairline bg-surface transition-[width] duration-200 md:flex",
          collapsed ? "w-[64px]" : "w-[248px]",
        )}
        aria-label="App"
      >
        <SidebarBody collapsed={collapsed} path={path} viewer={viewer} people={people} cases={cases} />
      </aside>

      {open && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button className="fade-in absolute inset-0 bg-black/30" aria-label="Close menu" onClick={() => setOpen(false)} />
          <aside className="drawer-in relative flex h-full w-[84vw] max-w-[300px] flex-col border-r border-hairline bg-surface" aria-label="App">
            <button
              className="absolute right-3 top-3.5 inline-flex size-8 items-center justify-center rounded-md hover:bg-muted"
              onClick={() => setOpen(false)}
              aria-label="Close menu"
            >
              <X className="size-4" />
            </button>
            <SidebarBody collapsed={false} path={path} viewer={viewer} people={people} cases={cases} onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-hairline bg-background/90 px-3 backdrop-blur-md md:px-5">
          <button className="inline-flex size-9 items-center justify-center rounded-md hover:bg-muted md:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu className="size-[18px]" />
          </button>
          <button
            className="hidden size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground md:inline-flex"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeftOpen className="size-[18px]" strokeWidth={1.6} /> : <PanelLeftClose className="size-[18px]" strokeWidth={1.6} />}
          </button>
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-[14px]">
            <Link href="/" className="hidden text-muted-foreground hover:text-foreground sm:inline">
              CareFlow
            </Link>
            <span className="hidden text-muted-foreground sm:inline">/</span>
            <span className="truncate font-medium">{title}</span>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {notifications ? <NotificationBell unread={notifications.unread} items={notifications.items} /> : null}
            <ThemeToggle className="size-8" />
            <span className="hidden items-center gap-2 rounded-md border border-hairline px-2.5 py-1 font-mono text-[12px] text-muted-foreground sm:inline-flex">
              <span className="size-1.5 rounded-full bg-muted-foreground/60" aria-hidden="true" /> As of {asOf} IST
            </span>
          </div>
        </header>
        <main id="main" className="min-w-0 flex-1">
          {children}
        </main>
      </div>
    </div>
  );
}

function SidebarBody({
  collapsed,
  path,
  viewer,
  people,
  cases,
  onNavigate,
}: {
  collapsed: boolean;
  path: string;
  viewer: ShellViewer;
  people: ShellViewer[];
  cases: ShellCase[];
  onNavigate?: () => void;
}) {
  const item = (active: boolean) =>
    cn(
      "flex h-9 items-center gap-2.5 rounded-md px-2.5 text-[14px] transition-colors",
      collapsed && "justify-center px-0",
      active ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
    );
  return (
    <>
      <div className={cn("flex h-14 items-center border-b border-hairline", collapsed ? "justify-center" : "px-3")}>
        <Link href="/" className="flex min-w-0 items-center gap-2.5 rounded-md p-1.5 hover:bg-muted" onClick={onNavigate}>
          <span className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <ClipboardCheck className="size-4" strokeWidth={1.8} />
          </span>
          {!collapsed && (
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-[14px] font-semibold">CareFlow</span>
              <span className="block truncate text-[12px] text-muted-foreground">Discharge coordination</span>
            </span>
          )}
        </Link>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 py-3" aria-label="Sections">
        <ul className="grid gap-0.5">
          <li>
            <Link href="/" className={item(path === "/")} aria-current={path === "/" ? "page" : undefined} title={collapsed ? "Dashboard" : undefined} onClick={onNavigate}>
              <LayoutDashboard className="size-[17px] shrink-0" strokeWidth={1.6} />
              {!collapsed && <span className="truncate">Dashboard</span>}
            </Link>
          </li>
          <li>
            <Link href="/patients" className={item(path.startsWith("/patients"))} aria-current={path.startsWith("/patients") ? "page" : undefined} title={collapsed ? "Patients" : undefined} onClick={onNavigate}>
              <Search className="size-[17px] shrink-0" strokeWidth={1.6} />
              {!collapsed && <span className="truncate">Patients</span>}
            </Link>
          </li>
        </ul>
        {!collapsed && (
          <div className="mt-5">
            <p className="px-2.5 pb-1.5 text-[12px] font-medium text-muted-foreground">Today&rsquo;s discharges</p>
            <ul className="grid gap-0.5">
              {cases.map((c) => {
                const href = `/case/${c.id}`;
                const active = path === href;
                return (
                  <li key={c.id}>
                    <Link href={href} className={item(active)} aria-current={active ? "page" : undefined} onClick={onNavigate}>
                      <span className="w-9 shrink-0 font-mono text-[12px] tabular">{c.bed}</span>
                      <span className="min-w-0 flex-1 truncate">{c.patient}</span>
                      <span className="sr-only">, {c.status}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </nav>

      {!collapsed && (
        <div className="m-2 rounded-lg border border-hairline bg-background p-3">
          <p className="text-[13px] font-medium">Prototype</p>
          <p className="mt-0.5 text-[12px] leading-5 text-muted-foreground">
            Synthetic patients only. Checkout readiness is decided by the workflow engine, never by AI.
          </p>
        </div>
      )}
      <ViewerSwitch collapsed={collapsed} viewer={viewer} people={people} />
    </>
  );
}

/** Demo-only identity switch (D-04). Cosmetic: every server action re-checks permissions. */
function ViewerSwitch({ collapsed, viewer, people }: { collapsed: boolean; viewer: ShellViewer; people: ShellViewer[] }) {
  const form = useRef<HTMLFormElement>(null);
  const initials = viewer.name
    .replace(/^(Dr\.|Nurse)\s+/, "")
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("");
  return (
    <form ref={form} action={signInAsAction} className={cn("flex items-center gap-2.5 border-t border-hairline p-3", collapsed && "justify-center")}>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-[12px] font-semibold" aria-hidden="true">
        {initials}
      </span>
      {!collapsed && (
        <label className="relative -my-1 min-w-0 flex-1 rounded-md py-1 leading-tight hover:bg-muted has-[select:focus-visible]:ring-2 has-[select:focus-visible]:ring-ring">
          <span className="block text-[12px] text-muted-foreground">Viewing as</span>
          {/* The name wraps instead of being cut off; the real select sits invisibly on top so it still works with keyboard and screen readers. */}
          <span aria-hidden="true" className="block break-words text-[13px] font-medium leading-snug">
            {viewer.name}
          </span>
          <select
            name="uid"
            defaultValue={viewer.id}
            onChange={() => form.current?.requestSubmit()}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          >
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}, {p.roleLabel}
              </option>
            ))}
          </select>
        </label>
      )}
      <noscript>
        <button type="submit" className="rounded-md border border-hairline px-2 py-1 text-[12px]">
          Switch
        </button>
      </noscript>
    </form>
  );
}
