import { DEPARTMENT_LABEL } from "../../lib/workflow";
import { Icon } from "../ui/icons";
import { when } from "./format";
import type { SignOffLine, SignOffSheet as Sheet } from "./sign-off";

/**
 * "Why not ready" drawn as the paper discharge slip (FR-08, AC-08.3). Every unmet line is an empty signature
 * line carrying the engine's own reason and the department it waits on. Nothing here decides readiness.
 */
export function SignOffSheet({ sheet, asOf, discharged }: { sheet: Sheet; asOf: string; discharged: { by: string; at: string } | null }) {
  return (
    <section aria-labelledby="signoff" className="overflow-hidden rounded-lg border border-hairline bg-surface shadow-[0_1px_2px_rgb(9_9_11/0.04)]">
      <header className="border-b border-hairline px-5 pb-4 pt-5">
        <h2 id="signoff" className="font-display text-[28px] leading-[1.1]">
          Discharge sign-off
        </h2>
        <Verdict sheet={sheet} discharged={discharged} asOf={asOf} />
      </header>

      {sheet.holds.length > 0 ? (
        <div className="border-b border-hairline bg-risk-soft px-5 py-4">
          <p className="flex items-center gap-2 font-semibold text-risk">
            <Icon name="octagon-pause" />
            On hold until {sheet.holds.length === 1 ? "this is" : "these are"} resolved
          </p>
          <ul className="mt-2 space-y-2">
            {sheet.holds.map((h) => (
              <li key={h.activityId ?? h.message} className="text-sm">
                {h.message}
                <span className="block text-muted-foreground">Waiting on {DEPARTMENT_LABEL[h.owner]}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <ol className="px-5 py-2">
        {sheet.lines.map((l) => (
          <Line key={l.id} line={l} asOf={asOf} />
        ))}
      </ol>

      <p className="border-t border-hairline px-5 py-3 text-xs text-muted-foreground">
        Checked by the workflow engine against the hospital&rsquo;s discharge rules at {when(asOf, asOf)}.
      </p>
    </section>
  );
}

function Verdict({ sheet, discharged, asOf }: { sheet: Sheet; discharged: { by: string; at: string } | null; asOf: string }) {
  if (discharged) {
    return (
      <p className="mt-2 flex items-start gap-2">
        <Icon name="house" className="mt-0.5" />
        <span>
          Discharged by <span className="signature">{discharged.by}</span> at <span className="font-mono text-[0.92em] tabular">{when(discharged.at, asOf)}</span>. The record is locked.
        </span>
      </p>
    );
  }
  if (sheet.notEvaluable) {
    // The engine's own words first (AC-08.3); the sentence after it only explains what that status means.
    const explain: Partial<Record<Sheet["status"], string>> = {
      requested: "No department has started on it yet, so nothing can be signed. Every line below is still open.",
      draft: "The doctor has not submitted the request yet.",
      cancelled: sheet.statusReason ? `Reason: ${sheet.statusReason}` : "",
    };
    return (
      <p className="mt-2 flex items-start gap-2">
        <Icon name="inbox" className="mt-0.5" />
        <span>
          <span className="font-semibold">{sheet.notEvaluable.message}.</span>{" "}
          <span className="text-muted-foreground">{explain[sheet.status] ?? "It cannot be checked for checkout in this state."}</span>
          <span className="mt-1 block text-[13px] text-muted-foreground">Waiting on {DEPARTMENT_LABEL[sheet.notEvaluable.owner]}</span>
        </span>
      </p>
    );
  }
  if (sheet.ready) {
    return (
      <p className="mt-2 flex items-start gap-2 text-good">
        <Icon name="door-open" className="mt-0.5" />
        <span className="font-semibold">Ready for checkout. Every sign-off is in place; the discharge desk confirms it.</span>
      </p>
    );
  }
  return (
    <p className="mt-2 flex items-start gap-2">
      <Icon name="circle-dashed" className="mt-0.5 text-warn" />
      <span>
        <span className="font-semibold">Not ready for checkout.</span>{" "}
        {sheet.missingCount} {sheet.missingCount === 1 ? "item is" : "items are"} missing.
      </span>
    </p>
  );
}

function Line({ line, asOf }: { line: SignOffLine; asOf: string }) {
  return (
    <li className="grid grid-cols-[18px_1fr] gap-x-3 border-b border-hairline py-3 last:border-b-0">
      <Icon name={line.met ? "circle-check" : "circle-dashed"} className={`mt-0.5 ${line.met ? "text-good" : "text-muted-foreground"}`} />
      <div className="min-w-0">
        <p className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="font-semibold">{line.label}</span>
          {line.met ? <span className="text-sm text-muted-foreground">{line.id === "mandatory_activities_closed" ? "All departments" : DEPARTMENT_LABEL[line.owner]}</span> : null}
        </p>
        {line.met ? (
          <p className="mt-1 text-sm">
            {line.signed ? (
              <>
                <span className="sr-only">Signed by </span>
                <span className="signature">{line.signed.by}</span>
                <span className="font-mono tabular text-muted-foreground"> at {when(line.signed.at, asOf)}</span>
              </>
            ) : (
              <span className="text-muted-foreground">{line.note ?? "Done"}</span>
            )}
          </p>
        ) : (
          <div className="mt-1">
            <ul className="space-y-1 text-sm">
              {line.reasons.length > 0 ? (
                line.reasons.map((r) => <li key={r.activityId ?? r.message}>{r.message}</li>)
              ) : (
                <li className="text-muted-foreground">Not started</li>
              )}
            </ul>
            <p className="sign-line mt-3 pb-1 text-sm text-muted-foreground">
              Waiting on {line.waitingOn.map((d) => DEPARTMENT_LABEL[d]).join(" and ")}
            </p>
          </div>
        )}
      </div>
    </li>
  );
}
