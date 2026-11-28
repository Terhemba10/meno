import { describe, expect, it } from "vitest";
import { clockToLocal, durationToMins, normalizeFares } from "@/server/agent/fares";
import { evaluateFare, pickCheapest, type TripRules } from "@/server/agent/rules";

// trimmed from Buy's real flight-search answer for DOH → LOS on 20 Dec 2026 (paid 28 Nov 2026, tx 0x351e…b226)
const BUY = {
  capability: "flights.search",
  output: {
    fare: { currency: "USD" },
    flights: {
      date: "Sun, Dec 20",
      flights: [
        { airline: "EgyptAir", flight_number: "MS 936", departure_time: "1:20 PM", arrival_time: "1:45 PM+1", duration: "26 hr 25 min", stops: 1, price: "$850", segments: [{ origin: "DOH", destination: "CAI", date: "2026-12-20" }, { origin: "CAI", destination: "LOS", date: "2026-12-21" }] },
        { airline: "Qatar Airways", flight_number: "QR 1407", departure_time: "12:50 AM", arrival_time: "7:15 AM", duration: "8 hr 25 min", stops: 0, price: "$959", segments: [{ origin: "DOH", destination: "LOS", date: "2026-12-20" }], booking_url: "https://www.google.com/travel/flights/booking?x" },
        { airline: "flydubai, Emirates", flight_number: "FZ 20", departure_time: "10:40 PM", arrival_time: "4:20 PM+1", duration: "19 hr 40 min", stops: 1, price: "$1,140", segments: [{ origin: "DOH", destination: "DXB", date: "2026-12-20" }, { origin: "DXB", destination: "LOS", date: "2026-12-21" }] },
      ],
    },
  },
};
const RULES: TripRules = { minPrice: 1000, maxPrice: 1500, currency: "USD", maxStops: 1, maxLayoverH: 8, allowOvernightChange: false, nightFrom: "20:00", nightTo: "02:00", dateFrom: "2026-12-18", dateTo: "2026-12-22" };
const RATES = { USD: 1 };

describe("Buy flight search answers", () => {
  it("reads clock times and durations", () => {
    expect(clockToLocal("2026-12-20", "12:50 AM")).toBe("2026-12-20T00:50");
    expect(clockToLocal("2026-12-20", "1:45 PM+1")).toBe("2026-12-21T13:45");
    expect(clockToLocal("2026-12-31", "11:05 PM+1")).toBe("2027-01-01T23:05");
    expect(durationToMins("26 hr 25 min")).toBe(1585);
    expect(durationToMins("25 hr")).toBe(1500);
  });
  it("normalises the real shape: price is the total, booking link kept", () => {
    const f = normalizeFares(BUY, "Asia/Qatar", "2026-12-20");
    expect(f).toHaveLength(3);
    expect(f[1]).toMatchObject({ airline: "Qatar Airways", flight: "QR 1407", departLocal: "2026-12-20T00:50", arriveLocal: "2026-12-20T07:15", stops: 0, base: 959, bags: 0, fees: 0, currency: "USD", durationMins: 505 });
    expect(f[1].departUtc).toBe("2026-12-19T21:50:00.000Z");
    expect(f[1].bookingUrl).toContain("google.com/travel/flights");
    expect(f[2].base).toBe(1140);
  });
  it("picks the cheapest VALID fare by total; unknown layovers are not assumed fine", () => {
    const f = normalizeFares(BUY, "Asia/Qatar", "2026-12-20");
    expect(evaluateFare(f[0], RULES, RATES).valid).toBe(false); // 1:20 PM, outside the night window
    const fz = evaluateFare(f[2], RULES, RATES);
    expect(fz.valid).toBe(false);
    expect(fz.reasons.join(" ")).toMatch(/Layover time not reported \(journey 19h 40m\)/);
    const pick = pickCheapest(f, RULES, RATES)!;
    expect(pick.fare.flight).toBe("QR 1407");
    expect(pick.total).toBe(959);
    expect(pick.classification).toBe("great-deal");
  });
});
