// Fresh demo database for a recording. Usage: node tools/video/seed-video-db.mjs <dbFile>
// The seed's due times are fixed placeholders (Q-18) and read "overdue" on any later day, so for a recording we move them
// to a few hours from now. Only the throw-away recording database is changed, never the seed code.
import { execFileSync } from "node:child_process";
import { createClient } from "@libsql/client";
const file = process.argv[2] ?? "data/video.db";
const url = `file:${file}`;
const out = execFileSync(process.platform === "win32" ? "npx.cmd" : "npx", ["tsx", "data/seed/seed.ts", "--reset"], { env: { ...process.env, DATABASE_URL: url }, shell: true }).toString();
console.log(out.trim().split("\n").pop());
const db = createClient({ url });
const at = (h) => new Date(Date.now() + h * 3600_000).toISOString();
await db.execute({ sql: "update activities set due_at = ?", args: [at(5)] });
await db.execute({ sql: "update discharge_cases set expected_discharge_at = ?", args: [at(6)] });
db.close();
console.log("due times moved to +5 h");
