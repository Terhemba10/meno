import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { all, one, openMemory, run } from "@/server/db";
import { upsertUser, type UserRow } from "@/server/auth/sessions";
import { createTrip, updateSettings } from "@/server/repo";
import { KIWI_PER_DAY, kiwiFine, kiwiLimited, kiwiPausedUntil, news, nextCheck, takeDue, takeKiwi } from "@/server/agent/auto";
import { kiwiSearch, type KiwiQuery } from "@/server/agent/kiwi";
import { startRun } from "@/server/agent/runner";
import { recordedAgentVault } from "@/server/agent/agentvault";
import type { Fare } from "@/server/agent/rules";

const H = 3_600_000;
async function setup() {
  const db = await openMemory();
  const [u] = await upsertUser(db, "a@example.com");
  const mk = (over = {}) => createTrip(db, u.id, { name: "Home", fromCode: "DOH", fromCity: "Doha", fromTz: "Asia/Qatar", fromAirports: [], toCode: "LOS", toCity: "Lagos", toTz: "Africa/Lagos", toAirports: [], tripType: "one-way", dateFrom: "2027-12-18", dateTo: "2027-12-22", adults: 1, cabin: "Economy", maxStops: 1, maxLayoverH: 8, allowOvernightChange: false, nightFrom: null, nightTo: null, minPrice: 600, maxPrice: 1500, currency: "USD", ...over } as never);
  const t = await mk();
  const user = async () => (await one<UserRow>(db, "SELECT * FROM users WHERE id = ?", [u.id]))!;
  return { db, u, t, mk, user };
}
const fare = (base: number, flight = "QR 1407", day = "2027-12-20"): Fare => ({ id: "kiwi_" + flight + base + day, airline: "Qatar Airways", flight, departLocal: day + "T00:50", departUtc: day + "T00:00:00Z", stops: 0, layovers: [], base, bags: 0, fees: 0, currency: "USD", bookingUrl: "https://kiwi.com/u/x", source: "kiwi" }) as Fare;

describe("which trips are due", () => {
  it("new users: every hour; every choice works; anything else is refused", async () => {
    const { db, u, user } = await setup();
    expect((await user()).check_every_min).toBe(60);
    for (const v of [30, 40, 60, 180, 360, 720, 0]) expect(await updateSettings(db, u.id, { check_every_min: v }), String(v)).toEqual([]);
    for (const v of [1, 29, 45, -60, "x", "", null]) expect(await updateSettings(db, u.id, { check_every_min: v }), String(v)).toEqual(["check_every_min"]);
  });
  it("once per interval, also when ten schedulers call at once or a check fails", async () => {
    const { db } = await setup();
    const now = Date.now();
    const r = await Promise.all(Array.from({ length: 10 }, () => takeDue(db, 5, now)));
    expect(r.flat()).toHaveLength(1);
    expect(await takeDue(db, 5, now + 30 * 60_000)).toHaveLength(0);
    expect(await takeDue(db, 5, now + H)).toHaveLength(1);
  });
  it("a check you just pressed counts too", async () => {
    const { db, t } = await setup();
    const now = Date.now();
    await run(db, "UPDATE trips SET last_checked_at = ? WHERE id = ?", [new Date(now - 10 * 60_000).toISOString(), t.id]);
    expect(await takeDue(db, 5, now)).toHaveLength(0);
    expect(await takeDue(db, 5, now + 50 * 60_000)).toHaveLength(1);
  });
  it("Off, paused, a paused trip and past dates are never checked", async () => {
    for (const sql of ["UPDATE users SET check_every_min = 0", "UPDATE users SET paused = 1", "UPDATE trips SET status = 'paused'", "UPDATE trips SET date_to = '2020-01-01'", "UPDATE trips SET sample = 1"]) {
      const { db } = await setup();
      await run(db, sql);
      expect(await takeDue(db, 5), sql).toHaveLength(0);
    }
  });
  it("each user has their own interval", async () => {
    const { db, u } = await setup();
    const [b] = await upsertUser(db, "b@example.com");
    await run(db, "INSERT INTO trips SELECT 't_b', ?, name, from_code, from_city, from_tz, from_airports, to_code, to_city, to_airports, trip_type, date_from, date_to, return_from, return_to, adults, cabin, max_stops, max_layover_h, allow_overnight_change, night_from, night_to, min_price, max_price, currency, passenger_name, status, sample, created_at, updated_at, last_checked_at, auto_claimed_at FROM trips LIMIT 1", [b.id]).catch(async () => { const cols = (await all<{ name: string }>(db, "PRAGMA table_info(trips)")).map((c) => c.name); await run(db, `INSERT INTO trips (${cols}) SELECT ${cols.map((c) => (c === "id" ? "'t_b'" : c === "user_id" ? "'" + b.id + "'" : c))} FROM trips LIMIT 1`); });
    await run(db, "UPDATE users SET check_every_min = 720 WHERE id = ?", [b.id]);
    const now = Date.now();
    expect(await takeDue(db, 5, now)).toHaveLength(2);
    expect((await takeDue(db, 5, now + H)).map((d) => d.user.id)).toEqual([u.id]);
  });
  it("shows the next check", () => {
    const now = Date.now(), last = new Date(now - 20 * 60_000).toISOString();
    expect(nextCheck(60, { last_checked_at: last }, now)).toBeCloseTo(now + 40 * 60_000, -3);
    expect(nextCheck(0, { last_checked_at: last }, now)).toBeNull();
    expect(nextCheck(60, {}, now)).toBe(now);
  });
});

