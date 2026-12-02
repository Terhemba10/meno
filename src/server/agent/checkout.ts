import "server-only";
import { all, newId, nowIso, one, run, type DB } from "../db";
import type { UserRow } from "../auth/sessions";
import { APPROVAL_TTL_MS, askApproval } from "../approvals";
import { logAndNotify } from "../events";
import { activityStmt } from "../repo";
import { overMaxBooking } from "../user-limits";

/**
 * "Book this": Meno finds the deal, checks the user's max booking price and asks Approve or Decline.
 * After a yes it gives the user the link, and THE USER books and pays on the site.
 * Meno never opens, reads or fills in a travel site (Booking.com terms A15.2 forbid automated assistants).
 */
export type Stage = "asked" | "open" | "booked" | "declined" | "stopped";
export type CheckoutRow = { id: string; user_id: string; kind: "hotel" | "flight"; title: string; url: string; expected_usd: number; stage: Stage; detail: string; reference: string | null; created_at: string; updated_at: string };
export type NewCheckout = { kind: string; url: string; title: string; expectedUsd: number };

export function safeLink(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
  if (/^(localhost|\d+\.\d+\.\d+\.\d+|\[)/.test(u.hostname) || !u.hostname.includes(".") || /\.(local|internal|test)$/.test(u.hostname)) return null;
  return raw.length <= 1500 ? u.href : null;
}
/** Where the user can look the flight up when the fare source gives no link. */
export const flightSearchLink = (from: string, to: string, day: string) => `https://www.google.com/travel/flights?q=${encodeURIComponent(`Flights from ${from} to ${to} on ${day}`)}`;

export function validateCheckout(user: Pick<UserRow, "max_booking_usd">, c: NewCheckout): string | null {
  if (c.kind !== "hotel" && c.kind !== "flight") return "Choose a hotel or a flight.";
  if (!safeLink(c.url)) return "Paste a normal link, starting with https://";
  if (!c.title.trim() || c.title.length > 80) return "Give it a short name.";
  if (!(c.expectedUsd > 0) || c.expectedUsd > 100_000) return "Enter the total price you expect, in USD.";
  if (overMaxBooking(user, c.expectedUsd)) return `That is above your max booking price ($${user.max_booking_usd}).`;
  return null;
}

/** Questions nobody answered in time close by themselves. */
const closeOld = (db: DB, userId: string) =>
  run(db, "UPDATE checkouts SET stage = 'stopped', detail = 'Not answered in time.', updated_at = ? WHERE user_id = ? AND stage = 'asked' AND created_at < ?", [nowIso(), userId, new Date(Date.now() - APPROVAL_TTL_MS).toISOString()]);

export async function requestCheckout(db: DB, user: UserRow, c: NewCheckout): Promise<{ ok: boolean; message: string }> {
  if (user.paused) return { ok: false, message: "Meno is paused. Resume it first." };
  const bad = validateCheckout(user, c);
  if (bad) return { ok: false, message: bad };
  await closeOld(db, user.id);
  const id = newId("co_");
  // one open deal per person: the insert itself checks it, so two clicks can't make two
  const r = await run(
    db,
    `INSERT INTO checkouts (id, user_id, kind, title, url, expected_usd, stage, detail, created_at, updated_at)
     SELECT ?, ?, ?, ?, ?, ?, 'asked', '', ?, ? WHERE NOT EXISTS (SELECT 1 FROM checkouts WHERE user_id = ? AND stage IN ('asked','open'))`,
    [id, user.id, c.kind, c.title.trim(), safeLink(c.url), Math.round(c.expectedUsd * 100) / 100, nowIso(), nowIso(), user.id],
  );
  if (r.changes !== 1) return { ok: false, message: "Another deal is still open. Finish or close it first." };
  await askApproval(db, user.id, {
    kind: "checkout", tripId: id, title: `Book ${c.title.trim()} for $${c.expectedUsd}?`,
    body: "Approve gives you the link. You book and pay on the site yourself. Meno fills nothing and pays nothing.",
    payload: { checkoutId: id, totalUsd: c.expectedUsd },
  });
  await (await import("../dispatch")).dispatch(db, { userId: user.id, limit: 5 }).catch(() => {});
  return { ok: true, message: "Meno asked you on Telegram and on Approvals." };
}

/** After Approve: checks the limit again, then hands the link to the user. Nothing is opened by Meno. */
export async function openForUser(db: DB, user: UserRow, id: string): Promise<string> {
  const c = await one<CheckoutRow>(db, "SELECT * FROM checkouts WHERE id = ? AND user_id = ? AND stage = 'asked'", [id, user.id]);
  if (!c) return "That approval was already used.";
  const over = overMaxBooking(user, c.expected_usd);
  const r = await run(db, "UPDATE checkouts SET stage = ?, detail = ?, updated_at = ? WHERE id = ? AND stage = 'asked'", [over ? "stopped" : "open", over ? "It is above your max booking price now." : "Open the page and book it yourself.", nowIso(), id]);
  if (r.changes !== 1) return "That approval was already used.";
  if (over) return "This is above your max booking price now. Meno stopped.";
  await logAndNotify(db, user.id, { kind: "agent_note", title: "Your booking page is ready", detail: `${c.title} · about $${c.expected_usd}. You book and pay on the site yourself.`, tone: "wait" }, { title: "Your booking page is ready", body: `${c.title}, about $${c.expected_usd}. Check the price, then book and pay on the site yourself.`, link: c.url });
  return "Open the link in Bookings and book it yourself.";
}

/** Did the user say no to the same deal in the last 30 minutes, or is a deal still open? */
export async function dealBusy(db: DB, userId: string, title: string) {
  await closeOld(db, userId);
  return !!(await one(db, "SELECT id FROM checkouts WHERE user_id = ? AND (stage IN ('asked','open') OR (title = ? AND stage IN ('declined','booked') AND updated_at > ?))", [userId, title, new Date(Date.now() - APPROVAL_TTL_MS).toISOString()]));
}
export const listCheckouts = (db: DB, userId: string) => all<CheckoutRow>(db, "SELECT * FROM checkouts WHERE user_id = ? ORDER BY created_at DESC LIMIT 20", [userId]);

export async function cancelCheckout(db: DB, userId: string, id: string) {
  const r = await run(db, "UPDATE checkouts SET stage = 'stopped', detail = 'You closed it.', updated_at = ? WHERE id = ? AND user_id = ? AND stage IN ('asked','open')", [nowIso(), id, userId]);
  if (r.changes !== 1) return false;
  await run(db, "UPDATE action_approvals SET status = 'declined', decided_at = ? WHERE user_id = ? AND kind = 'checkout' AND trip_id = ? AND status IN ('pending','approved')", [nowIso(), userId, id]);
  return true;
}
/** The user booked it. Only the reference is kept: no names, addresses or card details. */
export async function saveReference(db: DB, userId: string, id: string, ref: string) {
  const r = ref.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9.-]{3,19}$/.test(r) || /^\d{13,}$/.test(r)) return false;
  const c = await one<CheckoutRow>(db, "SELECT * FROM checkouts WHERE id = ? AND user_id = ?", [id, userId]);
  if (!c || (await run(db, "UPDATE checkouts SET reference = ?, stage = 'booked', detail = 'You booked it yourself.', updated_at = ? WHERE id = ? AND user_id = ? AND stage = 'open'", [r, nowIso(), id, userId])).changes !== 1) return false;
  await db.execute(activityStmt(userId, { kind: "booking_confirmed", title: "You booked it · reference saved", detail: c.title, tone: "ok", reference: r }));
  return true;
}
