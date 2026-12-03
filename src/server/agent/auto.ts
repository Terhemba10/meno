import "server-only";
import { all, nowIso, one, run, type DB } from "../db";
import type { UserRow } from "../auth/sessions";
import { CHECK_EVERY } from "@/lib/check-every";

/** Automatic fare checks: each user's own interval, fair to Kiwi.com. Nothing here pays. */
export const KIWI_PER_DAY = 60;
const day = (t: number) => new Date(t).toISOString().slice(0, 10);

/** True if this user may use Kiwi once more today. Two checks at once can't both take the last one. */
export async function takeKiwi(db: DB, userId: string, now = Date.now()) {
  const r = await run(db, "INSERT INTO seller_rate (k, slot, used) VALUES (?, ?, 1) ON CONFLICT(k, slot) DO UPDATE SET used = used + 1 WHERE used < ?", [`kiwi:${userId}`, day(now), KIWI_PER_DAY]);
  return r.changes === 1;
}

/* ---------------- when Kiwi asks us to slow down ---------------- */
const KEY = "kiwi:backoff";
export async function kiwiPausedUntil(db: DB, now = Date.now()): Promise<number> {
  const v = JSON.parse((await one<{ value: string }>(db, "SELECT value FROM app_kv WHERE key = ?", [KEY]))?.value ?? "{}") as { until?: number };
  return v.until && v.until > now ? v.until : 0;
}
/** 30 minutes, then 1 hour, 2, 4, at most 6. A good answer starts it again at 30 minutes. */
export async function kiwiLimited(db: DB, now = Date.now()) {
  const v = JSON.parse((await one<{ value: string }>(db, "SELECT value FROM app_kv WHERE key = ?", [KEY]))?.value ?? "{}") as { until?: number; mins?: number };
  if (v.until && v.until > now) return;
  const mins = Math.min(360, v.mins ? v.mins * 2 : 30);
  await run(db, "INSERT INTO app_kv (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at", [KEY, JSON.stringify({ until: now + mins * 60_000, mins }), nowIso()]);
}
export const kiwiFine = (db: DB) => run(db, "DELETE FROM app_kv WHERE key = ?", [KEY]);

/* ---------------- what is due ---------------- */
export type Due = { tripId: string; user: UserRow };
type Times = { last_checked_at?: string | null; auto_claimed_at?: string | null };
const lastTry = (t: Times) => Math.max(Date.parse(t.last_checked_at ?? "") || 0, Date.parse(t.auto_claimed_at ?? "") || 0);
/** Null when automatic checks are off for this user. */
export function nextCheck(everyMin: number, t: Times, now = Date.now()): number | null {
  if (!CHECK_EVERY.some((c) => c.min === everyMin) || everyMin === 0) return null;
  const l = lastTry(t);
  return l ? Math.max(now, l + everyMin * 60_000) : now;
}
/**
 * Takes the trips that are due. Each is taken in one step, so two scheduler calls never check the same trip
 * twice inside its interval, also when a check fails.
 */
export async function takeDue(db: DB, limit: number, now = Date.now()): Promise<Due[]> {
  const rows = await all<Times & { id: string; user_id: string; every: number }>(
    db,
    `SELECT t.id, t.user_id, t.last_checked_at, t.auto_claimed_at, u.check_every_min AS every FROM trips t JOIN users u ON u.id = t.user_id
     WHERE u.paused = 0 AND u.check_every_min > 0 AND t.sample = 0 AND t.status != 'paused' AND t.date_to >= ?
     ORDER BY COALESCE(t.auto_claimed_at, t.last_checked_at, '') LIMIT 200`,
    [day(now)],
  );
  const out: Due[] = [];
  for (const t of rows) {
    if (out.length >= limit) break;
    // the scheduler calls every few minutes: one minute early is on time
    const cutoff = new Date(now - (t.every * 60_000 - 60_000)).toISOString();
    if (lastTry(t) > Date.parse(cutoff)) continue;
    const r = await run(db, "UPDATE trips SET auto_claimed_at = ? WHERE id = ? AND COALESCE(auto_claimed_at, '') <= ? AND COALESCE(last_checked_at, '') <= ?", [new Date(now).toISOString(), t.id, cutoff, cutoff]);
    if (r.changes !== 1) continue;
    const user = await one<UserRow>(db, "SELECT * FROM users WHERE id = ?", [t.user_id]);
    if (user) out.push({ tripId: t.id, user });
  }
  return out;
}

/* ---------------- is there news? ---------------- */
export type Seen = { usd: number; flight: string; inBudget: boolean };
/** Why to tell the user, or null when nothing changed. A dollar up or down is not news. */
export function news(prev: Seen | null, now: Seen): string | null {
  if (!now.inBudget) return null;
  if (!prev) return "First fare found";
  if (!prev.inBudget) return "Now inside your budget";
  if (now.usd <= prev.usd - 1) return `Price dropped $${(prev.usd - now.usd).toFixed(2)}`;
  if (now.flight !== prev.flight && now.usd >= prev.usd + 1) return "New cheapest fare";
  return null;
}
/** Remembers this check and says what is new since the one before. */
export async function remember(db: DB, tripId: string, s: Seen): Promise<string | null> {
  const key = `seen:${tripId}`;
  const old = await one<{ value: string }>(db, "SELECT value FROM app_kv WHERE key = ?", [key]);
  const why = news(old ? (JSON.parse(old.value) as Seen) : null, s);
  await run(db, "INSERT INTO app_kv (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at", [key, JSON.stringify(s), nowIso()]);
  return why;
}
