// Test case 15: one user can't see or change another user's data.
import { describe, expect, it } from "vitest";
import { openMemory } from "@/server/db";
import { upsertUser } from "@/server/auth/sessions";
import {
  createTrip,
  deleteTrip,
  getTrip,
  listActivity,
  listBookings,
  listTrips,
  logActivity,
  setTripPaused,
  updateSettings,
  updateTrip,
  validateTrip,
  fareHistory,
  type TripInput,
} from "@/server/repo";

const trip: TripInput = {
  name: "Doha to Lagos",
  fromCode: "DOH", fromCity: "Doha", fromTz: "Asia/Qatar", fromAirports: ["DOH"],
  toCode: "LOS", toCity: "Lagos", toAirports: ["LOS"],
  tripType: "one-way", dateFrom: "2026-12-18", dateTo: "2026-12-22",
  adults: 1, cabin: "Economy", maxStops: 1, maxLayoverH: 8, allowOvernightChange: false,
  nightFrom: "20:00", nightTo: "02:00", minPrice: 850, maxPrice: 1200, currency: "USD",
};

function twoUsers() {
  const db = openMemory();
  const [a] = upsertUser(db, "a@example.com");
  const [b] = upsertUser(db, "b@example.com");
  return { db, a, b };
}

describe("user isolation", () => {
  it("B can't list, read, edit, pause or delete A's trip", () => {
    const { db, a, b } = twoUsers();
    const t = createTrip(db, a.id, trip);
    expect(listTrips(db, b.id)).toHaveLength(0);
    expect(getTrip(db, b.id, t.id)).toBeNull();
    expect(updateTrip(db, b.id, t.id, { ...trip, maxPrice: 99999 })).toBeNull();
    expect(setTripPaused(db, b.id, t.id, true)).toBe(false);
    expect(deleteTrip(db, b.id, t.id)).toBe(false);
    const still = getTrip(db, a.id, t.id)!;
    expect(still.max_price).toBe(1200);
    expect(still.status).toBe("watching");
  });

  it("activity, bookings and fare history are per user", () => {
    const { db, a, b } = twoUsers();
    const t = createTrip(db, a.id, trip);
    logActivity(db, a.id, { kind: "trip_created", title: "secret trip" });
    db.prepare("INSERT INTO fare_checks (id, user_id, trip_id, at, status, cheapest_total_usd) VALUES ('fc1', ?, ?, ?, 'ok', 1000)").run(a.id, t.id, new Date().toISOString());
    expect(listActivity(db, b.id)).toHaveLength(0);
    expect(listActivity(db, b.id, { q: "secret" })).toHaveLength(0);
    expect(listBookings(db, b.id)).toHaveLength(0);
    expect(fareHistory(db, b.id, t.id)).toHaveLength(0);
    expect(fareHistory(db, a.id, t.id)).toHaveLength(1);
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
  it("the database refuses min >= max even if validation is bypassed", () => {
    const db = openMemory();
    const [a] = upsertUser(db, "a@example.com");
    expect(() => createTrip(db, a.id, { ...trip, minPrice: 2000 })).toThrow();
  });
});

describe("settings", () => {
  it("only whitelisted, valid fields are saved", () => {
    const db = openMemory();
    const [a] = upsertUser(db, "a@example.com");
    expect(updateSettings(db, a.id, { theme: "dark", x402_daily_cap: 0.25, check_interval_h: 6 })).toEqual([]);
    expect(updateSettings(db, a.id, { theme: "neon", email: "x@y.z", x402_daily_cap: 50, "id = 'x'; --": 1 })).toEqual(["theme", "email", "x402_daily_cap", "id = 'x'; --"]);
    const row = db.prepare("SELECT theme, email, x402_daily_cap, check_interval_h FROM users WHERE id = ?").get(a.id);
    expect(row).toEqual({ theme: "dark", email: "a@example.com", x402_daily_cap: 0.25, check_interval_h: 6 });
  });
  it("refuses anything that looks like a card number in a card label", () => {
    const db = openMemory();
    const [a] = upsertUser(db, "a@example.com");
    expect(updateSettings(db, a.id, { av_card_label: "AV-CARD-2 · Visa ••••" })).toEqual([]);
    expect(updateSettings(db, a.id, { av_card_label: "4111 1111 1111 1111" })).toEqual(["av_card_label"]);
    expect(updateSettings(db, a.id, { av_card_label: "4111111111111111" })).toEqual(["av_card_label"]);
  });
  it("wallet address must be a 0x address", () => {
    const db = openMemory();
    const [a] = upsertUser(db, "a@example.com");
    expect(updateSettings(db, a.id, { wallet_address: "0x74e934471c5f603592baa1283e6a030a978a4f17" })).toEqual([]);
    expect(updateSettings(db, a.id, { wallet_address: "my seed phrase words" })).toEqual(["wallet_address"]);
  });
});

describe("database rows", () => {
  it("are plain objects (React can pass them to Client Components)", () => {
    const db = openMemory();
    const [a] = upsertUser(db, "a@example.com");
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(a.id) as object;
    const rows = db.prepare("SELECT * FROM users").all() as object[];
    expect(Object.getPrototypeOf(row)).toBe(Object.prototype);
    expect(Object.getPrototypeOf(rows[0])).toBe(Object.prototype);
  });
});
