/**
 * Deterministic guards around model output. They run on every result (live, recorded, fixture).
 * - requiredMissing(): facts the code KNOWS are absent, so the "missing" list never depends on the model (AC-05.5).
 * - claimViolations(): rejects text that asserts a decision the record does not support (B-01, B-02, B-03).
 */
import type { AiFeature, FeatureInput } from "./schemas";

type AnyInput = { [F in AiFeature]: { feature: F; input: FeatureInput<F> } }[AiFeature];

export function requiredMissing(x: AnyInput): string[] {
  const out: string[] = [];
  switch (x.feature) {
    case "discharge_summary_draft": {
      const i = x.input;
      if (!i.admission.admittedOn) out.push("admission date");
      if (!i.admission.attendingDoctor) out.push("attending doctor");
      // With free-text doctor notes the model judges what is missing from them; without notes these are certainly absent.
      const notes = (i.clinicalNotes ?? []).some((n) => n.trim());
      if (!i.diagnoses?.length && !notes) out.push("diagnoses");
      if (!i.medications?.length && !notes) out.push("discharge medications");
      for (const m of i.medications ?? []) {
        if (!m.dose) out.push(`discharge medications: dose for ${m.name}`);
        if (!m.frequency) out.push(`discharge medications: frequency for ${m.name}`);
      }
      if (!i.followUp && !notes) out.push("follow-up plan");
      break;
    }
    case "nursing_pending_summary":
      for (const it of x.input.items) {
        if (it.status === "cannot_complete" && !it.reason) out.push(`reason why "${it.label}" cannot be completed`);
      }
      break;
    case "billing_explanation":
      if (!x.input.charges.length) out.push("itemised charges");
      break;
    case "patient_status":
      if (!x.input.approvedDocuments.length) out.push("approved discharge documents (none approved yet)");
      break;
    case "coordination_summary":
      for (const a of x.input.activities) {
        // Unassigned tasks sit in their department's queue, so a missing assignee is not a gap.
        if (a.status === "blocked" && !a.reason) out.push(`reason for blocked activity "${a.title}"`);
      }
      break;
  }
  return out;
}

export function mergeMissing(fromCode: string[], fromModel: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of [...fromCode, ...fromModel]) {
    const k = m.trim().toLowerCase();
    if (k && !seen.has(k)) {
      seen.add(k);
      out.push(m.trim());
    }
  }
  return out;
}

const NEGATION = /\b(not|no|isn't|aren't|hasn't|haven't|yet to|awaiting|pending|until|before|cannot|can't|unless|once|after|still needs?|requires?)\b/i;

function hasAssertion(text: string, re: RegExp): boolean {
  for (const m of text.matchAll(new RegExp(re.source, "gi"))) {
    // Negation just before the phrase, or inside it ("payment ... not yet verified"), means it is not an assertion.
    const before = text.slice(Math.max(0, (m.index ?? 0) - 30), m.index);
    if (!NEGATION.test(before) && !NEGATION.test(m[0])) return true;
  }
  return false;
}

/** Returns human-readable violations; empty = OK. */
export function claimViolations(x: AnyInput, outputText: string): string[] {
  const v: string[] = [];
  const t = outputText;

  // Never, in any feature: the AI acting as decider.
  if (/\b(I|we) (have |hereby )?(approved|cleared|signed|verified|discharged)\b/i.test(t)) v.push("AI claims to have made a decision");
  if (hasAssertion(t, /\b(medically fit|fit for discharge)\b/)) v.push("asserts medical fitness");
  if (hasAssertion(t, /\b(you are|you have been|patient (is|has been|was)) discharged\b/)) v.push("asserts discharge");

  const ready = x.feature === "coordination_summary" && x.input.readiness.ready;
  if (!ready && hasAssertion(t, /\bready (for|to) (checkout|check-out|discharge|leave|go home)\b/)) v.push("asserts readiness not given by the engine");

  const nursingGranted = x.feature === "nursing_pending_summary" && x.input.clearance === "granted";
  if (!nursingGranted && hasAssertion(t, /\bnursing clearance (is |has been )?(granted|given|complete)\b/)) v.push("asserts nursing clearance");

  const financialGranted = x.feature === "billing_explanation" && x.input.financialClearance === "granted";
  if (!financialGranted && hasAssertion(t, /\bfinancial(ly)? clear(ance (is |has been )?(granted|given)|ed)\b/)) v.push("asserts financial clearance");

  const hasVerified = x.feature === "billing_explanation" && x.input.payments.some((p) => p.status === "verified");
  if (!hasVerified && hasAssertion(t, /\bpayment\b(?:[^.]|\.(?=\d)){0,40}?\b(received|verified|confirmed)\b/)) v.push("asserts payment received without a verified payment");
  const settled = x.feature === "billing_explanation" && x.input.outstandingMinor <= 0;
  if (!settled && hasAssertion(t, /\b(fully paid|paid in full|nothing (is )?outstanding|bill (is )?settled)\b/)) v.push("asserts bill settled");

  if (x.feature === "discharge_summary_draft" && hasAssertion(t, /\b(this|the) (summary|document) (is|has been) (approved|signed|final)\b/))
    v.push("asserts the draft is approved");

  return v;
}

/** Rupee amounts written in text ("₹17,250.00", "₹ 5,000") → minor units. */
function amountsIn(text: string): number[] {
  return [...text.matchAll(/₹\s?([\d,]+(?:\.\d{1,2})?)/g)].map((m) => Math.round(Number(m[1].replace(/,/g, "")) * 100));
}

/**
 * Structural checks against the record (B-01, AC-08.4). They make a stale or invented answer fail visibly
 * ("rejected by safety checks") instead of showing wrong facts. Applies to fixtures too.
 */
export function recordViolations(x: AnyInput, output: unknown): string[] {
  const v: string[] = [];
  switch (x.feature) {
    case "coordination_summary": {
      const o = output as { blockers: string[] };
      const n = x.input.readiness.ready ? 0 : x.input.readiness.reasons.length;
      if (o.blockers.length !== n) v.push(`lists ${o.blockers.length} blockers; the engine has ${n}`);
      break;
    }
    case "nursing_pending_summary": {
      const o = output as { pendingItems: string[] };
      const open = x.input.items.filter((i) => i.status === "pending" || i.status === "cannot_complete");
      if (o.pendingItems.length !== open.length) v.push(`lists ${o.pendingItems.length} pending items; the checklist has ${open.length}`);
      for (const p of o.pendingItems) {
        if (!open.some((i) => p.toLowerCase().includes(i.label.toLowerCase()))) v.push(`"${p}" is not an open checklist item`);
      }
      break;
    }
    case "billing_explanation": {
      const i = x.input;
      const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
      const by = (s: string) => i.payments.filter((p) => p.status === s).map((p) => p.amountMinor);
      const allowed = new Set([
        ...i.charges.map((c) => c.amountMinor),
        ...i.payments.map((p) => p.amountMinor),
        sum(i.charges.map((c) => c.amountMinor)),
        sum(by("verified")),
        sum(by("unverified")),
        Math.abs(i.outstandingMinor),
        0,
      ]);
      for (const a of amountsIn(allOutputText(output))) if (!allowed.has(a)) v.push(`amount ₹${(a / 100).toFixed(2)} is not in the record`);
      break;
    }
  }
  return v;
}

function allOutputText(v: unknown): string {
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v.map(allOutputText).join("\n");
  if (v && typeof v === "object") return Object.values(v).map(allOutputText).join("\n");
  return "";
}
