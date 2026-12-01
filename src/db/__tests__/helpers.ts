import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createDb, migrateDb, type Db } from "../client";
import { seed, type SeedResult } from "../../../data/seed/seed-data";

/** Fresh migrated file DB per test file (libsql :memory: loses data across transactions). */
export async function createTestDb(opts: { seeded?: boolean } = {}): Promise<{
  db: Db;
  seeded?: SeedResult;
  cleanup: () => void;
}> {
  const dir = mkdtempSync(path.join(tmpdir(), "careflow-test-"));
  const db = createDb(pathToFileURL(path.join(dir, "test.db")).href);
  await migrateDb(db);
  const seeded = opts.seeded ? await seed(db) : undefined;
  return {
    db,
    seeded,
    cleanup: () => {
      db.$close();
      try {
        rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      } catch {
        // Windows may hold the SQLite file briefly after close; a leftover temp dir is harmless.
      }
    },
  };
}
