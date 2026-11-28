// Test case 15: one user can't see or change another user's data.
import { describe, expect, it } from "vitest";
import { all, one, openMemory, run } from "@/server/db";
import { upsertUser } from "@/server/auth/sessions";
import {
  createTrip,
  deleteTrip,
  fareHistory,
  getTrip,
  hasSample,
  listActivity,
  listBookings,
  listTrips,
  logActivity,
  removeSample,
  setTripPaused,
  updateSettings,
  updateTrip,
  validateTrip,
  type TripInput,
} from "@/server/repo";
import { seedSample } from "@/server/sample";

const trip: TripInput = {
  name: "Doha to Lagos",
  fromCode: "DOH", fromCity: "Doha", fromTz: "Asia/Qatar", fromAirports: ["DOH"],
  toCode: "LOS", toCity: "Lagos", toAirports: ["LOS"],
  tripType: "one-way", dateFrom: "2026-12-18", dateTo: "2026-12-22",
  adults: 1, cabin: "Economy", maxStops: 1, maxLayoverH: 8, allowOvernightChange: false,
  nightFrom: "20:00", nightTo: "02:00", minPrice: 850, maxPrice: 1200, currency: "USD",
};

async function twoUsers() {
  const db = await openMemory();
  const [a] = await upsertUser(db, "a@example.com");
  const [b] = await upsertUser(db, "b@example.com");
  return { db, a, b };
}

describe("user isolation", () => {
  it("B can't list, read, edit, pause or delete A's trip", async () => {
    const { db, a, b } = await twoUsers();
    const t = await createTrip(db, a.id, trip);
    expect(await listTrips(db, b.id)).toHaveLength(0);
    expect(await getTrip(db, b.id, t.id)).toBeNull();
    expect(await updateTrip(db, b.id, t.id, { ...trip, maxPrice: 99999 })).toBeNull();
    expect(await setTripPaused(db, b.id, t.id, true)).toBe(false);
    expect(await deleteTrip(db, b.id, t.id)).toBe(false);
    const still = (await getTrip(db, a.id, t.id))!;
    expect(still.max_price).toBe(1200);
    expect(still.status).toBe("watching");
  });

  it("activity, bookings and fare history are per user", async () => {
    const { db, a, b } = await twoUsers();
    const t = await createTrip(db, a.id, trip);
    await logActivity(db, a.id, { kind: "trip_created", title: "secret trip" });
    await run(db, "INSERT INTO fare_checks (id, user_id, trip_id, at, status, cheapest_total_usd) VALUES ('fc1', ?, ?, ?, 'ok', 1000)", [a.id, t.id, new Date().toISOString()]);
    expect(await listActivity(db, b.id)).toHaveLength(0);
    expect(await listActivity(db, b.id, { q: "secret" })).toHaveLength(0);
    expect(await listBookings(db, b.id)).toHaveLength(0);
    expect(await fareHistory(db, b.id, t.id)).toHaveLength(0);
    expect(await fareHistory(db, a.id, t.id)).toHaveLength(1);
  });

  it("sample data belongs to one user; removing it leaves the other user's data alone", async () => {
    const { db, a, b } = await twoUsers();
    await createTrip(db, b.id, trip);
    await seedSample(db, a.id);
    expect(await hasSample(db, a.id)).toBe(true);
    expect(await hasSample(db, b.id)).toBe(false);
    expect((await listTrips(db, a.id)).length).toBe(3);
    await removeSample(db, a.id);
    expect(await listTrips(db, a.id)).toHaveLength(0);
    expect(await listTrips(db, b.id)).toHaveLength(1);
    expect(await all(db, "SELECT id FROM fares")).toHaveLength(0);
  });

  it("deleting a trip removes its history too", async () => {
    const { db, a } = await twoUsers();
    const t = await createTrip(db, a.id, trip);
    await run(db, "INSERT INTO fare_checks (id, user_id, trip_id, at, status) VALUES ('fc2', ?, ?, ?, 'ok')", [a.id, t.id, new Date().toISOString()]);
    expect(await deleteTrip(db, a.id, t.id)).toBe(true);
    expect(await one(db, "SELECT id FROM fare_checks WHERE id = 'fc2'")).toBeNull();
  });
});

