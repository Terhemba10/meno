import { describe, expect, it } from "vitest";
import { capAllows, classify, convert, evaluateFare, inNightWindow, localToUtc, namesMatch, pickCheapest, type Fare, type TripRules } from "@/server/agent/rules";

const rules: TripRules = {
  minPrice: 850, maxPrice: 1200, currency: "USD", maxStops: 1, maxLayoverH: 8, allowOvernightChange: false,
  nightFrom: "20:00", nightTo: "02:00", dateFrom: "2026-12-18", dateTo: "2026-12-22",
};
const rates = { USD: 1, QAR: 3.64, NGN: 1540, GBP: 0.79 };
const fare = (o: Partial<Fare>): Fare => ({
  id: "f", airline: "QR", flight: "QR1405", departLocal: "2026-12-20T23:40", departUtc: "2026-12-20T20:40:00.000Z",
  stops: 0, layovers: [], base: 1000, bags: 0, fees: 80, currency: "USD", ...o,
});

describe("budget classification (cases 1, 2, 3)", () => {
  it("inside the range is bookable", () => expect(classify(1080, rules)).toBe("bookable"));
  it("over max is over budget (never booked)", () => expect(classify(1200.01, rules)).toBe("over-budget"));
  it("exactly max is still bookable", () => expect(classify(1200, rules)).toBe("bookable"));
  it("at or under min is a great deal", () => {
    expect(classify(850, rules)).toBe("great-deal");
    expect(classify(700, rules)).toBe("great-deal");
  });
});

describe("cheapest valid fare by total price (case 4)", () => {
  it("a cheaper fare that breaks a rule is not chosen", () => {
    const cheapButDaytime = fare({ id: "day", departLocal: "2026-12-19T09:30", base: 600 });
    const valid = fare({ id: "night", base: 1000 });
    expect(pickCheapest([cheapButDaytime, valid], rules, rates)?.fare.id).toBe("night");
  });
  it("total (with bags and fees) decides, not the base fare", () => {
    const lowBaseHighFees = fare({ id: "a", base: 900, bags: 150, fees: 90 }); // 1140
    const higherBase = fare({ id: "b", base: 1000, bags: 0, fees: 70 }); // 1070
    const p = pickCheapest([lowBaseHighFees, higherBase], rules, rates)!;
    expect(p.fare.id).toBe("b");
    expect(p.total).toBe(1070);
  });
  it("rejects too many stops, long layovers and overnight airport changes", () => {
    expect(evaluateFare(fare({ stops: 2 }), rules, rates).valid).toBe(false);
    expect(evaluateFare(fare({ stops: 1, layovers: [{ mins: 545, airportChange: false, overnight: false }] }), rules, rates).reasons[0]).toMatch(/9h 5m/);
    expect(evaluateFare(fare({ stops: 1, layovers: [{ mins: 300, airportChange: true, overnight: true }] }), rules, rates).valid).toBe(false);
    expect(evaluateFare(fare({ stops: 1, layovers: [{ mins: 300, airportChange: true, overnight: true }] }), { ...rules, allowOvernightChange: true }, rates).valid).toBe(true);
  });
  it("rejects fares outside the date range", () => expect(evaluateFare(fare({ departLocal: "2026-12-24T22:00" }), rules, rates).valid).toBe(false));
  it("returns null when no fare is valid (case 8: Meno reports it, never raises the budget)", () => {
    expect(pickCheapest([fare({ departLocal: "2026-12-19T09:00" })], rules, rates)).toBeNull();
    const overOnly = pickCheapest([fare({ base: 2000 })], rules, rates)!;
    expect(overOnly.classification).toBe("over-budget");
  });
});

describe("currency conversion (case 9)", () => {
  it("QAR → USD and NGN → USD before comparing", () => {
    expect(convert(3931.2, "QAR", "USD", rates)).toBe(1080);
    expect(convert(1_663_200, "NGN", "USD", rates)).toBe(1080);
    expect(convert(1080, "USD", "GBP", rates)).toBe(853.2);
  });
  it("a QAR fare is compared against a USD budget correctly", () => {
    const qar = fare({ currency: "QAR", base: 3640, fees: 291.2 }); // 3931.20 QAR = 1080 USD
    const p = pickCheapest([qar], rules, rates)!;
    expect(p.total).toBe(1080);
    expect(p.classification).toBe("bookable");
  });
  it("never guesses a missing rate", () => {
    expect(() => convert(10, "XYZ", "USD", rates)).toThrow(/No exchange rate/);
    expect(evaluateFare(fare({ currency: "XYZ" }), rules, rates).valid).toBe(false);
  });
});

describe("night window uses the departure airport's local time (case 10)", () => {
  it("windows that cross midnight", () => {
    expect(inNightWindow("2026-12-20T23:40", "20:00", "02:00")).toBe(true);
    expect(inNightWindow("2026-12-20T01:30", "20:00", "02:00")).toBe(true);
    expect(inNightWindow("2026-12-20T06:30", "20:00", "02:00")).toBe(false);
    expect(inNightWindow("2026-12-20T12:00", null, null)).toBe(true);
  });
  it("23:40 in Doha is 20:40 UTC: the local time decides, not UTC or the user's zone", () => {
    expect(localToUtc("2026-12-20T23:40", "Asia/Qatar")).toBe("2026-12-20T20:40:00.000Z");
    expect(localToUtc("2026-07-01T20:00", "Europe/London")).toBe("2026-07-01T19:00:00.000Z"); // BST
    // the same UTC instant would be 20:40 (outside a 21:00 window) if UTC were used by mistake
    expect(inNightWindow("2026-12-20T23:40", "21:00", "02:00")).toBe(true);
  });
});

describe("identity and cap helpers (cases 12, 13)", () => {
  it("passenger name must match the Self-verified name", () => {
    expect(namesMatch("Ada Obi", "OBI ADA")).toBe(true);
    expect(namesMatch("Adá  Obi", "ada obi")).toBe(true);
    expect(namesMatch("Ada Obi", "Ada Okafor")).toBe(false);
    expect(namesMatch("", "Ada Obi")).toBe(false);
  });
  it("the daily cap allows checks only while they fit", () => {
    expect(capAllows(0.207, 0.023, 0.25)).toBe(true); // 0.230
    expect(capAllows(0.23, 0.023, 0.25)).toBe(false); // 0.253
    expect(capAllows(0, 0.023, 0)).toBe(false);
  });
});
