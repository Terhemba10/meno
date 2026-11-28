"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/server/db";
import { requireUser } from "@/server/auth/current";
import { airportByCode } from "@/server/airports";
import {
  createTrip,
  deleteTrip,
  getTrip,
  logActivity,
  removeSample,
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

  const trip = id ? updateTrip(db(), user.id, id, input) : createTrip(db(), user.id, input);
  if (!trip) return { ok: false, errors: { form: "This trip no longer exists." } };
  logActivity(db(), user.id, {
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
  const t = getTrip(db(), user.id, id);
  if (!t) return;
  setTripPaused(db(), user.id, id, t.status !== "paused");
  revalidatePath("/", "layout");
}

export async function deleteTripAction(id: string) {
  const user = await requireUser();
  const t = getTrip(db(), user.id, id);
  if (t && deleteTrip(db(), user.id, id))
    logActivity(db(), user.id, { kind: "trip_deleted", title: `Trip deleted · ${t.from_code} → ${t.to_code}`, detail: t.name, tone: "idle" });
  revalidatePath("/", "layout");
}

export async function updateSettingsAction(patch: Record<string, unknown>): Promise<{ ok: boolean; rejected: string[] }> {
  const user = await requireUser();
  const rejected = updateSettings(db(), user.id, patch);
  revalidatePath("/", "layout");
  return { ok: rejected.length === 0, rejected };
}

export async function saveThemeAction(theme: string) {
  const user = await requireUser();
  updateSettings(db(), user.id, { theme });
}

export async function setPausedAction(paused: boolean) {
  const user = await requireUser();
  updateSettings(db(), user.id, { paused });
  logActivity(db(), user.id, {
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
  setNotificationPref(db(), user.id, kind, channel, on);
}

export async function sampleDataAction(add: boolean) {
  const user = await requireUser();
  if (add) seedSample(db(), user.id);
  else removeSample(db(), user.id);
  revalidatePath("/", "layout");
}

export async function skipStepAction(step: string, skipped: boolean) {
  const user = await requireUser();
  const list = new Set<string>(JSON.parse(user.onboarding_skipped || "[]"));
  if (skipped) list.add(step);
  else list.delete(step);
  db().prepare("UPDATE users SET onboarding_skipped = ? WHERE id = ?").run(JSON.stringify([...list]), user.id);
  revalidatePath("/", "layout");
}
