import { CHECK_EVERY } from "@/lib/check-every";
import "server-only";
import type { InStatement } from "@libsql/client";
import { all, batch, newId, nowIso, one, run, type DB } from "./db";
import type { ActivityKind } from "@/lib/events";
import type { UserRow } from "./auth/sessions";

/**
 * Data access. EVERY function takes `userId` and filters by it, so one user can never
 * read or change another user's rows (test case 15).
 * Deletes remove child rows explicitly (Turso doesn't keep PRAGMA foreign_keys across requests).
 */

/* ---------------- activity ---------------- */
export type Tone = "watch" | "wait" | "ok" | "bad" | "idle";
export type ActivityRow = {
  id: string; at: string; kind: ActivityKind; title: string; detail: string; tone: Tone;
  tx_hash: string | null; amount_usdt: number | null; reference: string | null; trip_id: string | null; booking_id: string | null; sample: number;
};
export type ActivityInput = {
  kind: ActivityKind; title: string; detail?: string; tone?: Tone; txHash?: string | null; amountUsdt?: number | null;
  reference?: string | null; tripId?: string | null; bookingId?: string | null; sample?: boolean; at?: string;
};

/** Agent Vault session and wait handles are never shown or sent. */
export const hideHandles = (s: string) => s.replace(/\b[sw]_[0-9a-f]{16,}\b/g, "[hidden]");

