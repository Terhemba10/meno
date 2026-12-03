"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { db } from "@/server/db";
import { endSession, requireUser } from "@/server/auth/current";
import { airportByCode } from "@/server/airports";
import {
  createTrip,
  deleteTrip,
  getTrip,
  logActivity,
  removeSample,
  deleteAccount,
  setSkipped,
  setNotificationPref,
  setTripPaused,
  updateSettings,
  updateTrip,
  validateTrip,
  type TripInput,
} from "@/server/repo";
import { seedSample } from "@/server/sample";
import { EVENTS } from "@/lib/events";

const isOwner = (email: string) => !!process.env.OWNER_EMAIL && email === process.env.OWNER_EMAIL.trim().toLowerCase();

/* Every action re-reads the session itself (never trusts the client) and scopes to that user. */

export type TripFormData = {
  name: string;
  from: string;
  to: string;
  tripType: "one-way" | "round";
  dateFrom: string;
  dateTo: string;
  returnFrom?: string;
  returnTo?: string;
  adults: number;
  cabin: string;
  maxStops: number;
  maxLayoverH: number;
  allowOvernightChange: boolean;
  nightFrom?: string;
  nightTo?: string;
  minPrice: number;
  maxPrice: number;
  currency: string;
  passengerName?: string;
};

export async function saveTripAction(id: string | null, f: TripFormData, redirectTo = "/trips"): Promise<{ ok: false; errors: Record<string, string> } | void> {
  const user = await requireUser();
  const from = airportByCode(f.from);
  const to = airportByCode(f.to);
  const input: TripInput = {
    name: f.name || (from && to ? `${from.city} to ${to.city}` : ""),
    fromCode: from?.code ?? "",
    fromCity: from?.city ?? "",
    fromTz: from?.tz ?? "UTC",
    fromAirports: from?.airports ?? [],
    toCode: to?.code ?? "",
    toCity: to?.city ?? "",
    toAirports: to?.airports ?? [],
    tripType: f.tripType === "round" ? "round" : "one-way",
    dateFrom: f.dateFrom,
    dateTo: f.dateTo,
    returnFrom: f.returnFrom || null,
    returnTo: f.returnTo || null,
    adults: Number(f.adults),
    cabin: f.cabin,
    maxStops: Number(f.maxStops),
    maxLayoverH: Number(f.maxLayoverH),
    allowOvernightChange: !!f.allowOvernightChange,
    nightFrom: f.nightFrom || null,
    nightTo: f.nightTo || null,
    minPrice: Number(f.minPrice),
    maxPrice: Number(f.maxPrice),
    currency: f.currency,
    passengerName: f.passengerName || null,
  };
  const errors = validateTrip(input);
  if (!from) errors.from = "Choose where you fly from (pick from the list).";
  if (!to) errors.to = "Choose where you fly to (pick from the list).";
  if (Object.keys(errors).length) return { ok: false, errors };

  const trip = id ? await updateTrip((await db()), user.id, id, input) : await createTrip((await db()), user.id, input);
  if (!trip) return { ok: false, errors: { form: "This trip no longer exists." } };
  await logActivity((await db()), user.id, {
    kind: id ? "trip_updated" : "trip_created",
    title: id ? `Trip updated · ${trip.from_code} → ${trip.to_code}` : `Trip created · ${trip.from_code} → ${trip.to_code}`,
    detail: `${trip.name} · ${trip.date_from} to ${trip.date_to} · range ${trip.min_price}–${trip.max_price} ${trip.currency}`,
    tone: "watch",
    tripId: trip.id,
  });
  revalidatePath("/", "layout");
  redirect(redirectTo === "/get-started" ? "/get-started" : "/trips");
}

export async function toggleTripPauseAction(id: string) {
  const user = await requireUser();
  const t = await getTrip((await db()), user.id, id);
  if (!t) return;
  await setTripPaused((await db()), user.id, id, t.status !== "paused");
  revalidatePath("/", "layout");
}

export async function deleteTripAction(id: string) {
  const user = await requireUser();
  const t = await getTrip((await db()), user.id, id);
  if (t && await deleteTrip((await db()), user.id, id))
    await logActivity((await db()), user.id, { kind: "trip_deleted", title: `Trip deleted · ${t.from_code} → ${t.to_code}`, detail: t.name, tone: "idle" });
  revalidatePath("/", "layout");
}

export async function updateSettingsAction(patch: Record<string, unknown>): Promise<{ ok: boolean; rejected: string[] }> {
  const user = await requireUser();
  const rejected = await updateSettings((await db()), user.id, patch);
  revalidatePath("/", "layout");
  return { ok: rejected.length === 0, rejected };
}

