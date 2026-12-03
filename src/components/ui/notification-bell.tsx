"use client";
/**
 * FR-10 / BUILD-PLAN 5.4: in-app notifications (D-09). The feed is derived and de-duplicated on the server
 * (src/lib/notify, AC-10.4). Unread is said in words ("New") and counted, never colour alone (B-07).
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { markNotificationsReadAction } from "../../server/actions";
import { Icon } from "./icons";

export interface BellItem {
  key: string;
  caseId: string | null;
  text: string;
  /** Pre-formatted on the server (IST). */
  atLabel: string;
  read: boolean;
}

export function NotificationBell({ unread, items }: { unread: number; items: BellItem[] }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onClick = (e: MouseEvent) => root.current && !root.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  const markRead = (keys: string[], then?: () => void) =>
    start(async () => {
      setError(null);
      try {
        const r = await markNotificationsReadAction(keys);
        if (!r.ok) {
          setError(r.message);
          return;
        }
        router.refresh();
        then?.();
      } catch {
        setError("The server could not be reached. Nothing was marked read.");
      }
    });

  const unreadKeys = items.filter((n) => !n.read).map((n) => n.key);
  const label = unread === 0 ? "Notifications, none new" : `Notifications, ${unread} new`;

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-hairline px-2 text-sm hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink"
      >
        <Icon name="bell" />
        {unread > 0 ? (
          <span className="font-mono text-[12px] tabular">
            {unread} <span className="font-sans">new</span>
          </span>
        ) : null}
      </button>
      {open ? (
        <div
          id={panelId}
          role="region"
          aria-label="Your notifications"
          className="absolute right-0 z-40 mt-2 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-md border border-hairline bg-surface"
        >
          <div className="flex items-center justify-between gap-2 border-b border-hairline px-4 py-2.5">
            <p className="text-sm font-medium">Notifications</p>
            {unreadKeys.length > 0 ? (
              <button type="button" disabled={pending} onClick={() => markRead(unreadKeys)} className="text-sm underline underline-offset-2 disabled:opacity-60">
                {pending ? "Marking…" : "Mark all read"}
              </button>
            ) : null}
          </div>
          {items.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground">Nothing for you yet. You are told here when a task is assigned to you or a case you follow changes.</p>
          ) : (
            <ol className="max-h-[60vh] divide-y divide-hairline overflow-y-auto">
              {items.map((n) => (
                <li key={n.key} className="px-4 py-3 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <p className={n.read ? "text-muted-foreground" : ""}>
                      {!n.read ? <span className="mr-1.5 rounded-sm border border-hairline-strong px-1 text-[11px] font-medium">New</span> : null}
                      {n.text}
                    </p>
                    <span className="shrink-0 font-mono text-[12px] tabular text-muted-foreground">{n.atLabel}</span>
                  </div>
                  {n.caseId ? (
                    <Link
                      href={`/case/${n.caseId}`}
                      onClick={() => {
                        setOpen(false);
                        if (!n.read) markRead([n.key]);
                      }}
                      className="mt-1 inline-block font-mono text-[12px] underline underline-offset-2"
                    >
                      Open {n.caseId}
                    </Link>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
          {error ? (
            <p role="alert" className="border-t border-hairline px-4 py-2 text-sm text-risk">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