export function activityStmt(userId: string, a: ActivityInput): InStatement {
  a = { ...a, title: hideHandles(a.title), ...(a.detail ? { detail: hideHandles(a.detail) } : {}) };
  return {
    sql: `INSERT INTO activity (id, user_id, at, kind, title, detail, tone, tx_hash, amount_usdt, reference, trip_id, booking_id, sample)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [newId("a_"), userId, a.at ?? nowIso(), a.kind, a.title, a.detail ?? "", a.tone ?? "idle", a.txHash ?? null, a.amountUsdt ?? null, a.reference ?? null, a.tripId ?? null, a.bookingId ?? null, a.sample ? 1 : 0],
  };
}
export async function logActivity(db: DB, userId: string, a: ActivityInput) {
  await db.execute(activityStmt(userId, a));
}

export async function listActivity(db: DB, userId: string, opts: { limit?: number; q?: string } = {}): Promise<ActivityRow[]> {
  const q = opts.q?.trim();
  if (q) {
    const like = `%${q.replace(/[%_]/g, "")}%`;
    return all<ActivityRow>(
      db,
      "SELECT * FROM activity WHERE user_id = ? AND (tx_hash LIKE ? OR reference LIKE ? OR title LIKE ? OR detail LIKE ?) ORDER BY at DESC LIMIT ?",
      [userId, like, like, like, like, opts.limit ?? 200],
    );
  }
  return all<ActivityRow>(db, "SELECT * FROM activity WHERE user_id = ? ORDER BY at DESC LIMIT ?", [userId, opts.limit ?? 200]);
}

/* ---------------- trips ---------------- */
export type TripInput = {
  name: string;
  fromCode: string; fromCity: string; fromTz: string; fromAirports: string[];
  toCode: string; toCity: string; toAirports: string[];
  tripType: "one-way" | "round";
  dateFrom: string; dateTo: string; returnFrom?: string | null; returnTo?: string | null;
  adults: number; cabin: string; maxStops: number; maxLayoverH: number; allowOvernightChange: boolean;
  nightFrom?: string | null; nightTo?: string | null;
  minPrice: number; maxPrice: number; currency: string; passengerName?: string | null;
};
export type TripRow = {
  last_checked_at?: string | null; auto_claimed_at?: string | null;
  id: string; user_id: string; name: string;
  from_code: string; from_city: string; from_tz: string; from_airports: string;
  to_code: string; to_city: string; to_airports: string;
  trip_type: "one-way" | "round"; date_from: string; date_to: string; return_from: string | null; return_to: string | null;
  adults: number; cabin: string; max_stops: number; max_layover_h: number; allow_overnight_change: number;
  night_from: string | null; night_to: string | null; min_price: number; max_price: number; currency: string;
  passenger_name: string | null;
  status: "watching" | "approval" | "booked" | "blocked" | "paused"; sample: number; created_at: string; updated_at: string;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** A real calendar day (2026-02-30 is not one), up to two years ahead. */
const DATE = { test: (s: string) => DATE_RE.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s + "T00:00:00Z").toISOString().slice(0, 10) === s && Date.parse(s) < Date.now() + 731 * 86_400_000 };
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const CURRENCIES = ["USD", "QAR", "NGN", "GBP", "EUR", "AED", "GHS", "KES", "ZAR", "INR", "CAD"];
const CABINS = ["Economy", "Premium economy", "Business", "First"];

/** Validates trip input. Returns field errors (empty = valid). */
export function validateTrip(t: TripInput): Record<string, string> {
  const e: Record<string, string> = {};
  if (!t.name.trim() || t.name.length > 80) e.name = "Give the trip a short name.";
  if (!/^[A-Z]{3}$/.test(t.fromCode)) e.from = "Choose where you fly from.";
  if (!/^[A-Z]{3}$/.test(t.toCode)) e.to = "Choose where you fly to.";
  if (!e.from && !e.to && t.fromCode === t.toCode) e.to = "From and To must be different.";
  if (!DATE.test(t.dateFrom) || !DATE.test(t.dateTo)) e.dates = "Pick the departure date range.";
  // one day of slack: it can still be yesterday in UTC for the traveller
  else if (Date.parse(t.dateTo) < Date.now() - 2 * 86_400_000) e.dates = "These dates are in the past.";
  else if (t.dateFrom > t.dateTo) e.dates = "The first date must be on or before the second.";
  if (t.tripType === "round") {
    if (!t.returnFrom || !t.returnTo || !DATE.test(t.returnFrom) || !DATE.test(t.returnTo)) e.returnDates = "Pick the return date range.";
    else if (t.returnFrom > t.returnTo) e.returnDates = "The first return date must be on or before the second.";
    else if (t.returnFrom < t.dateFrom) e.returnDates = "Return dates must be after departure.";
  }
  if (!Number.isInteger(t.adults) || t.adults < 1 || t.adults > 9) e.adults = "1 to 9 adults.";
  if (!CABINS.includes(t.cabin)) e.cabin = "Choose a cabin.";
  if (![0, 1, 2].includes(t.maxStops)) e.maxStops = "Choose max stops.";
  if (!Number.isInteger(t.maxLayoverH) || t.maxLayoverH < 1 || t.maxLayoverH > 24) e.maxLayoverH = "1 to 24 hours.";
  if ((t.nightFrom && !TIME.test(t.nightFrom)) || (t.nightTo && !TIME.test(t.nightTo))) e.night = "Use HH:MM times.";
  if (!!t.nightFrom !== !!t.nightTo) e.night = "Set both times, or leave both empty.";
  if (!(t.minPrice > 0) || !(t.maxPrice > 0)) e.price = "Enter both prices.";
  else if (t.minPrice >= t.maxPrice) e.price = "The great-deal price must be lower than your max.";
  if (!CURRENCIES.includes(t.currency)) e.currency = "Choose a currency.";
  if (t.passengerName && t.passengerName.length > 100) e.passengerName = "Name is too long.";
  return e;
}
export { CURRENCIES, CABINS };

/** INSERT statement for a trip (also used inside batches, e.g. sample data). */
export function tripInsertStmt(userId: string, id: string, t: TripInput, opts: { sample?: boolean; status?: TripRow["status"] } = {}): InStatement {
  const now = nowIso();
  return {
    sql: `INSERT INTO trips (id, user_id, name, from_code, from_city, from_tz, from_airports, to_code, to_city, to_airports, trip_type,
           date_from, date_to, return_from, return_to, adults, cabin, max_stops, max_layover_h, allow_overnight_change, night_from, night_to,
           min_price, max_price, currency, passenger_name, status, sample, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      id, userId, t.name.trim(), t.fromCode, t.fromCity, t.fromTz, JSON.stringify(t.fromAirports), t.toCode, t.toCity, JSON.stringify(t.toAirports),
      t.tripType, t.dateFrom, t.dateTo, t.tripType === "round" ? t.returnFrom ?? null : null, t.tripType === "round" ? t.returnTo ?? null : null,
      t.adults, t.cabin, t.maxStops, t.maxLayoverH, t.allowOvernightChange ? 1 : 0, t.nightFrom || null, t.nightTo || null,
      t.minPrice, t.maxPrice, t.currency, t.passengerName?.trim() || null, opts.status ?? "watching", opts.sample ? 1 : 0, now, now,
    ],
  };
}

