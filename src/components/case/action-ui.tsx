"use client";
/**
 * Shared mutation plumbing for the P4 department screens (B-06, DESIGN-SYSTEM §1.5):
 *  - success is shown only when the server said `ok: true`; the page then re-reads from the server;
 *  - a failure shows the server's plain message (and the engine's reasons) and the form keeps what was typed;
 *  - a thrown network error is a failure too, never a silent success.
 */
import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type ReactNode } from "react";
import { DEPARTMENT_LABEL, type UnmetReason } from "../../lib/workflow";
import { cn } from "@/lib/utils";
import { Icon } from "../ui/icons";

type Result = { ok: true; data?: unknown } | { ok: false; message: string; reasons?: UnmetReason[] };
export type Outcome = { ok: true; message: string } | { ok: false; message: string; reasons?: UnmetReason[] };

/**
 * Runs one server action. `run` resolves true on success so the caller can clear its own inputs;
 * on failure the inputs are untouched (they live in the caller's state).
 */
export function useCaseAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  function run(call: () => Promise<Result>, success: string): Promise<boolean> {
    setOutcome(null);
    return new Promise((resolve) => {
      start(async () => {
        try {
          const r = await call();
          if (r.ok) {
            setOutcome({ ok: true, message: success });
            router.refresh();
            resolve(true);
          } else {
            setOutcome({ ok: false, message: r.message, reasons: r.reasons });
            resolve(false);
          }
        } catch {
          setOutcome({ ok: false, message: "The server could not be reached; nothing was saved. Your input is kept, try again." });
          resolve(false);
        }
      });
    });
  }

  /** Show a client-side refusal (e.g. an amount that does not parse) the same way as a server one. */
  const refuse = (message: string) => setOutcome({ ok: false, message });

  return { pending, outcome, run, refuse, clear: () => setOutcome(null) };
}

/** The result line under a form. Words + icon, never colour alone. */
export function ActionNotice({ outcome, className }: { outcome: Outcome | null; className?: string }) {
  if (!outcome) return null;
  if (outcome.ok) {
    return (
      <p role="status" className={cn("status tone-done", className)}>
        <Icon name="circle-check" size={14} />
        <span>{outcome.message}</span>
      </p>
    );
  }
  return (
    <div role="alert" className={cn("rounded-md bg-risk-soft px-3 py-2 text-sm", className)}>
      <p className="flex items-start gap-2 font-semibold text-risk">
        <Icon name="octagon-alert" size={16} className="mt-0.5" />
        <span>Not saved. {outcome.message}</span>
      </p>
      {outcome.reasons?.length ? (
        <ul className="mt-1 list-disc pl-8">
          {outcome.reasons.map((r) => (
            <li key={r.requirementId + r.message}>
              {r.message}
              {r.owner ? <span className="text-muted-foreground">, waiting on {DEPARTMENT_LABEL[r.owner]}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export const FIELD =
  "w-full rounded-md border border-hairline-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink disabled:opacity-60";

/** Label above its control (proximity). `hint` sits under the label, not as a placeholder. */
export function Field({ label, hint, children, className }: { label: string; hint?: string; children: (id: string) => ReactNode; className?: string }) {
  const id = useId();
  return (
    <div className={cn("space-y-1", className)}>
      <label htmlFor={id} className="block text-[13px] font-medium">
        {label}
      </label>
      {hint ? <p className="text-[12px] text-muted-foreground">{hint}</p> : null}
      {children(id)}
    </div>
  );
}