export async function saveThemeAction(theme: string) {
  const user = await requireUser();
  await updateSettings((await db()), user.id, { theme });
}

export async function setPausedAction(paused: boolean) {
  const user = await requireUser();
  await updateSettings((await db()), user.id, { paused });
  const detail = paused ? "No fare checks, x402 payments or bookings until you resume." : "Fare checks run on your schedule again.";
  await (await import("@/server/events")).logAndNotify(await db(), user.id, { kind: paused ? "meno_paused" : "meno_resumed", title: paused ? "Meno paused" : "Meno resumed", detail, tone: paused ? "idle" : "watch" }, { title: paused ? "Meno paused" : "Meno resumed", body: detail });
  revalidatePath("/", "layout");
}

export async function setNotificationPrefAction(kind: string, channel: "telegram" | "email", on: boolean) {
  const user = await requireUser();
  if (!EVENTS.some((e) => e.kind === kind)) return;
  await setNotificationPref((await db()), user.id, kind, channel, on);
}

export async function sampleDataAction(add: boolean) {
  const user = await requireUser();
  if (add) await seedSample((await db()), user.id);
  else await removeSample((await db()), user.id);
  revalidatePath("/", "layout");
}

export async function skipStepAction(step: string, skipped: boolean) {
  const user = await requireUser();
  const list = new Set<string>(JSON.parse(user.onboarding_skipped || "[]"));
  if (skipped) list.add(step);
  else list.delete(step);
  await setSkipped(await db(), user.id, JSON.stringify([...list]));
  revalidatePath("/", "layout");
}

/** Permanently deletes the signed-in user's account (requires typing DELETE). */
export async function deleteAccountAction(confirm: string) {
  const user = await requireUser();
  if (confirm.trim() !== "DELETE") return { ok: false, message: "Type DELETE to confirm." };
  await deleteAccount(await db(), user.id);
  await endSession();
  redirect("/sign-in?error=account-deleted");
}

/* ---------------- agent ---------------- */

/** "Check fares now": one agent run for the signed-in user (MOCK unless the owner switched live mode on). */
export async function checkFaresNowAction(): Promise<{ ok: boolean; summary: string; mode: string }> {
  const user = await requireUser();
  const { startRun, modeFor } = await import("@/server/agent/runner");
  const r = await startRun(await db(), user, { trigger: "manual", budgetMs: 50_000 });
  revalidatePath("/", "layout");
  return { ok: true, summary: r.summary, mode: modeFor(user) };
}

/** Approve / Decline on the Approvals page (the same one-action approval as in Telegram and email). */
export async function decideInAppAction(id: string, d: "approve" | "decline"): Promise<string> {
  const user = await requireUser();
  const database = await db();
  const { decide } = await import("@/server/approvals");
  const r = await decide(database, user.id, String(id), d === "approve" ? "approve" : "decline", "app");
  revalidatePath("/", "layout");
  if (r.state === "approved") {
    after(async () => {
      const { carryOut } = await import("@/server/agent/carry-out");
      await carryOut(database, r.approval).catch(() => {});
    });
    return "Approved. Meno is doing it now. See Activity for the result.";
  }
  return r.state === "declined" ? "Declined. Nothing will be paid." : r.state === "expired" ? "This ran out. Meno will ask again." : "This was already answered.";
}

/** MOCK only: simulate the owner's answer in Agent Vault for a MOCK booking (no real payment exists). */
export async function simulateApprovalAction(bookingId: string, answer: "approve" | "deny") {
  const user = await requireUser();
  const d = await db();
  const b = await (await import("@/server/db")).one<import("@/server/repo").BookingRow & { mock: number }>(d, "SELECT * FROM bookings WHERE id = ? AND user_id = ? AND status = 'approval'", [bookingId, user.id]);
  if (!b || !b.mock) return; // never for a real booking
  const { applyOutcome } = await import("@/server/agent/engine");
  const { recordedAgentVault } = await import("@/server/agent/agentvault");
  const { newId } = await import("@/server/db");
  const ctx = {
    db: d, user, mode: "mock" as const, llm: null, rates: {}, runId: newId("run_"), trigger: "manual" as const, deadline: Date.now() + 20_000, steps: [], trips: new Map(),
    av: recordedAgentVault({ limits: { perTransaction: null, confirmAbove: null } }), appUrl: process.env.APP_URL ?? "",
  };
  await applyOutcome(ctx, b, answer === "approve" ? { kind: "success", reference: `MOCK-${b.id.slice(-6).toUpperCase()}` } : { kind: "denied" });
  revalidatePath("/", "layout");
}

