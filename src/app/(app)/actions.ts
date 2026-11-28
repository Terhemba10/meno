"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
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
  await logActivity((await db()), user.id, {
    kind: paused ? "meno_paused" : "meno_resumed",
    title: paused ? "Meno paused" : "Meno resumed",
    detail: paused ? "No fare checks, x402 payments or bookings until you resume." : "Fare checks run on your schedule again.",
    tone: paused ? "idle" : "watch",
  });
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