describe("trip validation", () => {
  it("accepts a good trip", () => expect(validateTrip(trip)).toEqual({}));
  it("min must be below max", () => expect(validateTrip({ ...trip, minPrice: 1300 })).toHaveProperty("price"));
  it("from and to must differ", () => expect(validateTrip({ ...trip, toCode: "DOH" })).toHaveProperty("to"));
  it("round trips need return dates after departure", () => {
    expect(validateTrip({ ...trip, tripType: "round" })).toHaveProperty("returnDates");
    expect(validateTrip({ ...trip, tripType: "round", returnFrom: "2026-12-01", returnTo: "2026-12-05" })).toHaveProperty("returnDates");
    expect(validateTrip({ ...trip, tripType: "round", returnFrom: "2027-01-05", returnTo: "2027-01-09" })).toEqual({});
  });
  it("night window needs both times", () => expect(validateTrip({ ...trip, nightTo: null })).toHaveProperty("night"));
  it("min >= max is refused even if validation is bypassed", async () => {
    const db = await openMemory();
    const [a] = await upsertUser(db, "a@example.com");
    await expect(createTrip(db, a.id, { ...trip, minPrice: 2000 })).rejects.toThrow();
  });
});

describe("settings", () => {
  it("only whitelisted, valid fields are saved", async () => {
    const db = await openMemory();
    const [a] = await upsertUser(db, "a@example.com");
    expect(await updateSettings(db, a.id, { theme: "dark", x402_daily_cap: 0.25, check_interval_h: 6 })).toEqual([]);
    expect(await updateSettings(db, a.id, { theme: "neon", email: "x@y.z", x402_daily_cap: 50, "id = 'x'; --": 1 })).toEqual(["theme", "email", "x402_daily_cap", "id = 'x'; --"]);
    expect(await one(db, "SELECT theme, email, x402_daily_cap, check_interval_h FROM users WHERE id = ?", [a.id])).toEqual({
      theme: "dark",
      email: "a@example.com",
      x402_daily_cap: 0.25,
      check_interval_h: 6,
    });
  });
  it("refuses anything that looks like a card number in a card label", async () => {
    const db = await openMemory();
    const [a] = await upsertUser(db, "a@example.com");
    expect(await updateSettings(db, a.id, { av_card_label: "AV-CARD-2 · Visa ••••" })).toEqual([]);
    expect(await updateSettings(db, a.id, { av_card_label: "4111 1111 1111 1111" })).toEqual(["av_card_label"]);
    expect(await updateSettings(db, a.id, { av_card_label: "4111111111111111" })).toEqual(["av_card_label"]);
  });
  it("wallet address must be a 0x address", async () => {
    const db = await openMemory();
    const [a] = await upsertUser(db, "a@example.com");
    expect(await updateSettings(db, a.id, { wallet_address: "0x74e934471c5f603592baa1283e6a030a978a4f17" })).toEqual([]);
    expect(await updateSettings(db, a.id, { wallet_address: "my seed phrase words" })).toEqual(["wallet_address"]);
  });
});

describe("database rows", () => {
  it("are plain objects (React can pass them to Client Components)", async () => {
    const db = await openMemory();
    const [a] = await upsertUser(db, "a@example.com");
    const row = (await one(db, "SELECT * FROM users WHERE id = ?", [a.id])) as object;
    expect(Object.getPrototypeOf(row)).toBe(Object.prototype);
  });
});

describe("account deletion", () => {
  it("removes the user and everything they own, and nothing of anyone else", async () => {
    const { deleteAccount } = await import("@/server/repo");
    const { db, a, b } = await twoUsers();
    await createTrip(db, a.id, trip);
    await seedSample(db, a.id);
    await createTrip(db, b.id, trip);
    await deleteAccount(db, a.id);
    expect(await one(db, "SELECT id FROM users WHERE id = ?", [a.id])).toBeNull();
    for (const t of ["trips", "fare_checks", "fares", "bookings", "activity", "notifications", "sessions"])
      expect(await all(db, `SELECT id FROM ${t === "sessions" ? "sessions" : t} WHERE user_id = ?`.replace("SELECT id FROM sessions", "SELECT token_hash FROM sessions"), [a.id])).toHaveLength(0);
    expect(await listTrips(db, b.id)).toHaveLength(1);
  });
});
