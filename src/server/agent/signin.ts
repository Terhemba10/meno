import "server-only";
import { one, run, type DB } from "../db";
import { logAndNotify } from "../events";
import { plainError } from "@/lib/plain-error";
import { isBookingCom } from "./av-oauth";
import type { AgentVault } from "./agentvault";

/**
 * Booking.com sign-in through Agent Vault, including the code Booking.com emails to the owner.
 *   start  → Agent Vault fills the saved login (placeholders). No code asked: done.
 *   code   → Agent Vault hands the live page to the owner; Meno alerts them and waits ("waiting").
 *   check  → polled by the page (and by every run): once the owner is done, Meno verifies the
 *            signed-in page itself and continues. Meno never reads, asks for or types the code.
 */
export type PreparedBooking = {
  id: string; tripId: string; route: string; airline: string; flight: string; depart: string; tz: string;
  totalUsd: number; cardLabel: string | null; mock: boolean;
};
type Open = { state: "starting" | "waiting"; session: string; wait: string; expiresAt: string | null; url: string | null; label: string; at: string; booking: PreparedBooking | null };
export type SignInView = { state: "none" | "starting" | "waiting" | "signed-in" | "failed" | "expired"; message: string; url?: string; expiresAt?: string | null };

const key = (userId: string) => `signin:${userId}`;
const now = () => new Date().toISOString();
const DASHBOARD = "https://app.agentvault.io/dashboard/activity";
/** real sign-ins have their own switch, so card fills stay off */
export const signInAllowed = () => process.env.LIVE_AGENTVAULT_SIGNIN === "1";

async function read(db: DB, userId: string) {
  const r = await one<{ value: string }>(db, "SELECT value FROM app_kv WHERE key = ?", [key(userId)]);
  return r ? { raw: r.value, open: JSON.parse(r.value) as Open } : null;
}
/** Only one caller may finish a sign-in (two open tabs, a tab and a run): the row it read must still be there. */
async function claim(db: DB, userId: string, raw: string) {
  return (await run(db, "DELETE FROM app_kv WHERE key = ? AND value = ?", [key(userId), raw])).changes === 1;
}
async function saveBooking(db: DB, userId: string, b: PreparedBooking, session: string) {
  await run(
    db,
    `INSERT INTO bookings (id, user_id, trip_id, route, airline, flight, depart, tz, total_usd, status, site, card_label, reason, prepared_at, updated_at, mock, av_session)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'prepared', 'booking.com', ?, ?, ?, ?, ?, ?)`,
    [b.id, userId, b.tripId, b.route, b.airline, b.flight, b.depart, b.tz, b.totalUsd, b.cardLabel, b.mock ? "Prepared up to the payment step (no fare hold offered)" : "Signed in to Booking.com. The payment page is not open yet.", now(), now(), b.mock ? 1 : 0, session],
  );
}
async function succeeded(db: DB, userId: string, av: AgentVault, o: Pick<Open, "session" | "label" | "booking">, codeEntered: boolean) {
  if (o.booking) await saveBooking(db, userId, o.booking, o.session);
  else await av.close(o.session);
  const detail = `Login “${o.label}” · Meno saw placeholder tokens only${codeEntered ? " · you entered the code in Agent Vault" : ""}`;
  await logAndNotify(db, userId, { kind: "av_signin", title: "Signed in to Booking.com through Agent Vault", detail, tone: "watch", tripId: o.booking?.tripId }, {
    title: "Signed in to Booking.com",
    body: `${detail}. No card was used.`,
  });
}
async function failed(db: DB, userId: string, title: string, detail: string, tripId?: string | null) {
  await logAndNotify(db, userId, { kind: "error_signin_failed", title, detail, tone: "bad", tripId: tripId ?? null }, { title, body: detail });
}