export async function createTrip(db: DB, userId: string, t: TripInput, opts: { sample?: boolean } = {}): Promise<TripRow> {
  if (t.minPrice >= t.maxPrice) throw new Error("min_price must be below max_price");
  const id = newId("t_");
  await db.execute(tripInsertStmt(userId, id, t, opts));
  return (await getTrip(db, userId, id))!;
}

export async function updateTrip(db: DB, userId: string, id: string, t: TripInput): Promise<TripRow | null> {
  const r = await run(
    db,
    `UPDATE trips SET name=?, from_code=?, from_city=?, from_tz=?, from_airports=?, to_code=?, to_city=?, to_airports=?, trip_type=?,
      date_from=?, date_to=?, return_from=?, return_to=?, adults=?, cabin=?, max_stops=?, max_layover_h=?, allow_overnight_change=?,
      night_from=?, night_to=?, min_price=?, max_price=?, currency=?, passenger_name=?, updated_at=?
     WHERE id = ? AND user_id = ?`,
    [
      t.name.trim(), t.fromCode, t.fromCity, t.fromTz, JSON.stringify(t.fromAirports), t.toCode, t.toCity, JSON.stringify(t.toAirports), t.tripType,
      t.dateFrom, t.dateTo, t.tripType === "round" ? t.returnFrom ?? null : null, t.tripType === "round" ? t.returnTo ?? null : null,
      t.adults, t.cabin, t.maxStops, t.maxLayoverH, t.allowOvernightChange ? 1 : 0, t.nightFrom || null, t.nightTo || null,
      t.minPrice, t.maxPrice, t.currency, t.passengerName?.trim() || null, nowIso(), id, userId,
    ],
  );
  return r.changes ? getTrip(db, userId, id) : null;
}

export const getTrip = (db: DB, userId: string, id: string) => one<TripRow>(db, "SELECT * FROM trips WHERE id = ? AND user_id = ?", [id, userId]);
export const listTrips = (db: DB, userId: string) => all<TripRow>(db, "SELECT * FROM trips WHERE user_id = ? ORDER BY created_at DESC", [userId]);

export async function setTripPaused(db: DB, userId: string, id: string, paused: boolean) {
  return (await run(db, "UPDATE trips SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?", [paused ? "paused" : "watching", nowIso(), id, userId])).changes === 1;
}

export async function deleteTrip(db: DB, userId: string, id: string) {
  if (!(await getTrip(db, userId, id))) return false;
  await batch(db, [
    { sql: "DELETE FROM fares WHERE trip_id = ? AND user_id = ?", args: [id, userId] },
    { sql: "DELETE FROM bookings WHERE trip_id = ? AND user_id = ?", args: [id, userId] },
    { sql: "DELETE FROM fare_checks WHERE trip_id = ? AND user_id = ?", args: [id, userId] },
    { sql: "DELETE FROM trips WHERE id = ? AND user_id = ?", args: [id, userId] },
  ]);
  return true;
}

/* ---------------- fare history ---------------- */
export type FareCheckRow = {
  id: string; trip_id: string; at: string; status: string; x402_amount: number; x402_token: string | null; tx_hash: string | null;
  cheapest_total_usd: number | null; fares_count: number; error: string | null; sample: number;
};
export type FareRow = {
  id: string; check_id: string; trip_id: string; airline: string | null; flight: string | null; depart: string; arrive: string | null;
  stops: number; layover_mins: number; base: number; bags: number; fees: number; currency: string; total_usd: number; valid: number; reason: string | null; raw?: string | null;
};

