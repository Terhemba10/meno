import { describe, expect, it } from "vitest";
import { buyFlightsOn, kiwiLink, kiwiSearch, kiwiSearches, readKiwi, type KiwiQuery } from "@/server/agent/kiwi";
import { fareWarnings, feeNote } from "@/server/agent/price";
import { pickCheapest } from "@/server/agent/rules";
import { all, one, openMemory, run } from "@/server/db";
import { upsertUser, type UserRow } from "@/server/auth/sessions";
import { createTrip } from "@/server/repo";
import { startRun } from "@/server/agent/runner";
import { recordedAgentVault } from "@/server/agent/agentvault";
import { alertEmail } from "@/server/email";

const Q: KiwiQuery = { from: "DOH", to: "LOS", dateFrom: "2027-12-18", dateTo: "2027-12-22", adults: 1, cabin: "Economy", maxStops: 1, maxLayoverH: 8, nightFrom: "20:00", nightTo: "02:00", originTz: "Asia/Qatar" };
const seg = (from: string, to: string, d: string, a: string, carrierName = "Egyptair", flightNumber = "MS936") => ({ from, to, departureTime: d, arrivalTime: a, carrierName, carrier: "MS", flightNumber });
// the real shape seen on 3 December 2026
const trip = (o: Record<string, unknown> = {}, segs = [seg("DOH", "CAI", "2027-12-20T23:30:00", "2027-12-21T02:00:00"), seg("CAI", "LOS", "2027-12-21T04:00:00", "2027-12-21T08:40:00", "Egyptair", "MS875")]) => ({ id: "a1", tripType: "oneway", price: 768, bookingUrl: "https://kiwi.com/u/abc", baggage: { personalItem: 1, cabinBag: 1, checkedBag: 0 }, outbound: { from: "DOH", to: "LOS", departureTime: segs[0].departureTime, arrivalTime: segs.at(-1)!.arrivalTime, durationSeconds: 40_200, stops: 1, segments: segs }, inbound: null, ...o });
const sse = (list: unknown[]) => new Response("event: message\ndata: " + JSON.stringify({ result: { structuredContent: { itineraries: list } } }) + "\n\n");

