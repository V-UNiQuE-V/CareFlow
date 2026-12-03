/**
 * BUILD-PLAN 5.7: record AI fixtures for the synthetic demo case CF-DEMO-001 (owner-approved step, D-44).
 *
 *   npx tsx --env-file=.env tools/record-fixtures.ts --yes
 *   (needs LLM_PROVIDER=groq|openrouter|anthropic and that provider's key in .env; LLM_MODEL optionally)
 *
 * What it does: seeds a throw-away database (data/record.db), calls each AI feature for the demo case in each demo state
 * (requested, then in progress), and keeps a recording only if it passes every guard. Recordings go to a temp folder first;
 * a feature's hand-written fixture is replaced only when ALL of its states were recorded, so a weak or failing model
 * can never leave a feature with no fixture. Only synthetic data is sent (B-08). Keys are never printed or written.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createDb, migrateDb } from "../src/db/client";
import { seed } from "../data/seed/seed-data";
import { getLlmMode, getProvider, hasApiKey, type AiFeature } from "../src/lib/llm";
import { draftDischargeSummaryWithAi, summariseForStaff } from "../src/server/assist";
import { explainForPatient } from "../src/server/patient";

if (!process.argv.includes("--yes")) {
  console.error("This sends the synthetic demo case to an external AI provider. Re-run with --yes to confirm.");
  process.exit(2);
}
const provider = getProvider();
if (!hasApiKey()) {
  console.error(`No key for provider "${provider}" in the environment (see LLM_PROVIDER / its *_API_KEY). Nothing sent.`);
  process.exit(2);
}

const FIXTURES = path.join(process.cwd(), "fixtures", "llm");
const TMP = path.join(process.cwd(), "data", "record-fixtures");
rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });
process.env.LLM_FIXTURE_DIR = TMP; // recordings go here first

const DB_FILE = "data/record.db";
for (const f of [DB_FILE, `${DB_FILE}-wal`, `${DB_FILE}-shm`]) if (existsSync(f)) rmSync(f);
const db = createDb(`file:${DB_FILE}`);
await migrateDb(db);
const { demoCaseId: CASE, patientAccessToken } = await seed(db);
const DOC = "u-doc-mehta";
const opts = { mode: "record" as const };

const results: { feature: AiFeature; state: string; ok: boolean; note: string }[] = [];
const note = (feature: AiFeature, state: string, r: { ok: boolean; message?: string }) => {
  results.push({ feature, state, ok: r.ok, note: r.ok ? "recorded" : (r.message ?? "failed") });
  console.log(`${r.ok ? "ok  " : "FAIL"} ${feature} (${state})${r.ok ? "" : ": " + r.message}`);
};

for (const state of ["requested", "in progress"]) {
  if (state === "requested") {
    note("nursing_pending_summary", state, await summariseForStaff(db, "u-nurse-das", { caseId: CASE, topic: "nursing" }, opts));
    note("billing_explanation", state, await summariseForStaff(db, "u-bill-rao", { caseId: CASE, topic: "billing" }, opts));
  }
  note("coordination_summary", state, await summariseForStaff(db, DOC, { caseId: CASE, topic: "coordination" }, opts));
  note("patient_status", state, await explainForPatient(db, patientAccessToken, opts));
  if (state === "requested") {
    // Saving the draft moves the case to "in progress", the second demo state.
    note("discharge_summary_draft", state, await draftDischargeSummaryWithAi(db, DOC, { caseId: CASE }, opts));
  }
}
db.$close();

// Promote: replace a feature's hand-written fixture only if every state of it was recorded.
const features = [...new Set(results.map((r) => r.feature))];
const promoted: string[] = [];
for (const f of features) {
  const mine = results.filter((r) => r.feature === f);
  if (!mine.every((r) => r.ok)) {
    console.log(`kept hand-written fixture for ${f} (not every state recorded)`);
    continue;
  }
  mkdirSync(FIXTURES, { recursive: true });
  copyFileSync(path.join(TMP, `${f}.json`), path.join(FIXTURES, `${f}.json`));
  promoted.push(f);
}

// Provenance: which features are now recordings, from which provider/model. Hand-written ones are listed as such.
const prov = existsSync(path.join(TMP, "_provenance.json")) ? JSON.parse(readFileSync(path.join(TMP, "_provenance.json"), "utf8")) : {};
const provFile = path.join(FIXTURES, "_provenance.json");
const before = existsSync(provFile) ? JSON.parse(readFileSync(provFile, "utf8")) : {};
const summary: Record<string, unknown> = {};
for (const f of features) {
  summary[f] = promoted.includes(f) ? { origin: "recorded", entries: prov[`${f}/${CASE}`] ?? [] } : (before.features?.[f] ?? { origin: "hand-written" }); // a failed run must not relabel earlier recordings
}
writeFileSync(path.join(FIXTURES, "_provenance.json"), JSON.stringify({ mode: getLlmMode(), updated: new Date().toISOString(), features: summary }, null, 2) + "\n");
rmSync(TMP, { recursive: true, force: true });
console.log(`done: ${promoted.length}/${features.length} features now use recorded fixtures (${provider}).`);
process.exit(promoted.length === features.length ? 0 : 1);
