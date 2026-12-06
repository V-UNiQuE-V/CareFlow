import Link from "next/link";
import { CaseReadError, CaseSubpage } from "../../../../../components/case/case-subpage";
import { when } from "../../../../../components/case/format";
import { cn } from "@/lib/utils";
import { getCaseHistoryAction } from "../../../../../server/actions";
import type { HistoryEntry } from "../../../../../server/history";
import { loadCasePage } from "../load";

export const metadata = { title: "History, CareFlow" };

const AREAS: { key: HistoryEntry["area"] | "all"; label: string }[] = [
  { key: "all", label: "Everything" },
  { key: "case", label: "Case" },
  { key: "task", label: "Tasks" },
  { key: "document", label: "Documents" },
  { key: "nursing", label: "Nursing" },
  { key: "billing", label: "Billing" },
  { key: "access", label: "Refused attempts" },
];

/** FR-12, BUILD-PLAN 3.4: who did what, to which item, when; newest first, from the append-only audit log. */
export default async function HistoryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ area?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  // Both reads only need the route id, so run them together (each is a round trip to the remote database).
  const [page, r] = await Promise.all([loadCasePage(id), getCaseHistoryAction(id)]);
  if (!page.ok) return <CaseReadError message={page.message} />;
  const { view } = page;
  if (!r.ok) return <CaseReadError message={r.message} />;

  const area = AREAS.find((a) => a.key === sp.area)?.key ?? "all";
  const rows = area === "all" ? r.data : r.data.filter((e) => e.area === area);
  const count = (k: (typeof AREAS)[number]["key"]) => (k === "all" ? r.data.length : r.data.filter((e) => e.area === k).length);
  const asOf = new Date().toISOString();

  return (
    <CaseSubpage view={view} section="history" title="History" intro="Every change to this case, who made it and when. Entries are never edited or removed.">
      <nav aria-label="Filter history">
        <ul className="flex flex-wrap gap-2">
          {AREAS.map((a) => {
            const n = count(a.key);
            if (a.key !== "all" && n === 0) return null;
            const active = a.key === area;
            return (
              <li key={a.key}>
                <Link
                  href={a.key === "all" ? "?" : `?area=${a.key}`}
                  aria-current={active ? "page" : undefined}
                  className={cn("inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm", active ? "border-ink bg-surface font-medium" : "border-hairline bg-surface text-muted-foreground hover:text-ink")}
                >
                  {a.label} <span className="font-mono text-[12px] tabular">{n}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <ol aria-label="Case history, newest first" className="divide-y divide-hairline overflow-hidden rounded-md border border-hairline bg-surface">
        {rows.map((e) => (
          <li key={e.seq} className="grid gap-x-4 gap-y-0.5 px-5 py-3 text-sm sm:grid-cols-[8.5rem_minmax(0,1fr)]">
            <span className="font-mono text-[12px] tabular text-muted-foreground">{when(e.at, asOf)}</span>
            <div className="min-w-0">
              <p>{e.what}</p>
              <p className="text-muted-foreground">{e.actor}</p>
              {e.reason ? (
                <p>
                  <span className="text-muted-foreground">Reason: </span>
                  {e.reason}
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </CaseSubpage>
  );
}
