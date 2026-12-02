import "server-only";
import { all, newId, nowIso, one, run, type DB } from "../db";
import type { UserRow } from "../auth/sessions";
import { askApproval } from "../approvals";
import { logAndNotify } from "../events";
import { activityStmt } from "../repo";
import type { EventKind } from "@/lib/events";
import { overMaxBooking } from "../user-limits";

/**
 * "Book this": a real checkout through Agent Vault. Off unless LIVE_AGENTVAULT_FILLS=1 (owner only).
 * ask (Telegram, email, app) → sign in → details (placeholders) → card (placeholders, the user's CVV and any
 * purchase approval happen live in Agent Vault) → final button, ONCE → confirmed by Agent Vault's own record.
 * Never above the user's max booking price; Agent Vault's limits stop the card on top of that.
 */
export type Stage = "asked" | "starting" | "code" | "card" | "waiting" | "placing" | "booked" | "unknown" | "blocked" | "declined" | "stopped";
export type CheckoutRow = {
  id: string; user_id: string; kind: "hotel" | "flight"; title: string; url: string; expected_usd: number; stage: Stage;
  session: string | null; wait: string | null; detail: string; reference: string | null; created_at: string; updated_at: string;
};
export const OPEN: Stage[] = ["asked", "starting", "code", "card", "waiting", "placing"];
export const checkoutAllowed = () => process.env.LIVE_AGENTVAULT_FILLS === "1";

export type FillOut = { kind: "ok"; total: number | null } | { kind: "pending"; wait: string; reason: string } | { kind: "refused"; code: string } | { kind: "denied" } | { kind: "timeout" } | { kind: "error"; message: string };
export type FieldKey = "first" | "last" | "full" | "email" | "phone" | "number" | "cvv" | "expiry";
export type Field = { selector: string; key: FieldKey; frame?: string };
/** What Meno may do in the Agent Vault browser during a checkout. There is no "read the page" and no free typing. */
export interface CheckoutPort {
  signIn(): Promise<{ session: string; ok: boolean; wait?: string; message?: string }>;
  signInStatus(session: string, wait: string): Promise<"waiting" | "signed-in" | "failed">;
  open(url: string, session?: string): Promise<string>;
  visible(session: string, selector: string, frame?: string): Promise<number>;
  press(session: string, selector: string, key: string): Promise<boolean>;
  click(session: string, selector: string): Promise<boolean>;
  fill(session: string, fields: Field[], amount?: number): Promise<FillOut>;
  pending(wait: string): Promise<FillOut | { kind: "waiting" }>;
  /** Is exactly this US dollar total written on the page? (a count, not a read) */
  showsTotal(session: string, usd: number): Promise<boolean>;
  challenge(session: string): Promise<{ wait: string } | null>;
  confirmed(session: string): Promise<boolean>;
  close(session: string): Promise<void>;
  pause(ms: number): Promise<void>;
}

/** Only these buttons may ever be pressed to place an order, and only when exactly one is on the page. */
export const FINAL_BUTTONS = ["Complete booking", "Book now", "Pay now", "Confirm and pay", "Complete purchase"];
const FRAMES = [undefined, 'iframe[title*="ayment"]', 'iframe[name*="card"]'];

