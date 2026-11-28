import "server-only";
import { one, run, type DB } from "../db";
import type { Rates } from "./rules";

/**
 * Live exchange rates (units per 1 USD) from open.er-api.com (free, no key), cached 6 hours
 * in the database so every serverless instance shares them. Never guesses: if no rate can be
 * fetched and nothing is cached, it throws and the check reports the error.
 */
const TTL = 6 * 3600_000;

export async function liveRates(db: DB, fetcher: typeof fetch = fetch): Promise<{ rates: Rates; at: string; source: string }> {
  const cached = await one<{ value: string; updated_at: string }>(db, "SELECT value, updated_at FROM app_kv WHERE key = 'fx:USD'");
  if (cached && Date.now() - Date.parse(cached.updated_at) < TTL) return { rates: JSON.parse(cached.value), at: cached.updated_at, source: "open.er-api.com (cached)" };
  try {
    const r = await fetcher("https://open.er-api.com/v6/latest/USD", { signal: AbortSignal.timeout(8000), cache: "no-store" });
    const j = (await r.json()) as { result?: string; rates?: Rates };
    if (j.result !== "success" || !j.rates?.USD) throw new Error("bad FX response");
    const at = new Date().toISOString();
    await run(db, "INSERT INTO app_kv (key, value, updated_at) VALUES ('fx:USD', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at", [
      JSON.stringify(j.rates),
      at,
    ]);
    return { rates: j.rates, at, source: "open.er-api.com" };
  } catch (e) {
    if (cached) return { rates: JSON.parse(cached.value), at: cached.updated_at, source: "open.er-api.com (stale cache)" };
    throw new Error(`Couldn't get exchange rates: ${(e as Error).message}`);
  }
}
