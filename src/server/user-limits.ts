import "server-only";
import { one, run, type DB } from "./db";

/**
 * Each user's own limits. A real fare check is paid only with
 *   1. that user's Approve (one approval = one check), or
 *   2. one of that user's own "automatic paid checks per day" (0 unless they change it).
 * The daily x402 cap and the user's own Agent Vault limits apply on top of both.
 */
const today = () => new Date().toISOString().slice(0, 10);

/** Takes one automatic check for today. Atomic: two runs at once can't take the same one. Returns the day, to give it back. */
export async function takeAutoCheck(db: DB, userId: string, day = today()): Promise<string | null> {
  const limit = (await one<{ n: number }>(db, "SELECT auto_checks_per_day AS n FROM users WHERE id = ?", [userId]))?.n ?? 0;
  if (limit < 1) return null;
  const r = await run(db, "INSERT INTO auto_checks (user_id, day, used) VALUES (?, ?, 1) ON CONFLICT(user_id, day) DO UPDATE SET used = used + 1 WHERE used < ?", [userId, day, limit]);
  return r.changes === 1 ? day : null;
}
/** Nothing was paid: the automatic check can be used again that day. */
export const returnAutoCheck = (db: DB, userId: string, day: string) => run(db, "UPDATE auto_checks SET used = MAX(0, used - 1) WHERE user_id = ? AND day = ?", [userId, day]);

/** Meno never asks to book anything above the user's own max booking price (USD). No value = only the trip's own budget. */
export const overMaxBooking = (u: { max_booking_usd: number | null }, usd: number) => u.max_booking_usd !== null && u.max_booking_usd !== undefined && usd > u.max_booking_usd;