/* ---------------- asking ---------------- */
export type NewCheckout = { kind: string; url: string; title: string; expectedUsd: number };
export function validateCheckout(user: Pick<UserRow, "max_booking_usd">, c: NewCheckout): string | null {
  if (c.kind !== "hotel" && c.kind !== "flight") return "Choose a hotel or a flight.";
  let u: URL;
  try {
    u = new URL(c.url);
  } catch {
    return "Paste the full link, starting with https://";
  }
  if (u.protocol !== "https:" || u.username || u.port) return "Paste a normal https:// link.";
  if (/^(localhost|\d+\.\d+\.\d+\.\d+|\[)/.test(u.hostname) || !u.hostname.includes(".") || /\.(local|internal|test)$/.test(u.hostname)) return "That link isn't a public website.";
  if (c.kind === "hotel" && !(u.hostname === "www.booking.com" && u.pathname.startsWith("/hotel/") && u.searchParams.get("checkin") && u.searchParams.get("checkout"))) return "Use a www.booking.com/hotel link with the dates chosen.";
  if (!c.title.trim() || c.title.length > 80) return "Give it a short name.";
  if (!(c.expectedUsd > 0) || c.expectedUsd > 100_000) return "Enter the total price you expect, in USD.";
  if (user.max_booking_usd === null || user.max_booking_usd === undefined) return "Set your max booking price in Settings first.";
  if (overMaxBooking(user, c.expectedUsd)) return `That is above your max booking price ($${user.max_booking_usd}).`;
  return null;
}

export async function requestCheckout(db: DB, user: UserRow, c: NewCheckout): Promise<{ ok: boolean; message: string }> {
  if (!checkoutAllowed()) return { ok: false, message: "Real bookings are switched off right now." };
  if (user.paused) return { ok: false, message: "Meno is paused. Resume it first." };
  if (!user.av_access_token_enc) return { ok: false, message: "Connect Agent Vault first (Get started)." };
  const bad = validateCheckout(user, c);
  if (bad) return { ok: false, message: bad };
  const id = newId("co_");
  // one open booking per person: the insert itself checks it, so two clicks can't make two
  const r = await run(
    db,
    `INSERT INTO checkouts (id, user_id, kind, title, url, expected_usd, stage, detail, created_at, updated_at)
     SELECT ?, ?, ?, ?, ?, ?, 'asked', '', ?, ? WHERE NOT EXISTS (SELECT 1 FROM checkouts WHERE user_id = ? AND stage IN ('asked','starting','code','card','waiting','placing'))`,
    [id, user.id, c.kind, c.title.trim(), c.url, Math.round(c.expectedUsd * 100) / 100, nowIso(), nowIso(), user.id],
  );
  if (r.changes !== 1) return { ok: false, message: "Another booking is still open. Finish or cancel it first." };
  await askApproval(db, user.id, {
    kind: "checkout", tripId: id, title: `Book ${c.title.trim()} for $${c.expectedUsd}?`,
    body: "Approve lets Meno open the checkout and fill your saved details through Agent Vault. You type the card security code yourself in Agent Vault. Decline books nothing.",
    payload: { checkoutId: id, totalUsd: c.expectedUsd },
  });
  await (await import("../dispatch")).dispatch(db, { userId: user.id, limit: 5 }).catch(() => {});
  return { ok: true, message: "Meno asked you on Telegram and here. Approve to start." };
}

/* ---------------- moving forward ---------------- */
const get = (db: DB, id: string) => one<CheckoutRow>(db, "SELECT * FROM checkouts WHERE id = ?", [id]);
/** Changes the stage only if nobody else did it first. */
async function move(db: DB, c: CheckoutRow, stage: Stage, set: Partial<Pick<CheckoutRow, "session" | "wait" | "detail">> = {}) {
  const r = await run(db, "UPDATE checkouts SET stage = ?, session = ?, wait = ?, detail = ?, updated_at = ? WHERE id = ? AND stage = ? AND updated_at = ?", [
    stage, set.session !== undefined ? set.session : c.session, set.wait !== undefined ? set.wait : c.wait, set.detail ?? c.detail, new Date(Math.max(Date.now(), Date.parse(c.updated_at) + 1)).toISOString(), c.id, c.stage, c.updated_at,
  ]);
  return r.changes === 1 ? (await get(db, c.id))! : null;
}
async function tell(db: DB, c: CheckoutRow, kind: EventKind, title: string, body: string, tone: "wait" | "ok" | "bad" | "idle", link?: string) {
  await logAndNotify(db, c.user_id, { kind, title, detail: `${c.title}. ${body}`, tone }, { title, body: `${c.title}. ${body}`, link });
}
async function stop(db: DB, port: CheckoutPort, c: CheckoutRow, stage: "stopped" | "blocked" | "declined", why: string) {
  const m = await move(db, c, stage, { wait: null, detail: why });
  if (!m) return get(db, c.id);
  if (c.session) await port.close(c.session).catch(() => {});
  await tell(db, c, stage === "blocked" ? "blocked_by_limit" : stage === "declined" ? "approval_denied" : "agent_note", stage === "blocked" ? "Blocked: over your limit" : stage === "declined" ? "Booking declined" : "Booking stopped", `${why} Nothing was booked.`, stage === "declined" ? "idle" : "bad");
  return m;
}

/** Does the next safe steps. Called after Approve and by the page while it is open; safe to call again at any time. */
export async function advance(db: DB, port: CheckoutPort, id: string): Promise<CheckoutRow | null> {
  let c = await get(db, id);
  for (let i = 0; c && i < 6; i++) {
    const before: string = c.stage + c.updated_at;
    c = await step(db, port, c);
    if (!c || c.stage + c.updated_at === before || !["starting", "card", "placing"].includes(c.stage)) break;
  }
  return c;
}

async function step(db: DB, port: CheckoutPort, c: CheckoutRow): Promise<CheckoutRow | null> {
  if (!OPEN.includes(c.stage) || c.stage === "asked") return c;
  if (!checkoutAllowed() && c.stage !== "placing") return stop(db, port, c, "stopped", "Real bookings were switched off.");
  const user = (await one<UserRow>(db, "SELECT * FROM users WHERE id = ?", [c.user_id]))!;
  if (c.stage !== "placing" && (user.paused || overMaxBooking(user, c.expected_usd) || user.max_booking_usd === null)) return stop(db, port, c, "stopped", user.paused ? "Meno was paused." : "It is above your max booking price now.");

  if (c.stage === "starting") {
    // another tab or server may be doing this right now: give it two minutes
    if (c.detail === "working" && Date.now() - Date.parse(c.updated_at) < 120_000) return c;
    if (c.detail === "working") return stop(db, port, c, "stopped", "Starting took too long.");
    const mine = await move(db, c, "starting", { detail: "working" });
    if (!mine) return get(db, c.id);
    c = mine;
    if (c.kind === "flight") {
      const session = await port.open(c.url).catch(() => "");
      if (!session) return stop(db, port, c, "stopped", "Agent Vault couldn't open the page.");
      return move(db, c, "card", { session, detail: "" });
    }
    const s = await port.signIn().catch(() => null);
    if (!s?.session) return stop(db, port, c, "stopped", s?.message ?? "Agent Vault couldn't open Booking.com.");
    if (s.wait) {
      const m = await move(db, c, "code", { session: s.session, wait: s.wait, detail: "" });
      if (m) await tell(db, m, "approval_needed", "Enter the Booking.com code in Agent Vault", "Type the code on Agent Vault's live page. Meno continues by itself.", "wait", "https://app.agentvault.io/dashboard/activity");
      return m ?? get(db, c.id);
    }
    if (!s.ok) return stop(db, port, { ...c, session: s.session }, "stopped", "Booking.com did not sign in.");
    return move(db, c, "card", { session: s.session, detail: "" });
  }

  if (c.stage === "code") {
    const r = await port.signInStatus(c.session!, c.wait!).catch(() => "waiting" as const);
    if (r === "waiting") return Date.now() - Date.parse(c.updated_at) > 15 * 60_000 ? stop(db, port, c, "stopped", "The code wasn't entered in time.") : c;
    if (r === "failed") return stop(db, port, c, "stopped", "Booking.com did not sign in.");
    return move(db, c, "card", { wait: null, detail: "" });
  }

  if (c.stage === "card") {
    if (c.detail === "working") return Date.now() - Date.parse(c.updated_at) < 180_000 ? c : stop(db, port, c, "stopped", "Filling the form took too long.");
    const mine = await move(db, c, "card", { detail: "working" });
    if (!mine) return get(db, c.id);
    c = mine;
    const s = c.session!;
    try {
      if (c.kind === "hotel") {
        await port.open(c.url, s);
        await port.pause(3000);
        if (!(await port.press(s, "select.hprt-nos-select >> nth=0", "1"))) return stop(db, port, c, "stopped", "The room can't be chosen. It may be sold out.");
        await port.click(s, "button.js-reservation-button"); // only opens the details form
        await port.pause(6000);
        const next = 'button[name=book]:has-text("Next: Final details")';
        if (!(await port.visible(s, next))) return stop(db, port, c, "stopped", "Booking.com didn't open the details form.");
        const details: Field[] = [];
        for (const [sel, key] of [["input[name=firstname]:visible", "first"], ["input[name=lastname]:visible", "last"], ["input[name=email]:visible", "email"], ["input[name*=phone]:visible", "phone"]] as const) if (await port.visible(s, sel)) details.push({ selector: sel, key });
        const d = await port.fill(s, details);
        if (d.kind === "pending") return waitFor(db, c, d.wait, d.reason);
        if (d.kind !== "ok") return stop(db, port, c, "stopped", "Your saved details couldn't be filled. Check Identity in Agent Vault.");
        await port.click(s, next);
        await port.pause(7000);
        if (await port.visible(s, next)) return stop(db, port, c, "stopped", "Booking.com needs a detail that isn't saved in Agent Vault.");
      } else {
        await port.pause(4000);
        const details: Field[] = [];
        for (const [a, key] of [["given-name", "first"], ["family-name", "last"], ["email", "email"], ["tel-national", "phone"]] as const) if ((await port.visible(s, `input[autocomplete="${a}"]:visible`)) === 1) details.push({ selector: `input[autocomplete="${a}"]:visible`, key });
        if (details.length) {
          const d = await port.fill(s, details);
          if (d.kind === "pending") return waitFor(db, c, d.wait, d.reason);
          if (d.kind !== "ok") return stop(db, port, c, "stopped", "Your saved details couldn't be filled. Check Identity in Agent Vault.");
        }
      }
      return await card(db, port, c);
    } catch {
      return stop(db, port, c, "stopped", "Agent Vault's connection broke.");
    }
  }

  if (c.stage === "waiting") {
    const r = await port.pending(c.wait!).catch(() => ({ kind: "waiting" as const }));
    if (r.kind === "waiting") return Date.now() - Date.parse(c.updated_at) > 20 * 60_000 ? stop(db, port, c, "stopped", "Agent Vault's approval ran out.") : c;
    return afterFill(db, port, c, r);
  }

  // placing: the button was pressed once and is NEVER pressed again; only the result is checked
  if (await port.confirmed(c.session!).catch(() => false)) {
    const m = await move(db, c, "booked", { wait: null, detail: "Agent Vault saw the confirmation page." });
    if (!m) return get(db, c.id);
    await port.close(c.session!).catch(() => {});
    await tell(db, m, "booking_confirmed", "Booking confirmed", `About $${c.expected_usd}. Add the booking reference from your email in Bookings.`, "ok");
    return m;
  }
  if (!c.wait) {
    const ch = await port.challenge(c.session!).catch(() => null);
    if (ch) {
      const m = await move(db, c, "placing", { wait: ch.wait });
      if (m) await tell(db, m, "approval_needed", "Your bank wants a check", "Finish it on Agent Vault's live page. Meno continues by itself.", "wait", "https://app.agentvault.io/dashboard/activity");
      return m ?? get(db, c.id);
    }
  }
  if (Date.now() - Date.parse(c.updated_at) > 12 * 60_000) {
    const m = await move(db, c, "unknown", { detail: "No confirmation was seen. Check your email and card before you try again." });
    if (m) {
      await port.close(c.session!).catch(() => {});
      await tell(db, m, "agent_note", "Booking result unknown", "No confirmation was seen. Check your email and card before you try again. Meno won't press the button again.", "bad");
    }
    return m ?? get(db, c.id);
  }
  return c;
}

async function waitFor(db: DB, c: CheckoutRow, wait: string, reason: string) {
  const m = await move(db, c, "waiting", { wait, detail: /new_destination|new_site/.test(reason) ? "site" : "card" });
  if (!m) return get(db, c.id);
  const what = /cvv/.test(reason) ? "Type your card security code in Agent Vault" : /destination|site/.test(reason) ? "Approve this website in Agent Vault" : "Approve the purchase in Agent Vault";
  await tell(db, m, "approval_needed", what, "Only you can do this. Meno continues by itself.", "wait", "https://app.agentvault.io/dashboard/activity");
  return m;
}

async function card(db: DB, port: CheckoutPort, c: CheckoutRow): Promise<CheckoutRow | null> {
  const s = c.session!;
  for (const frame of FRAMES) {
    const num = (await port.visible(s, 'input[autocomplete="cc-number"], input[name=number]', frame)) === 1;
    if (!num) continue;
    const f: Field[] = [];
    if ((await port.visible(s, 'input[autocomplete="cc-name"]', frame)) === 1) f.push({ selector: 'input[autocomplete="cc-name"]', key: "full", frame });
    if ((await port.visible(s, 'input[autocomplete="cc-exp"], input[name=expirationDate]', frame)) === 1) f.push({ selector: 'input[autocomplete="cc-exp"], input[name=expirationDate]', key: "expiry", frame });
    f.push({ selector: 'input[autocomplete="cc-number"], input[name=number]', key: "number", frame });
    if ((await port.visible(s, 'input[autocomplete="cc-csc"], input[name=cvc]', frame)) === 1) f.push({ selector: 'input[autocomplete="cc-csc"], input[name=cvc]', key: "cvv", frame });
    return afterFill(db, port, c, await port.fill(s, f, c.expected_usd));
  }
  return stop(db, port, c, "stopped", "This isn't a card payment page yet. Open the last checkout page and use its link.");
}

async function afterFill(db: DB, port: CheckoutPort, c: CheckoutRow, r: FillOut): Promise<CheckoutRow | null> {
  if (r.kind === "pending") return waitFor(db, c, r.wait, r.reason);
  if (r.kind === "refused") return stop(db, port, c, /limit/.test(r.code) ? "blocked" : "stopped", /limit/.test(r.code) ? "Agent Vault refused the card: it is over your limit." : "Agent Vault refused the card.");
  if (r.kind === "denied") return stop(db, port, c, "declined", "You declined it in Agent Vault.");
  if (r.kind === "timeout") return stop(db, port, c, "stopped", "Agent Vault's approval ran out.");
  if (r.kind === "error") return stop(db, port, c, "stopped", "The form couldn't be filled.");
  // the website approval was for the details: the card hasn't been tried yet
  if (c.stage === "waiting" && c.detail === "site") return move(db, c, "card", { wait: null, detail: "" });
  if (r.total !== null && r.total > c.expected_usd * 1.02) return stop(db, port, c, "stopped", `The page asks for $${r.total}, more than the $${c.expected_usd} you approved.`);
  const s = c.session!;
  // Agent Vault didn't report the page's total: the approved total must be written there, or nothing is pressed
  if (r.total === null && !(await port.showsTotal(s, c.expected_usd).catch(() => false))) return stop(db, port, c, "stopped", `The page doesn't show the $${c.expected_usd} total you approved.`);
  if (!checkoutAllowed()) return stop(db, port, c, "stopped", "Real bookings were switched off.");
  const found: string[] = [];
  for (const label of FINAL_BUTTONS) {
    const sel = `button:has-text("${label}"):visible`;
    if ((await port.visible(s, sel)) === 1) found.push(sel);
  }
  if (found.length !== 1) return stop(db, port, c, "stopped", "Meno couldn't find the one final button, so it pressed nothing.");
  // written down BEFORE pressing: if anything breaks now, it can never be pressed twice
  const m = await move(db, c, "placing", { wait: null, detail: "" });
  if (!m) return get(db, c.id);
  await port.click(s, found[0]).catch(() => false);
  await port.pause(8000);
  return get(db, c.id);
}

/* ---------------- for the page ---------------- */
export const listCheckouts = (db: DB, userId: string) => all<CheckoutRow>(db, "SELECT * FROM checkouts WHERE user_id = ? ORDER BY created_at DESC LIMIT 20", [userId]);
export const startApproved = async (db: DB, id: string, userId: string) => (await run(db, "UPDATE checkouts SET stage = 'starting', detail = '', updated_at = ? WHERE id = ? AND user_id = ? AND stage = 'asked'", [nowIso(), id, userId])).changes === 1;
/** Before the button is pressed, the user can always cancel. */
export async function cancelCheckout(db: DB, port: CheckoutPort | null, userId: string, id: string) {
  const c = await one<CheckoutRow>(db, "SELECT * FROM checkouts WHERE id = ? AND user_id = ?", [id, userId]);
  if (!c || !["asked", "starting", "code", "card", "waiting"].includes(c.stage)) return false;
  const m = await move(db, c, "stopped", { wait: null, detail: "You cancelled it." });
  if (!m) return false;
  if (c.session && port) await port.close(c.session).catch(() => {});
  await run(db, "UPDATE action_approvals SET status = 'declined', decided_at = ? WHERE user_id = ? AND kind = 'checkout' AND trip_id = ? AND status IN ('pending','approved')", [nowIso(), userId, id]);
  await db.execute(activityStmt(userId, { kind: "agent_log", title: "Booking cancelled", detail: c.title, tone: "idle" }));
  return true;
}
/** Only the reference is kept: no names, addresses or card details. */
export async function saveReference(db: DB, userId: string, id: string, ref: string) {
  const r = ref.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9.-]{3,19}$/.test(r) || /^\d{13,}$/.test(r)) return false;
  const c = await one<CheckoutRow>(db, "SELECT * FROM checkouts WHERE id = ? AND user_id = ? AND stage IN ('booked','unknown')", [id, userId]);
  if (!c) return false;
  await db.batch(
    [
      { sql: "UPDATE checkouts SET reference = ?, stage = 'booked', updated_at = ? WHERE id = ? AND user_id = ?", args: [r, nowIso(), id, userId] },
      activityStmt(userId, { kind: "booking_confirmed", title: "Booking reference saved", detail: c.title, tone: "ok", reference: r }),
    ],
    "write",
  );
  return true;
}