describe("fair to Kiwi", () => {
  it("60 a day for each user, also at the same moment; a new day starts again", async () => {
    const { db, u } = await setup();
    const now = Date.parse("2026-12-03T10:00:00Z");
    const r = await Promise.all(Array.from({ length: 80 }, () => takeKiwi(db, u.id, now)));
    expect(r.filter(Boolean)).toHaveLength(KIWI_PER_DAY);
    expect(await takeKiwi(db, "someone-else", now)).toBe(true);
    expect(await takeKiwi(db, u.id, now + 24 * H)).toBe(true);
  });
  it("waits 30 minutes, then longer, at most 6 hours; a good answer resets it", async () => {
    const { db } = await setup();
    let now = 1e12;
    for (const m of [30, 60, 120, 240, 360, 360]) {
      await kiwiLimited(db, now);
      await kiwiLimited(db, now + 1000); // a second signal while waiting changes nothing
      expect((await kiwiPausedUntil(db, now)) - now).toBe(m * 60_000);
      now += m * 60_000 + 1;
      expect(await kiwiPausedUntil(db, now)).toBe(0);
    }
    await kiwiFine(db);
    await kiwiLimited(db, now);
    expect((await kiwiPausedUntil(db, now)) - now).toBe(30 * 60_000);
  });
  it("notices a 429 even when another search worked", async () => {
    let n = 0, told = 0;
    const q = { from: "DOH", to: "LOS", dateFrom: "2027-12-18", dateTo: "2027-12-18", adults: 1, cabin: "Economy", maxStops: 1, maxLayoverH: 8, nightFrom: null, nightTo: null, originTz: "Asia/Qatar" } as KiwiQuery;
    await expect(kiwiSearch(q, (async () => (n++ ? new Response("", { status: 429 }) : new Response('data: {"result":{"structuredContent":{"itineraries":[]}}}'))) as never, async () => void told++, 0)).rejects.toThrow(/no flights just now/);
    expect(told).toBe(1);
  });
});

describe("news", () => {
  const s = (usd: number, flight = "A", inBudget = true) => ({ usd, flight, inBudget });
  it("only for a first fare, a drop, a new cheapest fare, or entering the budget", () => {
    expect(news(null, s(900))).toBe("First fare found");
    expect(news(s(900), s(860))).toBe("Price dropped $40.00");
    expect(news(s(1600, "A", false), s(1400))).toBe("Now inside your budget");
    expect(news(s(900), s(950, "B"))).toBe("New cheapest fare");
  });
  it("silent when nothing changed, the same flight got dearer, or it left the budget", () => {
    expect(news(s(900), s(900))).toBeNull();
    expect(news(s(900), s(900.5, "B"))).toBeNull();
    expect(news(s(900), s(950))).toBeNull();
    expect(news(s(900), s(1600, "B", false))).toBeNull();
    expect(news(null, s(1600, "A", false))).toBeNull();
  });
});

