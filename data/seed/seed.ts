/** CLI: `pnpm db:seed` (fresh DB only) or `pnpm db:reset` (delete local DB file, migrate, seed). */
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { createDb, DEFAULT_DB_URL, migrateDb } from "../../src/db/client";
import { seed } from "./seed-data";

const url = process.env.DATABASE_URL ?? DEFAULT_DB_URL;
if (process.argv.includes("--reset")) {
  if (!url.startsWith("file:")) throw new Error("--reset only works on a local file database.");
  const file = url.slice("file:".length);
  for (const f of [file, `${file}-wal`, `${file}-shm`, `${file}-journal`]) if (existsSync(f)) rmSync(f);
}
mkdirSync("data", { recursive: true });

const db = createDb(url);
await migrateDb(db);
const { demoCaseId, patientAccessToken } = await seed(db);
db.$close();
console.log(`seeded ${demoCaseId}; patient access token: ${patientAccessToken}`);
