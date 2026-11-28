import "server-only";
import { createClient, type Client, type InArgs, type InStatement, type ResultSet } from "@libsql/client";
import { randomBytes } from "node:crypto";
import { SCHEMA } from "./schema";

/**
 * Database: libSQL.
 *  - Production (Vercel): Turso, from TURSO_DATABASE_URL + TURSO_AUTH_TOKEN. No local files.
 *  - Development: a local SQLite file, DATABASE_URL (default file:data/meno.db).
 *  - Tests: an in-memory database (openMemory).
 * Rule: no secrets in here. No card numbers, CVV, passwords, private keys, ID images or
 * document numbers. Codes and session tokens are stored only as hashes.
 */
export type DB = Client;
export type Row = Record<string, unknown>;

/** DATABASE_URL (local dev) wins; Vercel has no DATABASE_URL and uses Turso. */
function config() {
  if (process.env.DATABASE_URL) return { url: process.env.DATABASE_URL };
  if (process.env.TURSO_DATABASE_URL) return { url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN };
  if (process.env.VERCEL) throw new Error("TURSO_DATABASE_URL is not set on this deployment");
  return { url: "file:data/meno.db" };
}

/** libSQL rows are array-like Row objects; React can only pass plain objects to Client Components. */
function plain(rs: ResultSet): Row[] {
  return rs.rows.map((r) => {
    const o: Row = {};
    rs.columns.forEach((c, i) => (o[c] = r[i] instanceof ArrayBuffer ? null : r[i]));
    return o;
  });
}

export async function all<T = Row>(db: DB, sql: string, args: InArgs = []): Promise<T[]> {
  return plain(await db.execute({ sql, args })) as T[];
}
export async function one<T = Row>(db: DB, sql: string, args: InArgs = []): Promise<T | null> {
  return ((await all<T>(db, sql, args))[0] ?? null) as T | null;
}
export async function run(db: DB, sql: string, args: InArgs = []): Promise<{ changes: number }> {
  const rs = await db.execute({ sql, args });
  return { changes: rs.rowsAffected };
}
/** Several writes as one atomic transaction (one round trip to Turso). */
export async function batch(db: DB, stmts: InStatement[]) {
  if (stmts.length) await db.batch(stmts, "write");
}

/* ---------------- migrations ---------------- */
const split = (sql: string) =>
  sql
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);

export async function migrate(db: DB) {
  await db.execute("CREATE TABLE IF NOT EXISTS _migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)");
  const done = await one<{ v: number | null }>(db, "SELECT MAX(version) AS v FROM _migrations");
  for (let v = done?.v ?? 0; v < SCHEMA.length; v++) {
    await batch(db, [
      ...split(SCHEMA[v]).map((sql) => ({ sql, args: [] })),
      { sql: "INSERT INTO _migrations (version, applied_at) VALUES (?, ?)", args: [v + 1, new Date().toISOString()] },
    ]);
  }
  return SCHEMA.length;
}

/* ---------------- connections ---------------- */
const g = globalThis as unknown as { __menoDb?: DB; __menoReady?: Promise<unknown> };

/** Shared client, migrated once per server instance. */
export async function db(): Promise<DB> {
  if (!g.__menoDb) {
    const c = createClient(config());
    if (c.protocol === "file") await c.execute("PRAGMA foreign_keys = ON");
    g.__menoDb = c;
  }
  if (!g.__menoReady) g.__menoReady = migrate(g.__menoDb).catch((e) => {
    g.__menoReady = undefined;
    throw e;
  });
  await g.__menoReady;
  return g.__menoDb;
}

/** In-memory database for tests. */
export async function openMemory(): Promise<DB> {
  const c = createClient({ url: ":memory:" });
  await c.execute("PRAGMA foreign_keys = ON");
  await migrate(c);
  return c;
}

export const newId = (prefix = "") => prefix + randomBytes(9).toString("base64url");
export const nowIso = () => new Date().toISOString();