describe("a scheduled check", () => {
  let fares: Fare[] | null = [];
  const alerts = (db: never) => all<{ title: string }>(db, "SELECT title FROM notifications WHERE channel = 'telegram' ORDER BY created_at");
  async function live() {
    const x = await setup();
    let paid = 0;
    const av = { ...recordedAgentVault({ limits: { perTransaction: null, confirmAbove: null } }), mode: "live" as const, payRequest: async () => { paid++; throw new Error("paid"); } };
    const go = async (trigger = "cron") => { await run(x.db, "UPDATE trips SET last_checked_at = NULL"); return startRun(x.db, await x.user(), { trigger: trigger as never, mode: "live", llm: null, rates: { USD: 1 }, av: av as never, free: (async () => fares) as never }); };
    return { ...x, go, paid: () => paid };
  }
  it("alerts first, then stays silent, then speaks on a drop; the chart grows every time", async () => {
    const { db, go } = await live();
    await run(db, "UPDATE users SET max_booking_usd = 40"); // a low max must not add a second message
    fares = [fare(1064)];
    await go();
    expect((await alerts(db as never)).map((a) => a.title)).toEqual(["First fare found · DOH → LOS $1,064"]);
    await go();
    await go();
    expect(await alerts(db as never)).toHaveLength(1);
    fares = [fare(1000)];
    await go();
    expect((await alerts(db as never))[1].title).toContain("Price dropped $64.00");
    expect(await all(db, "SELECT id FROM fare_checks WHERE cheapest_total_usd IS NOT NULL")).toHaveLength(4);
  });
  it("over budget or nothing that fits: silent", async () => {
    const { db, go } = await live();
    fares = [fare(1900)];
    await go();
    fares = [];
    await go();
    expect(await alerts(db as never)).toHaveLength(0);
    fares = [fare(1400)];
    await go();
    expect((await alerts(db as never))[0].title).toContain("Now inside your budget");
  });
  it("when you press the button, you always get the answer", async () => {
    const { db, go } = await live();
    fares = [fare(1064)];
    await go("manual");
    await go("manual");
    expect(await alerts(db as never)).toHaveLength(2);
  });
  it("Buy is on and automatic paid checks are 0: no payment, no question, no alert", async () => {
    const { db, go, paid } = await live();
    fares = null;
    await run(db, "UPDATE users SET av_wallet_handle = 'w'");
    await go();
    expect(paid()).toBe(0);
    expect(await all(db, "SELECT id FROM action_approvals")).toHaveLength(0);
    expect(await alerts(db as never)).toHaveLength(0);
  });
  it("Buy is on and automatic paid checks are above 0: it may pay, inside that number", async () => {
    const { db, go, paid } = await live();
    fares = null;
    await run(db, "UPDATE users SET av_wallet_handle = 'w', auto_checks_per_day = 1");
    await go();
    expect(paid()).toBe(1);
  });
});

describe("the scheduler's door", () => {
  beforeEach(() => { vi.resetModules(); process.env.CRON_SECRET = "c".repeat(40); });
  afterEach(() => { delete process.env.CRON_SECRET; delete process.env.SCHEDULER_ENABLED; vi.doUnmock("next/server"); });
  const load = async () => {
    const jobs: (() => Promise<void>)[] = [];
    vi.doMock("next/server", async () => ({ ...(await vi.importActual<object>("next/server")), after: (f: () => Promise<void>) => jobs.push(f) }));
    return { ...(await import("@/app/api/cron/check-fares/route")), jobs };
  };
  const req = (s?: string) => new Request("https://x/api/cron/check-fares", { method: "POST", headers: s ? { "x-cron-secret": s } : {} });
  it("wrong or no secret: 401. Off: does nothing. On: answers at once, works after", async () => {
    const { POST, jobs } = await load();
    expect((await POST(req())).status).toBe(401);
    expect((await POST(req("wrong"))).status).toBe(401);
    expect(await (await POST(req("c".repeat(40)))).json()).toMatchObject({ ran: false });
    expect(jobs).toHaveLength(0);
    process.env.SCHEDULER_ENABLED = "1";
    expect((await POST(req("c".repeat(40)))).status).toBe(202);
    expect(jobs).toHaveLength(1);
  });
});

describe("alerts", () => {
  it("five runs at the same moment send each alert once", async () => {
    const { dispatch } = await import("@/server/dispatch");
    const { enqueue } = await import("@/server/notify");
    const { db, u } = await setup();
    await run(db, "UPDATE users SET telegram_chat_id = '1' WHERE id = ?", [u.id]);
    await enqueue(db, u.id, { kind: "agent_note", title: "T", body: "B" });
    let tg = 0, mail = 0;
    const senders = { telegram: async () => (tg++, { ok: true, status: 200 }), email: async () => (mail++, { ok: true }), sleep: async () => {} };
    await Promise.all(Array.from({ length: 5 }, () => dispatch(db, { senders: senders as never })));
    expect([tg, mail <= 1]).toEqual([1, true]);
  });
});