describe("reading Kiwi", () => {
  it("price, airline, flights, times, stops, layover, bags and link", () => {
    const f = readKiwi([trip()], "Asia/Qatar")[0];
    expect(f).toMatchObject({ airline: "Egyptair", flight: "MS 936 + MS 875", departLocal: "2027-12-20T23:30", arriveLocal: "2027-12-21T08:40", stops: 1, base: 768, currency: "USD", durationMins: 670, bookingUrl: "https://kiwi.com/u/abc", source: "kiwi", departUtc: "2027-12-20T20:30:00.000Z" });
    expect(f.layovers).toEqual([{ mins: 120, airportChange: false, overnight: false }]);
    expect(feeNote(f)).toBe("Bag and seat fees unknown");
    expect(fareWarnings(f)).toEqual(["No checked bag included"]);
  });
  it("warns about overnight, long, airport change and several airlines", () => {
    const f = readKiwi([trip({}, [seg("DOH", "IST", "2027-12-20T20:00:00", "2027-12-20T23:00:00"), seg("SAW", "LOS", "2027-12-21T08:00:00", "2027-12-21T14:00:00", "Turkish")])], "Asia/Qatar")[0];
    const w = fareWarnings(f).join(" | ");
    for (const x of ["Long layover: 9h", "Overnight layover", "change airports", "self-transfer"]) expect(w).toContain(x);
  });
  it("broken rows, other links and doubles are dropped", () => {
    expect(readKiwi([trip({ price: 0 }), trip({ price: "768" }), trip({ outbound: null }), trip({ outbound: { departureTime: "soon", segments: [1] } }), {}], "Asia/Qatar")).toEqual([]);
    expect(readKiwi([trip(), trip()], "Asia/Qatar")).toHaveLength(1);
    expect(readKiwi([trip({ bookingUrl: "https://evil.io/kiwi.com" })], "Asia/Qatar")[0].bookingUrl).toBeNull();
    for (const u of ["http://kiwi.com/x", "https://kiwi.com.evil.io/", "javascript:1", "https://a@kiwi.com/", "https://kiwi.com:8443/", null]) expect(kiwiLink(u)).toBeNull();
    expect(kiwiLink("https://www.kiwi.com/deep?x=1")).toBeTruthy();
  });
});
describe("searching", () => {
  it("looks at the night hours on both sides of midnight, then any time", () => {
    const s = kiwiSearches(Q);
    expect(s.map((x) => [x.dtime_from, x.dtime_to])).toEqual([[20, 23], [0, 2], [undefined, undefined]]);
    expect(s[0]).toMatchObject({ departureDate: "18/12/2027", departureDateTo: "22/12/2027", currency: "USD", max_sector_stopovers: 1, stopover_to: 8 });
    expect(kiwiSearches({ ...Q, nightFrom: null, dateTo: Q.dateFrom })[0].departureDateTo).toBeUndefined();
  });
  it("one search that works is enough; all failing is an error, not 'no flights'", async () => {
    let n = 0;
    expect(await kiwiSearch(Q, (async () => (n++ ? new Response("", { status: 500 }) : sse([trip()]))) as never)).toHaveLength(1);
    await expect(kiwiSearch(Q, (async () => new Response("", { status: 429 })) as never)).rejects.toThrow(/busy/);
    await expect(kiwiSearch(Q, (async () => new Response('data: {"result":{"isError":true}}')) as never)).rejects.toThrow(/couldn't search/);
  });
  it("picks the cheapest VALID total, in your night window", () => {
    const day = trip({ id: "b", price: 500 }, [seg("DOH", "LOS", "2027-12-20T10:00:00", "2027-12-20T16:00:00")]);
    const p = pickCheapest(readKiwi([day, trip(), trip({ id: "c", price: 900 })], "Asia/Qatar"), { minPrice: 600, maxPrice: 1500, currency: "USD", maxStops: 1, maxLayoverH: 8, allowOvernightChange: false, nightFrom: "20:00", nightTo: "02:00", dateFrom: Q.dateFrom, dateTo: Q.dateTo }, { USD: 1 });
    expect(p!.total).toBe(768);
  });
});
describe("an empty answer", () => {
  it("is asked once more, then reported as a fault", async () => {
    let n = 0;
    await expect(kiwiSearch(Q, (async () => (n++, sse([]))) as never, undefined, 0)).rejects.toMatchObject({ quiet: true });
    expect(n).toBe(kiwiSearches(Q).length * 2);
  });
  it("works when the second try answers", async () => {
    let n = 0;
    expect(await kiwiSearch(Q, (async () => sse(n++ < kiwiSearches(Q).length ? [] : [trip()])) as never, undefined, 0)).toHaveLength(1);
  });
  it("with an error text is a fault too", async () => {
    await expect(kiwiSearch(Q, (async () => new Response('data: {"result":{"structuredContent":{"itineraries":[],"error":"boom"}}}')) as never, undefined, 0)).rejects.toThrow(/couldn't search/);
  });
});
describe("Buy on or off", () => {
  const f = (off: string[], available: unknown, fail = false) => (async (u: string) => { if (fail) throw new Error("down"); return new Response(JSON.stringify(u.endsWith("/health") ? { capabilities: { disabledForReview: off, disabledTransient: [] } } : { groups: [{ items: [{ id: "flights.search", available }] }] })); }) as never;
  it("off, on, unclear, unreachable", async () => {
    expect(await buyFlightsOn(f(["flights.search"], false), 1e15)).toBe(false);
    expect(await buyFlightsOn(f([], true), 2e15)).toBe(true);
    expect(await buyFlightsOn(f([], undefined), 3e15)).toBe(false);
    expect(await buyFlightsOn(f([], true, true), 4e15)).toBe(false);
  });
});
describe("Check fares now", () => {
  async function setup(free: () => Promise<unknown>) {
    const db = await openMemory();
    const [u] = await upsertUser(db, "owner@example.com");
    const t = await createTrip(db, u.id, { name: "Home", fromCode: "DOH", fromCity: "Doha", fromTz: "Asia/Qatar", fromAirports: [], toCode: "LOS", toCity: "Lagos", toTz: "Africa/Lagos", toAirports: [], tripType: "one-way", dateFrom: "2027-12-18", dateTo: "2027-12-22", adults: 1, cabin: "Economy", maxStops: 1, maxLayoverH: 8, allowOvernightChange: false, nightFrom: "20:00", nightTo: "02:00", minPrice: 600, maxPrice: 1500, currency: "USD" } as never);
    let paid = 0;
    const av = { ...recordedAgentVault({ limits: { perTransaction: null, confirmAbove: null } }), mode: "live" as const, payRequest: async () => { paid++; throw new Error("paid"); } };
    const user = async () => (await one<UserRow>(db, "SELECT * FROM users WHERE id = ?", [u.id]))!;
    const go = async () => startRun(db, await user(), { trigger: "test", mode: "live", llm: null, rates: { USD: 1 }, av: av as never, free: free as never });
    return { db, u, t, go, paid: () => paid };
  }
  it("Buy off: real Kiwi fares, nothing paid, alert with the booking link", async () => {
    process.env.OWNER_EMAIL = "owner@example.com";
    const { db, go, paid } = await setup(async () => readKiwi([trip()], "Asia/Qatar"));
    await go();
    expect(paid()).toBe(0);
    expect(await one(db, "SELECT source, x402_amount, tx_hash, mock, cheapest_total_usd FROM fare_checks")).toEqual({ source: "kiwi", x402_amount: 0, tx_hash: null, mock: 0, cheapest_total_usd: 768 });
    const n = (await all<{ channel: string; priority: string; payload: string }>(db, "SELECT channel, priority, payload FROM notifications WHERE title LIKE 'Cheapest fare%'"));
    expect(n.map((x) => [x.channel, x.priority])).toEqual([["telegram", "important"], ["email", "important"]]);
    expect(JSON.parse(n[0].payload)).toMatchObject({ link: "https://kiwi.com/u/abc", linkLabel: "Open booking link" });
    expect(n[0].payload).toContain("Source: Kiwi.com");
    expect(await all(db, "SELECT id FROM action_approvals")).toHaveLength(0);
    delete process.env.OWNER_EMAIL;
  });
  it("Buy on again: asks for the paid check, as before", async () => {
    const { db, go, paid } = await setup(async () => null);
    await run(db, "UPDATE users SET av_wallet_handle = 'w'");
    await go();
    expect(paid()).toBe(0);
    expect(await all(db, "SELECT id FROM action_approvals WHERE kind = 'fare_check' AND status = 'pending'")).toHaveLength(1);
    expect(await all(db, "SELECT id FROM fare_checks")).toHaveLength(0);
  });
  it("works at the daily x402 cap, but not twice in a minute", async () => {
    const { db, go } = await setup(async () => readKiwi([trip()], "Asia/Qatar"));
    await run(db, "UPDATE users SET x402_daily_cap = 0");
    await go();
    await go();
    expect(await all(db, "SELECT id FROM fare_checks")).toHaveLength(1);
  });
  it("Kiwi fails: says so, pays nothing", async () => {
    const { db, go, paid } = await setup(async () => { throw new Error("Kiwi.com answered 500."); });
    await go();
    expect(paid()).toBe(0);
    expect(await one(db, "SELECT id FROM activity WHERE title LIKE 'Fare check failed%' AND detail LIKE '%Nothing was paid%'")).toBeTruthy();
  });
  it("a payment still open in Agent Vault is handled first", async () => {
    let asked = 0;
    const { db, u, t, go } = await setup(async () => (asked++, readKiwi([trip()], "Asia/Qatar")));
    await run(db, "INSERT INTO app_kv (key, value, updated_at) VALUES (?, ?, '')", [`x402:pending:${u.id}`, JSON.stringify({ tripId: t.id, date: "2027-12-18", key: "k", wait: "w", idempotencyKey: null, at: "" })]);
    await go();
    expect(asked).toBe(0);
  });
  it("the email has the same button", () => expect(alertEmail({ title: "T", body: "B", link: "https://kiwi.com/u/abc", linkLabel: "Open booking link", at: "2026-12-03T00:00:00Z", timeZone: "UTC", important: true }).html).toContain("Open booking link"));
});
// a real, free search. Only runs when asked: KIWI_LIVE=1
describe.runIf(process.env.KIWI_LIVE === "1")("REAL Kiwi search", () => {
  const show = async (q: KiwiQuery, r: { min: number; max: number }) => {
    const fares = await kiwiSearch(q);
    const p = pickCheapest(fares, { minPrice: r.min, maxPrice: r.max, currency: "USD", maxStops: q.maxStops, maxLayoverH: q.maxLayoverH, allowOvernightChange: false, nightFrom: q.nightFrom, nightTo: q.nightTo, dateFrom: q.dateFrom, dateTo: q.dateTo }, { USD: 1 });
    const line = (f: (typeof fares)[number]) => [f.base, f.airline, f.flight, f.departLocal, f.arriveLocal, f.stops, fareWarnings(f).join("; "), f.bookingUrl].join(" | ");
    console.log(q.from + "-" + q.to, fares.length, "fares; PICK", p ? p.classification + " " + line(p.fare) : "none");
    for (const f of [...fares].sort((a, b) => a.base - b.base).slice(0, 6)) console.log("  ", line(f));
    for (const v of (p?.verdicts ?? []).filter((v) => v.verdict.valid).slice(0, 4)) console.log("  valid", line(v.fare));
    expect(fares.length).toBeGreaterThan(0);
  };
  it("DOH → LOS", () => show({ ...Q, dateFrom: "2026-12-18", dateTo: "2026-12-22" }, { min: 1000, max: 1500 }), 60_000);
  it("DOH → ABV", () => show({ ...Q, to: "ABV", dateFrom: "2026-12-17", dateTo: "2026-12-17", nightFrom: null, nightTo: null }, { min: 0, max: 100_000 }), 60_000);
});
