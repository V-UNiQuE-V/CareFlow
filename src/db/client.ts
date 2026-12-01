import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import path from "node:path";
import * as schema from "./schema";

export const DEFAULT_DB_URL = "file:data/careflow.db";
export const MIGRATIONS_DIR = path.join(process.cwd(), "src", "db", "migrations");

export function createDb(url: string = process.env.DATABASE_URL ?? DEFAULT_DB_URL) {
  const client = createClient({ url });
  const db = drizzle(client, { schema });
  return Object.assign(db, { $close: () => client.close() });
}

export type Db = ReturnType<typeof createDb>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
/** Anything you can run a query on: the db or an open transaction. */
export type Queryable = Db | Tx;

export async function migrateDb(db: Db) {
  await migrate(db, { migrationsFolder: MIGRATIONS_DIR });
}

let singleton: Db | undefined;
/** Process-wide DB for the Next.js server. Tests create their own with createDb(). */
export function getDb(): Db {
  singleton ??= createDb();
  return singleton;
}