/* ---------------- notifications (Phase 5) ---------------- */

/** One-time t.me/MenoFlightBot?start=<token> link (30 min). Tapping Start links the chat automatically. */
export async function createTelegramLinkAction(): Promise<{ url: string }> {
  const user = await requireUser();
  const { createLinkToken } = await import("@/server/telegram");
  return { url: (await createLinkToken(await db(), user.id)).url };
}

export async function disconnectTelegramAction() {
  const user = await requireUser();
  await (await import("@/server/telegram-bot")).unlinkTelegram(await db(), user.id);
  revalidatePath("/", "layout");
}

/** Sends a test alert on both channels right away and reports what happened on each. */
export async function sendTestNotificationAction(): Promise<{ telegram: string; email: string }> {
  const user = await requireUser();
  const d = await db();
  const { logAndNotify } = await import("@/server/events");
  await logAndNotify(
    d,
    user.id,
    { kind: "agent_note", title: "Test notification", detail: "Sent from Settings.", tone: "idle" },
    { title: "Test notification from Meno", body: "If you can read this, Meno can reach you here. Alerts look like this: a title, what happened, the time and a link.", link: `${process.env.APP_URL ?? ""}/settings` },
  );
  const rows = await (await import("@/server/db")).all<{ channel: string; status: string; last_error: string | null }>(
    d,
    "SELECT channel, status, last_error FROM notifications WHERE user_id = ? AND title = 'Test notification from Meno' ORDER BY created_at DESC LIMIT 2",
    [user.id],
  );
  const say = (ch: string) => {
    const r = rows.find((x) => x.channel === ch);
    return !r ? "not sent" : r.status === "sent" ? "sent ✓" : r.last_error ? `not sent. ${r.last_error}` : "not sent yet";
  };
  revalidatePath("/", "layout");
  return { telegram: say("telegram"), email: say("email") };
}

/** Sends today's summary email now (routine updates waiting for the daily summary). */
export async function sendSummaryNowAction(): Promise<{ message: string }> {
  const user = await requireUser();
  const r = (await (await import("@/server/dispatch")).sendDailySummaries(await db(), { userId: user.id, force: true }))[0];
  if (!r) return { message: "Nothing to send." };
  if (r.reason === "blocked") return { message: "Email alerts need a verified domain. Use Telegram." };
  if (r.sent) return { message: `Summary sent with ${r.items} update${r.items === 1 ? "" : "s"}.` };
  return { message: r.items ? "Couldn't send it just now. Try again in a minute." : "No routine updates are waiting for a summary yet." };
}

/* ---------------- selling fare checks (owner only) ---------------- */

export async function saveSellerCapAction(n: number): Promise<{ ok: boolean; message: string }> {
  const user = await requireUser();
  if (!isOwner(user.email)) return { ok: false, message: "Only the owner can change this." };
  if (!Number.isInteger(n) || n < 0 || n > 20) return { ok: false, message: "Choose a whole number from 0 to 20." };
  await (await import("@/server/seller/seller")).setUpstreamCap(await db(), n);
  await logActivity(await db(), user.id, { kind: "agent_log", title: "Fresh checks for other agents", detail: `Set to ${n} a day.`, tone: "idle" });
  revalidatePath("/settings");
  return { ok: true, message: "Saved." };
}

/* ---------------- "Pay in Nigeria" (owner only) ---------------- */