export function fareHistory(db: DB, userId: string, tripId: string, days = 30) {
  return all<{ day: string; usd: number }>(
    db,
    `SELECT substr(at, 1, 10) AS day, MIN(cheapest_total_usd) AS usd FROM fare_checks
     WHERE user_id = ? AND trip_id = ? AND cheapest_total_usd IS NOT NULL AND at > ?
     GROUP BY day ORDER BY day`,
    [userId, tripId, new Date(Date.now() - days * 86400_000).toISOString()],
  );
}
/** One point per check (not per day), with the travel date it looked at. */
export function pastChecks(db: DB, userId: string, tripId: string, days = 60) {
  return all<{ at: string; usd: number; travelDate: string | null }>(
    db,
    "SELECT at, cheapest_total_usd AS usd, search_date AS travelDate FROM fare_checks WHERE user_id = ? AND trip_id = ? AND cheapest_total_usd IS NOT NULL AND at > ? ORDER BY at",
    [userId, tripId, new Date(Date.now() - days * 86400_000).toISOString()],
  );
}
export async function latestFares(db: DB, userId: string, tripId: string): Promise<FareRow[]> {
  const last = await one<{ id: string }>(db, "SELECT id FROM fare_checks WHERE user_id = ? AND trip_id = ? AND fares_count > 0 ORDER BY at DESC LIMIT 1", [userId, tripId]);
  if (!last) return [];
  return all<FareRow>(db, "SELECT * FROM fares WHERE user_id = ? AND check_id = ? ORDER BY total_usd", [userId, last.id]);
}
export const lastCheck = (db: DB, userId: string, tripId: string) =>
  one<FareCheckRow>(db, "SELECT * FROM fare_checks WHERE user_id = ? AND trip_id = ? ORDER BY at DESC LIMIT 1", [userId, tripId]);
export async function bestFare(db: DB, userId: string, tripId: string): Promise<number | null> {
  const r = await one<{ v: number }>(
    db,
    "SELECT cheapest_total_usd AS v FROM fare_checks WHERE user_id = ? AND trip_id = ? AND cheapest_total_usd IS NOT NULL ORDER BY at DESC LIMIT 1",
    [userId, tripId],
  );
  return r?.v ?? null;
}
/** x402 spend since midnight UTC (Phase 4 switches to the user's time zone). */
export async function x402SpentToday(db: DB, userId: string): Promise<number> {
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  const r = await one<{ s: number }>(db, "SELECT COALESCE(SUM(x402_amount), 0) AS s FROM fare_checks WHERE user_id = ? AND sample = 0 AND at >= ?", [userId, start.toISOString()]);
  return r?.s ?? 0;
}
export const x402Payments = (db: DB, userId: string, limit = 50) =>
  all<FareCheckRow>(db, "SELECT * FROM fare_checks WHERE user_id = ? AND x402_amount > 0 ORDER BY at DESC LIMIT ?", [userId, limit]);

/* ---------------- bookings ---------------- */
export type BookingRow = {
  id: string; trip_id: string; fare_id: string | null; route: string; airline: string | null; flight: string | null; depart: string | null; tz: string | null;
  total_usd: number; status: "prepared" | "approval" | "approved" | "booked" | "blocked" | "denied"; site: string | null; card_label: string | null;
  reference: string | null; reason: string | null; prepared_at: string; approval_deadline: string | null; updated_at: string; sample: number;
};
export function listBookings(db: DB, userId: string, status?: BookingRow["status"]) {
  return status
    ? all<BookingRow>(db, "SELECT * FROM bookings WHERE user_id = ? AND status = ? ORDER BY prepared_at DESC", [userId, status])
    : all<BookingRow>(db, "SELECT * FROM bookings WHERE user_id = ? ORDER BY prepared_at DESC", [userId]);
}

/* ---------------- notifications ---------------- */
export type NotificationRow = {
  id: string; channel: "telegram" | "email"; priority: "important" | "routine"; title: string;
  status: "queued" | "sent" | "failed-retrying" | "failed" | "in-summary" | "undeliverable"; created_at: string; sample: number;
};
export const listNotifications = (db: DB, userId: string, limit = 100) =>
  all<NotificationRow>(db, "SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?", [userId, limit]);

