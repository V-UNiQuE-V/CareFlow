import Link from "next/link";
import { when } from "../../../components/case/format";
import { CaseStatusBadge, StatusPill } from "../../../components/ui/badges";
import { PATIENT_FLAG } from "../../../components/ui/status";
import { decide } from "../../../lib/auth/permissions";
import { getCurrentUser } from "../../../lib/auth/session";
import { searchPatientsAction } from "../../../server/actions";
import { NewRequest } from "./new-request";

export const metadata = { title: "Patients, CareFlow" };

const FIELD_WORDS: Record<string, string> = { fullName: "name", dateOfBirth: "date of birth", sex: "sex" };

/** FR-02 + FR-03, BUILD-PLAN 3.1: find a patient or admission; a doctor starts the discharge request from here. */
export default async function PatientsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const [user, r] = await Promise.all([getCurrentUser(), searchPatientsAction(q)]);
  const canRequest = decide(user ?? undefined, "case.create").allowed;
  const asOf = new Date().toISOString();

  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-6 px-4 py-8 md:px-8">
      <div className="space-y-2">
        <h1 className="font-display text-[40px] leading-[1] md:text-[48px]">Patients</h1>
        <p className="max-w-[68ch] text-[15px] text-muted-foreground">
          {canRequest
            ? "Find the patient, check it is the right admission, then start the discharge request."
            : "Find a patient by name, MRN or admission number. Only a doctor can start a discharge request."}
        </p>
      </div>

      <form role="search" action="/patients" className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <label htmlFor="q" className="block text-[13px] font-medium">
            Name, MRN or admission number
          </label>
          <input
            id="q"
            name="q"
            defaultValue={q}
            autoComplete="off"
            className="w-full rounded-md border border-hairline-strong bg-surface px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ink"
          />
        </div>
        <button type="submit" className="h-9 rounded-lg border border-hairline-strong bg-surface px-3 text-sm font-medium hover:bg-surface-2">
          Search
        </button>
      </form>

      {!r.ok ? (
        <p role="alert" className="rounded-md bg-risk-soft px-3 py-2 text-sm">
          {r.message}
        </p>
      ) : (
        <section aria-labelledby="results" className="space-y-3">
          <h2 id="results" className="text-base font-medium">
            {q ? (
              <>
                {r.data.length} {r.data.length === 1 ? "patient matches" : "patients match"} <span className="font-mono text-[13px]">&ldquo;{q}&rdquo;</span>
              </>
            ) : (
              `${r.data.length} patients currently admitted`
            )}
          </h2>
          {r.data.length === 0 ? (
            <p className="rounded-md border border-hairline bg-surface px-5 py-4 text-sm text-muted-foreground">No patient found. Check the spelling, or search by MRN or admission number.</p>
          ) : (
            <ul className="space-y-3">
              {r.data.map((p) => (
                <li key={p.id} className="rounded-md border border-hairline bg-surface">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 px-5 pt-4">
                    <div>
                      <h3 className="text-[17px] font-medium">{p.name}</h3>
                      <p className="text-sm text-muted-foreground">
                        <span className="font-mono text-[13px] tabular">{p.mrn}</span>
                        {p.dateOfBirth ? (
                          <>
                            {" "}
                            · born <span className="font-mono text-[13px] tabular">{p.dateOfBirth}</span>
                          </>
                        ) : null}
                        {p.sex ? ` · ${p.sex}` : null}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {p.flags.map((f) => (
                        <StatusPill key={f} meta={PATIENT_FLAG[f]} />
                      ))}
                    </div>
                  </div>
                  {p.flags.includes("possible_duplicate") ? (
                    <p className="px-5 pt-2 text-sm">Another record has the same name and date of birth. Check the MRN before acting; records are never merged automatically.</p>
                  ) : null}
                  {p.missing.length ? <p className="px-5 pt-2 text-sm">Missing: {p.missing.map((m) => FIELD_WORDS[m] ?? m).join(", ")}.</p> : null}
                  <ul className="mt-3 divide-y divide-hairline border-t border-hairline">
                    {p.admissions.map((a) => (
                      <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 py-3">
                        <div className="flex min-w-0 items-start gap-3">
                          {a.bed ? (
                            <span className="inline-flex min-w-14 flex-col rounded-md border border-hairline bg-surface-2 px-2 py-1 leading-tight">
                              <span className="font-mono text-[13px] font-medium tabular">{a.bed}</span>
                              <span className="text-[11px] text-muted-foreground">{a.ward}</span>
                            </span>
                          ) : null}
                          <div className="text-sm">
                            <p>
                              <span className="font-mono text-[13px] tabular">{a.admissionNo}</span> · admitted{" "}
                              <span className="font-mono text-[13px] tabular">{when(a.admittedAt, asOf)}</span>
                            </p>
                            <p className="text-muted-foreground">
                              {a.status === "active" ? "Current admission" : a.status === "discharged" ? "Past admission, discharged" : "Admission cancelled"}
                              {a.attendingDoctor ? `, attending ${a.attendingDoctor}` : ""}
                            </p>
                          </div>
                        </div>
                        {a.openCase ? (
                          <Link href={`/case/${encodeURIComponent(a.openCase.id)}`} className="inline-flex items-center gap-2 text-sm underline underline-offset-2">
                            <span className="font-mono text-[13px]">{a.openCase.id}</span>
                            <CaseStatusBadge status={a.openCase.status} />
                          </Link>
                        ) : a.status === "active" && canRequest ? (
                          <NewRequest admissionId={a.id} patient={p.name} admissionNo={a.admissionNo} flagged={p.flags.length > 0} />
                        ) : a.status === "active" ? (
                          <span className="text-sm text-muted-foreground">No discharge request yet</span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
