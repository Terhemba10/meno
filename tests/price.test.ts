import { describe, expect, it } from "vitest";
import { feeNote, fareWarnings, historyNote } from "@/server/agent/price";
import { fareTotal } from "@/server/agent/rules";

describe("true total", () => {
  it("adds bags and seats; says which fees are unknown", () => {
    expect(fareTotal({ base: 100, bags: 30, fees: 5, seats: 12.5 })).toBe(147.5);
    expect(fareTotal({ base: 100, bags: 0, fees: 0 })).toBe(100);
    expect(feeNote({})).toBe("Bag and seat fees unknown");
    expect(feeNote({ bagsKnown: true })).toBe("Seat fees unknown");
    expect(feeNote({ bagsKnown: true, seatsKnown: true })).toBeNull();
  });
});
describe("warnings", () => {
  const f = (o: object) => fareWarnings({ stops: 1, layovers: [], airline: "QR", ...o } as never).join(" | ");
  it("direct flights have none", () => expect(f({ stops: 0 })).toBe(""));
  it("long and overnight layover", () => {
    expect(f({ layovers: [{ mins: 400, overnight: true }] })).toMatch(/Long layover: 6h 40m \| Overnight/);
    expect(f({ layovers: [{ mins: 90 }] })).toBe("");
  });
  it("only hints when the source gives no layover times", () => {
    expect(f({ legDates: ["2026-12-20", "2026-12-21"] })).toMatch(/may be overnight/);
    expect(f({ durationMins: 17 * 60 })).toMatch(/may be long/);
  });
  it("several airlines may be a self-transfer", () => {
    expect(f({ legAirlines: ["Qatar Airways", "Air Peace"] })).toMatch(/self-transfer/);
    expect(f({ legAirlines: ["Qatar Airways", "qatar airways"] })).toBe("");
  });
});
describe("fare history", () => {
  const NOW = Date.parse("2026-12-03T10:00:00Z");
  const c = (day: number, usd: number, travelDate = "2026-12-20") => ({ at: new Date(NOW - day * 86_400_000).toISOString(), usd, travelDate });
  it("lowest in 14 days and the drop", () => expect(historyNote([c(5, 1000), c(0, 959)], NOW)).toEqual({ lowest14: true, drop: 41, rise: null }));
  it("one check proves nothing", () => expect(historyNote([c(0, 959)], NOW)).toEqual({ lowest14: false, drop: null, rise: null }));
  it("an equal price isn't lowest; older than 14 days doesn't count", () => {
    expect(historyNote([c(3, 959), c(0, 959)], NOW).lowest14).toBe(false);
    expect(historyNote([c(20, 500), c(2, 1000), c(0, 959)], NOW).lowest14).toBe(true);
  });
  it("never compares different travel days", () => expect(historyNote([c(1, 1000, "2026-12-21"), c(0, 959)], NOW).drop).toBeNull());
});