export async function notificationPrefs(db: DB, userId: string): Promise<Record<string, { telegram: boolean; email: boolean }>> {
  const rows = await all<{ kind: string; telegram: number; email: number }>(db, "SELECT kind, telegram, email FROM notification_prefs WHERE user_id = ?", [userId]);
  return Object.fromEntries(rows.map((r) => [r.kind, { telegram: !!r.telegram, email: !!r.email }]));
}
export async function setNotificationPref(db: DB, userId: string, kind: string, channel: "telegram" | "email", on: boolean) {
  const col = channel === "telegram" ? "telegram" : "email";
  await batch(db, [
    { sql: "INSERT INTO notification_prefs (user_id, kind) VALUES (?, ?) ON CONFLICT DO NOTHING", args: [userId, kind] },
    { sql: `UPDATE notification_prefs SET ${col} = ? WHERE user_id = ? AND kind = ?`, args: [on ? 1 : 0, userId, kind] },
  ]);
}

/* ---------------- settings ---------------- */
const SETTINGS: Record<string, (v: unknown) => unknown> = {
  name: (v) => (typeof v === "string" && v.trim().length <= 80 ? v.trim() || null : undefined),
  timezone: (v) => (typeof v === "string" && isTimeZone(v) ? v : undefined),
  theme: (v) => (v === "light" || v === "dark" || v === "system" ? v : undefined),
  display_currency: (v) => (typeof v === "string" && CURRENCIES.includes(v) ? v : undefined),
  paused: bool,
  check_every_min: (v) => (v !== "" && v !== null && CHECK_EVERY.some((c) => c.min === Number(v)) ? Number(v) : undefined),
  check_interval_h: (v) => ([1, 3, 6].includes(Number(v)) ? Number(v) : undefined),
  x402_daily_cap: (v) => (Number(v) >= 0 && Number(v) <= 1 ? Math.round(Number(v) * 1000) / 1000 : undefined),
  approval_timer_min: (v) => ([15, 30, 60].includes(Number(v)) ? Number(v) : undefined),
  summary_time: (v) => (typeof v === "string" && TIME.test(v) ? v : undefined),
  send_everything: bool,
  daily_summary: bool,
  llm_provider: (v) => (v === "gemini" || v === "anthropic" ? v : undefined),
  auto_checks_per_day: (v) => (v !== "" && v !== null && Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 10 ? Number(v) : undefined),
  max_booking_usd: (v) => (v === null || v === "" ? null : Number.isFinite(Number(v)) && Number(v) >= 1 && Number(v) <= 100_000 ? Math.round(Number(v) * 100) / 100 : undefined),
  wallet_address: (v) => (v === null || v === "" ? null : typeof v === "string" && /^0x[0-9a-fA-F]{40}$/.test(v.trim()) ? v.trim() : undefined),
  av_limits_confirmed: bool,
  av_limit_per_tx: money,
  av_limit_confirm_above: money,
  av_limit_daily: money,
  av_limit_weekly: money,
  av_limit_monthly: money,
  av_card_label: label,
  av_x402_card_label: label,
  av_x402_per_payment: money,
  av_x402_daily: money,
  av_x402_weekly: money,
  av_x402_monthly: money,
};
function label(v: unknown) {
  if (v === null || v === "") return null;
  // short labels like "AV-CARD-2 · Visa ••••" only; more than 4 digits in total (any card number,
  // with or without spaces/dashes) is refused, so a card number can never be stored by mistake
  return typeof v === "string" && /^[\w .()\-•·]{1,40}$/.test(v.trim()) && (v.match(/\d/g) ?? []).length <= 4 ? v.trim() : undefined;
}
function bool(v: unknown) {
  return typeof v === "boolean" ? (v ? 1 : 0) : v === 0 || v === 1 ? v : undefined;
}
function money(v: unknown) {
  if (v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n < 1_000_000 ? n : undefined;
}
function isTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Updates only whitelisted, validated fields. Returns the names of rejected fields. */
export async function updateSettings(db: DB, userId: string, patch: Record<string, unknown>): Promise<string[]> {
  const rejected: string[] = [];
  const sets: string[] = [];
  const vals: (string | number | null)[] = [];
  for (const [k, raw] of Object.entries(patch)) {
    const fn = SETTINGS[k];
    const v = fn ? fn(raw) : undefined;
    if (v === undefined) {
      rejected.push(k);
      continue;
    }
    sets.push(`${k} = ?`);
    vals.push(v as string | number | null);
  }
  if (sets.length) await run(db, `UPDATE users SET ${sets.join(", ")} WHERE id = ?`, [...vals, userId]);
  return rejected;
}

export const getUser = (db: DB, userId: string) => one<UserRow>(db, "SELECT * FROM users WHERE id = ?", [userId]);

/* ---------------- sample data (clearly labelled) ---------------- */
export async function hasSample(db: DB, userId: string) {
  return !!(await one(db, "SELECT 1 AS x FROM trips WHERE user_id = ? AND sample = 1 LIMIT 1", [userId]));
}
export async function removeSample(db: DB, userId: string) {
  await batch(
    db,
    ["notifications", "activity", "fares", "bookings", "fare_checks", "trips"].map((t) =>
      t === "fares"
        ? { sql: "DELETE FROM fares WHERE user_id = ? AND trip_id IN (SELECT id FROM trips WHERE user_id = ? AND sample = 1)", args: [userId, userId] }
        : { sql: `DELETE FROM ${t} WHERE user_id = ? AND sample = 1`, args: [userId] },
    ),
  );
}

/* ---------------- shell counters ---------------- */
export async function shellCounts(db: DB, userId: string) {
  const since = new Date(Date.now() - 86400_000).toISOString();
  const [a, n] = await Promise.all([
    one<{ n: number }>(db, "SELECT COUNT(*) AS n FROM bookings WHERE user_id = ? AND status = 'approval'", [userId]),
    one<{ n: number }>(db, "SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND priority = 'important' AND created_at > ?", [userId, since]),
  ]);
  return { approvals: a?.n ?? 0, unread: n?.n ?? 0 };
}

/* ---------------- onboarding ---------------- */
export async function setSkipped(db: DB, userId: string, skippedJson: string) {
  await run(db, "UPDATE users SET onboarding_skipped = ? WHERE id = ?", [skippedJson, userId]);
}
export async function countRealTrips(db: DB, userId: string) {
  return (await one<{ n: number }>(db, "SELECT COUNT(*) AS n FROM trips WHERE user_id = ? AND sample = 0", [userId]))?.n ?? 0;
}
export async function maxUsdTripPrice(db: DB, userId: string) {
  return (await one<{ m: number | null }>(db, "SELECT MAX(max_price) AS m FROM trips WHERE user_id = ? AND sample = 0 AND currency = 'USD'", [userId]))?.m ?? null;
}

/* ---------------- account deletion ---------------- */
/** Permanently deletes the user and every row they own, in one transaction. */
export async function deleteAccount(db: DB, userId: string) {
  const owned = ["payouts", "payout_recipients", "checkouts", "auto_checks", "backup_codes", "login_challenges", "action_approvals", "self_sessions", "telegram_links", "agent_runs", "notification_prefs", "notifications", "activity", "fares", "bookings", "fare_checks", "trips", "sessions"];
  const email = (await one<{ email: string }>(db, "SELECT email FROM users WHERE id = ?", [userId]))?.email;
  await batch(db, [
    ...owned.map((t) => ({ sql: `DELETE FROM ${t} WHERE user_id = ?`, args: [userId] })),
    ...(email ? [{ sql: "DELETE FROM email_codes WHERE email = ?", args: [email] }] : []),
    { sql: "DELETE FROM app_kv WHERE key IN (?, ?)", args: [`signin:${userId}`, `x402:pending:${userId}`] },
    { sql: "DELETE FROM users WHERE id = ?", args: [userId] },
  ]);
}