export async function startSignIn(db: DB, userId: string, av: AgentVault, booking: PreparedBooking | null = null): Promise<SignInView> {
  if (av.mode === "live" && !signInAllowed()) return { state: "failed", message: "Real sign-ins are switched off." };
  const lock: Open = { state: "starting", session: "", wait: "", expiresAt: new Date(Date.now() + 120_000).toISOString(), url: null, label: "", at: now(), booking };
  const raw = JSON.stringify(lock);
  // one sign-in at a time per user; a start that died is replaced after 2 minutes
  const prev = await read(db, userId);
  if (prev?.open.state === "starting" && Date.parse(prev.open.expiresAt ?? "") < Date.now()) await claim(db, userId, prev.raw);
  const got = await run(db, "INSERT INTO app_kv (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO NOTHING", [key(userId), raw, now()]);
  if (got.changes !== 1) return view((await read(db, userId))?.open ?? null);

  let session = "";
  try {
    const cat = await av.catalog("https://www.booking.com");
    const login = cat.logins.find((l) => isBookingCom(l.website));
    if (!login) throw new Error("No Booking.com login in Agent Vault. Add it in Vault → Logins.");
    const r = await av.signIn({ site: "booking.com", loginUrl: "https://account.booking.com/sign-in", login });
    session = r.session;
    if (r.challenge) {
      const o: Open = { ...lock, state: "waiting", session, wait: r.challenge.wait, expiresAt: r.challenge.expiresAt, url: r.challenge.url ?? DASHBOARD, label: login.label };
      await run(db, "UPDATE app_kv SET value = ?, updated_at = ? WHERE key = ? AND value = ?", [JSON.stringify(o), now(), key(userId), raw]);
      const body = "Booking.com emailed you a code. Open the live page in Agent Vault and type the code there. Don't click the link in Booking.com's email. Meno continues by itself.";
      await logAndNotify(db, userId, { kind: "approval_needed", title: "Enter the Booking.com code in Agent Vault", detail: body, tone: "wait", tripId: booking?.tripId ?? null }, { title: "Enter the Booking.com code in Agent Vault", body, link: o.url! });
      return view(o);
    }
    if (!r.ok) throw new Error(r.detail);
    await claim(db, userId, raw);
    await succeeded(db, userId, av, { session, label: login.label, booking }, false);
    return { state: "signed-in", message: "Signed in to Booking.com." };
  } catch (e) {
    await claim(db, userId, raw);
    if (session) await av.close(session).catch(() => {});
    await failed(db, userId, "Sign-in failed · Booking.com", plainError(e), booking?.tripId);
    return { state: "failed", message: plainError(e) };
  }
}

function view(o: Open | null): SignInView {
  if (!o) return { state: "none", message: "" };
  if (o.state === "starting") return { state: "starting", message: "Agent Vault is opening Booking.com…" };
  return { state: "waiting", message: "Booking.com emailed you a code. Type it in Agent Vault.", url: o.url ?? DASHBOARD, expiresAt: o.expiresAt };
}

export const signInView = async (db: DB, userId: string) => view((await read(db, userId))?.open ?? null);

/** Collects a waiting sign-in: still waiting, signed in, or failed. Safe to call as often as needed. */
export async function checkSignIn(db: DB, userId: string, av: AgentVault): Promise<SignInView> {
  const cur = await read(db, userId);
  if (!cur || cur.open.state !== "waiting") return view(cur?.open ?? null);
  const o = cur.open;
  // a network error is not an answer: keep waiting and ask again
  const r = await av.signInStatus({ session: o.session, wait: o.wait }).catch(() => ({ state: "waiting" as const, detail: "" }));
  const overdue = !!o.expiresAt && Date.parse(o.expiresAt) + 60_000 < Date.now();
  if (r.state === "waiting" && !overdue) return view(o);
  if (!(await claim(db, userId, cur.raw))) return view((await read(db, userId))?.open ?? null);
  if (r.state === "signed-in") {
    await succeeded(db, userId, av, o, true);
    return { state: "signed-in", message: "Signed in to Booking.com." };
  }
  await av.close(o.session).catch(() => {});
  const expired = r.state === "expired" || r.state === "waiting";
  const message = expired ? "The code wasn't entered in time. Press the button to try again." : r.detail || "Booking.com did not sign in.";
  await failed(db, userId, expired ? "Booking.com code expired" : "Sign-in failed · Booking.com", message, o.booking?.tripId);
  return { state: expired ? "expired" : "failed", message };
}

