import "server-only";
import { newId, nowIso, tx, type DB } from "./db";
import type { ActivityKind } from "@/lib/events";
import type { UserRow } from "./auth/sessions";

/**
 * Data access. EVERY function takes `userId` and filters by it, so one user can never
 * read or change another user's rows (test case 15).
 */

/* ---------------- activity ---------------- */
export type Tone = "watch" | "wait" | "ok" | "bad" | "idle";
export type ActivityRow = {
  id: string; at: string; kind: ActivityKind; title: string; detail: string; tone: Tone;
  tx_hash: string | null; amount_usdt: number | null; reference: string | null; trip_id: string | null; booking_id: string | null; sample: number;
};

export function logActivity(
  db: DB,
  userId: string,
  a: { kind: ActivityKind; title: string; detail?: string; tone?: Tone; txHash?: string | null; amountUsdt?: number | null; reference?: string | null; tripId?: string | null; bookingId?: string | null; sample?: boolean; at?: string },
) {
  const id = newId("a_");
  db.prepare(
    `INSERT INTO activity (id, user_id, at, kind, title, detail, tone, tx_hash, amount_usdt, reference, trip_id, booking_id, sample)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, userId, a.at ?? nowIso(), a.kind, a.title, a.detail ?? "", a.tone ?? "idle", a.txHash ?? null, a.amountUsdt ?? null, a.reference ?? null, a.tripId ?? null, a.bookingId ?? null, a.sample ? 1 : 0);
  return id;
}

export function listActivity(db: DB, userId: string, opts: { limit?: number; q?: string } = {}): ActivityRow[] {
  const q = opts.q?.trim();
  if (q) {
    const like = `%${q.replace(/[%_]/g, "")}%`;
    return db
      .prepare(
        `SELECT * FROM activity WHERE user_id = ? AND (tx_hash LIKE ? OR reference LIKE ? OR title LIKE ? OR detail LIKE ?) ORDER BY at DESC LIMIT ?`,
      )
      .all(userId, like, like, like, like, opts.limit ?? 200) as ActivityRow[];
  }
  return db.prepare("SELECT * FROM activity WHERE user_id = ? ORDER BY at DESC LIMIT ?").all(userId, opts.limit ?? 200) as ActivityRow[];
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
  id: string; user_id: string; name: string;
  from_code: string; from_city: string; from_tz: string; from_airports: string;
  to_code: string; to_city: string; to_airports: string;
  trip_type: "one-way" | "round"; date_from: string; date_to: string; return_from: string | null; return_to: string | null;
  adults: number; cabin: string; max_stops: number; max_layover_h: number; allow_overnight_change: number;
  night_from: string | null; night_to: string | null; min_price: number; max_price: number; currency: string;
  passenger_name: string | null;
  status: "watching" | "approval" | "booked" | "blocked" | "paused"; sample: number; created_at: string; updated_at: string;
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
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

export function createTrip(db: DB, userId: string, t: TripInput, opts: { sample?: boolean } = {}): TripRow {
  const id = newId("t_");
  const now = nowIso();
  db.prepare(
    `INSERT INTO trips (id, user_id, name, from_code, from_city, from_tz, from_airports, to_code, to_city, to_airports, trip_type,
      date_from, date_to, return_from, return_to, adults, cabin, max_stops, max_layover_h, allow_overnight_change, night_from, night_to,
      min_price, max_price, currency, passenger_name, sample, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id, userId, t.name.trim(), t.fromCode, t.fromCity, t.fromTz, JSON.stringify(t.fromAirports), t.toCode, t.toCity, JSON.stringify(t.toAirports),
    t.tripType, t.dateFrom, t.dateTo, t.tripType === "round" ? t.returnFrom ?? null : null, t.tripType === "round" ? t.returnTo ?? null : null,
    t.adults, t.cabin, t.maxStops, t.maxLayoverH, t.allowOvernightChange ? 1 : 0, t.nightFrom || null, t.nightTo || null,
    t.minPrice, t.maxPrice, t.currency, t.passengerName?.trim() || null, opts.sample ? 1 : 0, now, now,
  );
  return getTrip(db, userId, id)!;
}

export function updateTrip(db: DB, userId: string, id: string, t: TripInput): TripRow | null {
  const r = db
    .prepare(
      `UPDATE trips SET name=?, from_code=?, from_city=?, from_tz=?, from_airports=?, to_code=?, to_city=?, to_airports=?, trip_type=?,
        date_from=?, date_to=?, return_from=?, return_to=?, adults=?, cabin=?, max_stops=?, max_layover_h=?, allow_overnight_change=?,
        night_from=?, night_to=?, min_price=?, max_price=?, currency=?, passenger_name=?, updated_at=?
       WHERE id = ? AND user_id = ?`,
    )
    .run(
      t.name.trim(), t.fromCode, t.fromCity, t.fromTz, JSON.stringify(t.fromAirports), t.toCode, t.toCity, JSON.stringify(t.toAirports), t.tripType,
      t.dateFrom, t.dateTo, t.tripType === "round" ? t.returnFrom ?? null : null, t.tripType === "round" ? t.returnTo ?? null : null,
      t.adults, t.cabin, t.maxStops, t.maxLayoverH, t.allowOvernightChange ? 1 : 0, t.nightFrom || null, t.nightTo || null,
      t.minPrice, t.maxPrice, t.currency, t.passengerName?.trim() || null, nowIso(), id, userId,
    );
  return r.changes ? getTrip(db, userId, id) : null;
}

export function getTrip(db: DB, userId: string, id: string): TripRow | null {
  return (db.prepare("SELECT * FROM trips WHERE id = ? AND user_id = ?").get(id, userId) as TripRow | undefined) ?? null;
}
export function listTrips(db: DB, userId: string): TripRow[] {
  return db.prepare("SELECT * FROM trips WHERE user_id = ? ORDER BY created_at DESC").all(userId) as TripRow[];
}
export function setTripPaused(db: DB, userId: string, id: string, paused: boolean) {
  return db
    .prepare("UPDATE trips SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?")
    .run(paused ? "paused" : "watching", nowIso(), id, userId).changes === 1;
}
export function deleteTrip(db: DB, userId: string, id: string) {
  return db.prepare("DELETE FROM trips WHERE id = ? AND user_id = ?").run(id, userId).changes === 1;
}

/* ---------------- fare history ---------------- */
export type FareCheckRow = {
  id: string; trip_id: string; at: string; status: string; x402_amount: number; x402_token: string | null; tx_hash: string | null;
  cheapest_total_usd: number | null; fares_count: number; error: string | null; sample: number;
};
export type FareRow = {
  id: string; check_id: string; trip_id: string; airline: string | null; flight: string | null; depart: string; arrive: string | null;
  stops: number; layover_mins: number; base: number; bags: number; fees: number; currency: string; total_usd: number; valid: number; reason: string | null;
};

export function fareHistory(db: DB, userId: string, tripId: string, days = 30) {
  return db
    .prepare(
      `SELECT substr(at, 1, 10) AS day, MIN(cheapest_total_usd) AS usd FROM fare_checks
       WHERE user_id = ? AND trip_id = ? AND cheapest_total_usd IS NOT NULL AND at > ?
       GROUP BY day ORDER BY day`,
    )
    .all(userId, tripId, new Date(Date.now() - days * 86400_000).toISOString()) as { day: string; usd: number }[];
}
export function latestFares(db: DB, userId: string, tripId: string): FareRow[] {
  const last = db
    .prepare("SELECT id FROM fare_checks WHERE user_id = ? AND trip_id = ? AND fares_count > 0 ORDER BY at DESC LIMIT 1")
    .get(userId, tripId) as { id: string } | undefined;
  if (!last) return [];
  return db.prepare("SELECT * FROM fares WHERE user_id = ? AND check_id = ? ORDER BY total_usd").all(userId, last.id) as FareRow[];
}
export function lastCheck(db: DB, userId: string, tripId: string): FareCheckRow | null {
  return (db.prepare("SELECT * FROM fare_checks WHERE user_id = ? AND trip_id = ? ORDER BY at DESC LIMIT 1").get(userId, tripId) as FareCheckRow | undefined) ?? null;
}
export function bestFare(db: DB, userId: string, tripId: string): number | null {
  const r = db
    .prepare("SELECT cheapest_total_usd AS v FROM fare_checks WHERE user_id = ? AND trip_id = ? AND cheapest_total_usd IS NOT NULL ORDER BY at DESC LIMIT 1")
    .get(userId, tripId) as { v: number } | undefined;
  return r?.v ?? null;
}
/** x402 spend since local midnight (UTC day for now; Phase 4 uses the user's time zone). */
export function x402SpentToday(db: DB, userId: string): number {
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  const r = db
    .prepare("SELECT COALESCE(SUM(x402_amount), 0) AS s FROM fare_checks WHERE user_id = ? AND sample = 0 AND at >= ?")
    .get(userId, start.toISOString()) as { s: number };
  return r.s;
}
export function x402Payments(db: DB, userId: string, limit = 50): FareCheckRow[] {
  return db
    .prepare("SELECT * FROM fare_checks WHERE user_id = ? AND x402_amount > 0 ORDER BY at DESC LIMIT ?")
    .all(userId, limit) as FareCheckRow[];
}

/* ---------------- bookings ---------------- */
export type BookingRow = {
  id: string; trip_id: string; fare_id: string | null; route: string; airline: string | null; flight: string | null; depart: string | null; tz: string | null;
  total_usd: number; status: "prepared" | "approval" | "approved" | "booked" | "blocked" | "denied"; site: string | null; card_label: string | null;
  reference: string | null; reason: string | null; prepared_at: string; approval_deadline: string | null; updated_at: string; sample: number;
};
export function listBookings(db: DB, userId: string, status?: BookingRow["status"]): BookingRow[] {
  return status
    ? (db.prepare("SELECT * FROM bookings WHERE user_id = ? AND status = ? ORDER BY prepared_at DESC").all(userId, status) as BookingRow[])
    : (db.prepare("SELECT * FROM bookings WHERE user_id = ? ORDER BY prepared_at DESC").all(userId) as BookingRow[]);
}

/* ---------------- notifications ---------------- */
export type NotificationRow = {
  id: string; channel: "telegram" | "email"; priority: "important" | "routine"; title: string;
  status: "queued" | "sent" | "failed-retrying" | "failed" | "in-summary" | "undeliverable"; created_at: string; sample: number;
};
export function listNotifications(db: DB, userId: string, limit = 100): NotificationRow[] {
  return db.prepare("SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?").all(userId, limit) as NotificationRow[];
}
export function notificationPrefs(db: DB, userId: string): Record<string, { telegram: boolean; email: boolean }> {
  const rows = db.prepare("SELECT kind, telegram, email FROM notification_prefs WHERE user_id = ?").all(userId) as { kind: string; telegram: number; email: number }[];
  return Object.fromEntries(rows.map((r) => [r.kind, { telegram: !!r.telegram, email: !!r.email }]));
}
export function setNotificationPref(db: DB, userId: string, kind: string, channel: "telegram" | "email", on: boolean) {
  db.prepare("INSERT INTO notification_prefs (user_id, kind) VALUES (?, ?) ON CONFLICT DO NOTHING").run(userId, kind);
  db.prepare(`UPDATE notification_prefs SET ${channel === "telegram" ? "telegram" : "email"} = ? WHERE user_id = ? AND kind = ?`).run(on ? 1 : 0, userId, kind);
}

/* ---------------- settings ---------------- */
const SETTINGS: Record<string, (v: unknown) => unknown> = {
  name: (v) => (typeof v === "string" && v.trim().length <= 80 ? v.trim() || null : undefined),
  timezone: (v) => (typeof v === "string" && isTimeZone(v) ? v : undefined),
  theme: (v) => (v === "light" || v === "dark" || v === "system" ? v : undefined),
  display_currency: (v) => (typeof v === "string" && CURRENCIES.includes(v) ? v : undefined),
  paused: bool,
  check_interval_h: (v) => ([1, 3, 6].includes(Number(v)) ? Number(v) : undefined),
  x402_daily_cap: (v) => (Number(v) >= 0 && Number(v) <= 1 ? Math.round(Number(v) * 1000) / 1000 : undefined),
  approval_timer_min: (v) => ([15, 30, 60].includes(Number(v)) ? Number(v) : undefined),
  summary_time: (v) => (typeof v === "string" && TIME.test(v) ? v : undefined),
  send_everything: bool,
  llm_provider: (v) => (v === "gemini" || v === "anthropic" ? v : undefined),
  only_book_verified: bool,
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
export function updateSettings(db: DB, userId: string, patch: Record<string, unknown>): string[] {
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
  if (sets.length) db.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`).run(...vals, userId);
  return rejected;
}

export function getUser(db: DB, userId: string): UserRow | null {
  return (db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as UserRow | undefined) ?? null;
}

/* ---------------- sample data (clearly labelled) ---------------- */
export function hasSample(db: DB, userId: string) {
  return !!db.prepare("SELECT 1 FROM trips WHERE user_id = ? AND sample = 1 LIMIT 1").get(userId);
}
export function removeSample(db: DB, userId: string) {
  tx(db, () => {
    for (const t of ["notifications", "activity", "bookings", "fare_checks", "trips"]) db.prepare(`DELETE FROM ${t} WHERE user_id = ? AND sample = 1`).run(userId);
  });
}

/* ---------------- shell counters ---------------- */
export function shellCounts(db: DB, userId: string) {
  const approvals = (db.prepare("SELECT COUNT(*) AS n FROM bookings WHERE user_id = ? AND status = 'approval'").get(userId) as { n: number }).n;
  const since = new Date(Date.now() - 86400_000).toISOString();
  const unread = (db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND priority = 'important' AND created_at > ?").get(userId, since) as { n: number }).n;
  return { approvals, unread };
}
