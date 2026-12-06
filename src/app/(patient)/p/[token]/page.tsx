import { when } from "../../../../components/case/format";
import { AiDraftLabel } from "../../../../components/ui/badges";
import { Icon } from "../../../../components/ui/icons";
import { getDb } from "../../../../db/client";
import { aiAvailability } from "../../../../lib/llm";
import { getPatientView } from "../../../../server/patient";
import { ExplainForPatient } from "./explain";

// AI drafts can take a while on a free model; allow the server action to finish.
export const maxDuration = 60;

export const metadata = { title: "Your discharge, CareFlow", robots: { index: false } };

/** FR-09 / BUILD-PLAN 5.5: read-only patient view via the synthetic access link (Q-14). */
export default async function PatientPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const r = await getPatientView(getDb(), token);
  if (!r.ok) {
    return (
      <div role="alert" className="space-y-2">
        <h1 className="font-display text-[36px] leading-[1.05]">We could not open this page</h1>
        <p className="text-muted-foreground">{r.code === "not_found" || r.code === "forbidden" ? "This link is not valid any more. Please ask the ward desk for a new one." : r.message}</p>
      </div>
    );
  }
  const v = r.data;
  const asOf = new Date().toISOString();
  const done = v.steps.filter((s) => s.state === "done").length;

  return (
    <div className="space-y-10">
      <div className="space-y-2">
        <p className="text-muted-foreground">Hello {v.patientName}</p>
        <h1 className="font-display text-[40px] leading-[1.05]">{v.discharged ? "You have been discharged" : "Your discharge is being prepared"}</h1>
        <p className="text-sm text-muted-foreground">
          Case <span className="font-mono">{v.caseId}</span>
          {v.discharged ? (
            <>
              , confirmed by the discharge desk at <span className="font-mono tabular">{when(v.discharged.at, asOf)}</span> IST
            </>
          ) : null}
        </p>
      </div>

      <section aria-labelledby="steps" className="space-y-3">
        <h2 id="steps" className="text-base font-medium">
          Steps before you leave <span className="font-mono text-[13px] tabular text-muted-foreground">{done} of {v.steps.length} done</span>
        </h2>
        <ol className="divide-y divide-hairline overflow-hidden rounded-md border border-hairline bg-surface">
          {v.steps.map((s) => (
            <li key={s.label} className="flex items-center justify-between gap-3 px-5 py-3">
              <span>{s.label}</span>
              <span className="inline-flex shrink-0 items-center gap-1.5 text-sm">
                <Icon name={s.state === "done" ? "circle-check" : "circle-dashed"} />
                {s.state === "done" ? "Done" : "Not yet"}
              </span>
            </li>
          ))}
        </ol>
      </section>

      <ExplainForPatient token={token} available={aiAvailability() !== "off"} sample={aiAvailability() === "sample"} />

      <section aria-labelledby="docs" className="space-y-3">
        <h2 id="docs" className="text-base font-medium">
          Your documents
        </h2>
        {v.documents.length === 0 ? (
          <p className="rounded-md border border-hairline bg-surface px-5 py-4 text-sm text-muted-foreground">
            Your documents appear here once your doctor has approved them.
          </p>
        ) : (
          v.documents.map((d) => (
            <article key={d.kind} className="space-y-2 rounded-md border border-hairline bg-surface px-5 py-4">
              <h3 className="font-display text-[24px] leading-[1.1]">{d.title}</h3>
              <p className="text-sm text-muted-foreground">
                Approved by <span className="signature">{d.approvedBy}</span> at <span className="font-mono tabular">{when(d.approvedAt, asOf)}</span> IST
              </p>
              {d.aiAssisted ? <AiDraftLabel approved /> : null}
              <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{d.body}</p>
            </article>
          ))
        )}
      </section>
    </div>
  );
}
