"use client";
/**
 * Nursing / financial clearance (AC-06.3, AC-07.4). The grant button is offered only to the role that grants it;
 * whether it is allowed is the server's and engine's call. `blockers` are shown so the user knows why first,
 * but the server re-checks and its refusal (with the engine's reasons) is what the notice shows.
 */
import { useState } from "react";
import { VoiceTextarea } from "./voice-textarea";
import type { ClearanceView } from "../../server/view-types";
import { grantFinancialClearanceAction, revokeFinancialClearanceAction, revokeNursingClearanceAction, submitNursingClearanceAction } from "../../server/actions";
import { Button } from "../ui/button";
import { Icon } from "../ui/icons";
import { ActionNotice, Field, FIELD, useCaseAction } from "./action-ui";
import { when } from "./format";

const COPY = {
  nursing: { title: "Nursing clearance", grant: "Submit nursing clearance", granted: "Nursing clearance submitted.", role: "a nurse" },
  financial: { title: "Financial clearance", grant: "Grant financial clearance", granted: "Financial clearance granted.", role: "billing" },
} as const;

export function ClearanceBlock({ caseId, clearance, asOf, canAct, blockers }: { caseId: string; clearance: ClearanceView; asOf: string; canAct: boolean; blockers: string[] }) {
  const kind = clearance.kind as "nursing" | "financial";
  const copy = COPY[kind];
  const act = useCaseAction();
  const [revoking, setRevoking] = useState(false);
  const [reason, setReason] = useState("");
  const granted = clearance.status === "granted";

  const grant = () => act.run(() => (kind === "nursing" ? submitNursingClearanceAction({ caseId }) : grantFinancialClearanceAction({ caseId })), copy.granted);
  const revoke = async () => {
    const ok = await act.run(
      () => (kind === "nursing" ? revokeNursingClearanceAction({ caseId, reason }) : revokeFinancialClearanceAction({ caseId, reason })),
      `${copy.title} revoked. The case is no longer counted as cleared here.`,
    );
    if (ok) {
      setRevoking(false);
      setReason("");
    }
  };

  return (
    <section aria-labelledby={`clr-${kind}`} className="space-y-3">
      <h2 id={`clr-${kind}`} className="font-display text-[28px] leading-[1.1]">
        {copy.title}
      </h2>
      <div className="space-y-3 rounded-md border border-hairline bg-surface px-5 py-4">
        {granted && clearance.decided ? (
          <p className="flex items-start gap-2 text-sm">
            <Icon name="circle-check" size={16} className="mt-0.5" />
            <span>
              Cleared by <span className="signature">{clearance.decided.by}</span> at{" "}
              <span className="font-mono text-[0.92em] tabular">{when(clearance.decided.at, asOf)}</span>
            </span>
          </p>
        ) : clearance.status === "not_applicable" ? (
          <p className="text-sm">Not applicable for this case{clearance.reason ? `: ${clearance.reason}` : "."}</p>
        ) : (
          <>
            <p className="flex items-start gap-2 text-sm">
              <Icon name="circle-dashed" size={16} className="mt-0.5" />
              <span>
                Not cleared yet{clearance.status === "revoked" && clearance.reason ? `. Last revoked: ${clearance.reason}` : "."}
              </span>
            </p>
            {blockers.length ? (
              <div className="text-sm">
                <p className="text-muted-foreground">Still open before it can be given:</p>
                <ul className="mt-1 list-disc pl-5">
                  {blockers.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        )}

        {canAct && !granted && clearance.status !== "not_applicable" ? (
          <Button onClick={grant} disabled={act.pending || blockers.length > 0}>
            {act.pending ? "Saving…" : copy.grant}
          </Button>
        ) : null}

        {canAct && granted ? (
          revoking ? (
            <div className="space-y-2">
              <Field label="Why is this clearance withdrawn?" hint="Kept in the case history with your name and the time.">
                {(id) => <VoiceTextarea id={id} rows={2} className={FIELD} value={reason} onValueChange={setReason} />}
              </Field>
              <div className="flex gap-2">
                <Button variant="outline" onClick={revoke} disabled={act.pending}>
                  {act.pending ? "Revoking…" : `Revoke ${copy.title.toLowerCase()}`}
                </Button>
                <Button variant="ghost" onClick={() => setRevoking(false)} disabled={act.pending}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="outline" onClick={() => setRevoking(true)}>
              Revoke with a reason…
            </Button>
          )
        ) : null}

        {!canAct ? <p className="text-sm text-muted-foreground">Only {copy.role} can give or withdraw this clearance.</p> : null}
        <ActionNotice outcome={act.outcome} />
      </div>
    </section>
  );
}
