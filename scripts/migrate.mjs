// Applies Meno's schema migrations. Prints only counts, never secrets.
// Local file (DATABASE_URL):  npm run db:migrate
// Production Turso:           npm run db:migrate:turso
import { createClient } from "@libsql/client";
import { readFileSync } from "node:fs";

// read the SCHEMA array from src/server/schema.ts without a TS toolchain
const src = readFileSync(new URL("../src/server/schema.ts", import.meta.url), "utf8");
const SCHEMA = [...src.matchAll(/`([\s\S]*?)`/g)].map((m) => m[1]);

const turso = process.argv.includes("--turso");
if (turso && !process.env.TURSO_DATABASE_URL) throw new Error("TURSO_DATABASE_URL is not set");
const url = turso ? process.env.TURSO_DATABASE_URL : process.env.DATABASE_URL || "file:data/meno.db";
const client = createClient(turso ? { url, authToken: process.env.TURSO_AUTH_TOKEN } : { url });
const target = url.startsWith("libsql://") ? "Turso (remote)" : "local file";

await client.execute("CREATE TABLE IF NOT EXISTS _migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)");
const done = Number((await client.execute("SELECT MAX(version) AS v FROM _migrations")).rows[0].v ?? 0);
for (let v = done; v < SCHEMA.length; v++) {
  const stmts = SCHEMA[v].split(";").map((s) => s.trim()).filter(Boolean);
  await client.batch([...stmts, { sql: "INSERT INTO _migrations (version, applied_at) VALUES (?, ?)", args: [v + 1, new Date().toISOString()] }], "write");
  console.log(`applied migration ${v + 1}`);
}
const tables = (await client.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")).rows.map((r) => r.name);
console.log(`${target}: schema version ${SCHEMA.length}, tables: ${tables.join(", ")}`);
client.close();