const payout = () => import("@/server/payout/payout");
const payoutPort = async () => (await import("@/server/payout/live")).livePayoutPort();
export async function quoteAction(kind: string, amount: string): Promise<{ sell: string; buy: string } | { error: string }> {
  const user = await requireUser();
  const { parseAmount, show } = await payout();
  const n = parseAmount(String(amount).trim());
  if (!isOwner(user.email) || (kind !== "USDT" && kind !== "NGN") || !n) return { error: "Enter an amount, like 2 or 2000." };
  const q = await (await payoutPort()).preview(kind, n).catch(() => null);
  return q ? { sell: show(q.sell), buy: show(q.buy) } : { error: "No price for this amount right now. The smallest payment is about 1 USD₮." };
}
export async function addRecipientAction(f: { name: string; address: string; note: string }): Promise<{ ok: boolean; message: string }> {
  const user = await requireUser();
  if (!isOwner(user.email)) return { ok: false, message: "Only the owner can send for now." };
  const bad = await (await payout()).addRecipient(await db(), user, { name: String(f.name), address: String(f.address), note: String(f.note) });
  revalidatePath("/pay-nigeria");
  return bad ? { ok: false, message: bad } : { ok: true, message: "Saved." };
}
export async function removeRecipientAction(id: string) {
  const user = await requireUser();
  await (await payout()).removeRecipient(await db(), user.id, id);
  revalidatePath("/pay-nigeria");
}
export async function requestPayoutAction(f: { recipientId: string; kind: string; amount: string }): Promise<{ ok: boolean; message: string }> {
  const user = await requireUser();
  const r = await (await payout()).requestPayout(await db(), await payoutPort(), user, { recipientId: String(f.recipientId), kind: String(f.kind), amount: String(f.amount) });
  revalidatePath("/pay-nigeria");
  return r;
}
export async function advancePayoutAction(id: string) {
  const user = await requireUser();
  const d = await db();
  const p = (await (await payout()).listPayouts(d, user.id)).find((x) => x.id === id);
  if (p) await (await payout()).advancePayout(d, await payoutPort(), p.id, 20_000).catch(() => {});
  revalidatePath("/pay-nigeria");
}
export async function cancelPayoutAction(id: string) {
  const user = await requireUser();
  await (await payout()).cancelPayout(await db(), user.id, id);
  revalidatePath("/pay-nigeria");
}
export async function savePayoutLimitAction(n: number): Promise<{ ok: boolean; message: string }> {
  const user = await requireUser();
  if (!isOwner(user.email)) return { ok: false, message: "Only the owner can change this." };
  const ok = await (await payout()).setDailyLimit(await db(), n);
  if (ok) await logActivity(await db(), user.id, { kind: "settings_changed", title: "Daily payment limit changed", detail: `Now ${n} USD₮ a day.`, tone: "idle" });
  revalidatePath("/pay-nigeria");
  return ok ? { ok, message: "Saved." } : { ok, message: "Choose a whole number from 0 to 50." };
}

/* ---------------- "Book this" ---------------- */

export async function bookThisAction(f: { kind: string; url: string; title: string; expectedUsd: number }): Promise<{ ok: boolean; message: string }> {
  const user = await requireUser();
  const r = await (await import("@/server/agent/checkout")).requestCheckout(await db(), user, { kind: String(f.kind), url: String(f.url), title: String(f.title), expectedUsd: Number(f.expectedUsd) });
  revalidatePath("/bookings");
  return r;
}
export async function cancelCheckoutAction(id: string) {
  const user = await requireUser();
  await (await import("@/server/agent/checkout")).cancelCheckout(await db(), user.id, id);
  revalidatePath("/bookings");
}
export async function saveReferenceAction(id: string, ref: string): Promise<{ ok: boolean; message: string }> {
  const user = await requireUser();
  const ok = await (await import("@/server/agent/checkout")).saveReference(await db(), user.id, id, String(ref));
  revalidatePath("/bookings");
  return ok ? { ok, message: "Saved." } : { ok, message: "That doesn't look like a booking reference." };
}

/* ---------------- Self Agent ID (Phase 6) ---------------- */

export async function startSelfAction(): Promise<{ ok: true; scanUrl: string; deepLink: string; expiresAt: string } | { ok: false; message: string }> {
  const user = await requireUser();
  try {
    const r = await (await import("@/server/self")).startRegistration(await db(), user);
    return { ok: true, ...r };
  } catch {
    return { ok: false, message: "Self couldn't start just now. Try again in a minute." };
  }
}

export async function disconnectSelfAction() {
  const user = await requireUser();
  await (await import("@/server/self")).disconnectSelf(await db(), user.id);
  await logActivity(await db(), user.id, { kind: "account_self_verified", title: "Self ID disconnected", detail: "Meno no longer signs requests with your Self Agent ID.", tone: "idle" });
  revalidatePath("/", "layout");
}

/** Signs a real request with the user's Self Agent ID and sends it to Meno's public verifier. */
export async function signedTestRequestAction(): Promise<{ valid: boolean; detail: string }> {
  const user = await requireUser();
  const { signRequest } = await import("@/server/self");
  const url = `${(process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "")}/api/self/verify`;
  const body = JSON.stringify({ hello: "from Meno", at: new Date().toISOString() });
  const headers = await signRequest(user, "POST", url, body);
  if (!headers) return { valid: false, detail: "Verify with Self first." };
  const res = await fetch(url, { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body, cache: "no-store" });
  const j = (await res.json().catch(() => ({}))) as { valid?: boolean; agentId?: string; error?: string };
  return j.valid ? { valid: true, detail: `Signature valid · Self Agent ID #${j.agentId} · human-backed on Celo` } : { valid: false, detail: j.error ?? `HTTP ${res.status}` };
}
