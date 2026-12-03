/**
 * Fixture store: fixtures/llm/<feature>.json = { "<caseRef>": <model output JSON> | <candidate outputs[]> }.
 * Candidates cover different demo states of one case; client.ts picks the first that passes every guard.
 * Hand-written until the owner approves recording (BUILD-PLAN 5.7); recorded ones are listed in _provenance.json
 * (provider, model, date) so nobody mistakes a recording for hand-written text or the other way round.
 * No default entry on purpose: a missing fixture is "AI unavailable", never another patient's text.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import type { AiFeature } from "./schemas";

export function fixtureDir(): string {
  return process.env.LLM_FIXTURE_DIR ?? path.join(process.cwd(), "fixtures", "llm");
}

async function readJson(file: string): Promise<Record<string, unknown>> {
  try {
    return JSON.parse(await fs.readFile(path.join(fixtureDir(), file), "utf8")) as Record<string, unknown>;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw e;
  }
}

async function writeJson(file: string, data: unknown): Promise<void> {
  await fs.mkdir(fixtureDir(), { recursive: true });
  await fs.writeFile(path.join(fixtureDir(), file), JSON.stringify(data, null, 2) + "\n", "utf8");
}

export async function loadFixture(feature: AiFeature, caseRef: string): Promise<unknown | undefined> {
  return (await readJson(`${feature}.json`))[caseRef];
}

export interface RecordingMeta {
  provider: string;
  model: string;
}

/** record mode only: appends this output as a candidate (identical ones are not repeated) and notes where it came from. */
export async function saveFixture(feature: AiFeature, caseRef: string, output: unknown, meta?: RecordingMeta): Promise<void> {
  const all = await readJson(`${feature}.json`);
  const existing = all[caseRef];
  const list = existing === undefined ? [] : Array.isArray(existing) ? existing : [existing];
  if (!list.some((x) => JSON.stringify(x) === JSON.stringify(output))) list.push(output);
  all[caseRef] = list;
  await writeJson(`${feature}.json`, all);

  if (meta) {
    const prov = await readJson("_provenance.json");
    const key = `${feature}/${caseRef}`;
    const entries = (prov[key] as unknown[] | undefined) ?? [];
    entries.push({ ...meta, recordedAt: new Date().toISOString(), candidate: list.length });
    prov[key] = entries;
    await writeJson("_provenance.json", prov);
  }
}

/** Used by the recording script to replace hand-written entries for a case. */
export async function clearFixture(feature: AiFeature, caseRef: string): Promise<void> {
  const all = await readJson(`${feature}.json`);
  delete all[caseRef];
  await writeJson(`${feature}.json`, all);
}
