import { mkdirSync } from "node:fs";
import { createDb, migrateDb } from "./client";

mkdirSync("data", { recursive: true });
const db = createDb();
await migrateDb(db);
db.$close();
console.log("migrations applied");
