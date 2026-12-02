// Agent loop, end to end on an in-memory DB with a RECORDED Agent Vault and injected fares.
// No network, no payment, no real fill. Covers brief test cases 1, 2, 5, 6, 7, 8, 11, 12, 13.
import { describe, expect, it } from "vitest";
import { all, one, openMemory, run, type DB } from "@/server/db";
import { upsertUser, type UserRow } from "@/server/auth/sessions";
import { createTrip, updateSettings, type TripInput } from "@/server/repo";
import { startRun } from "@/server/agent/runner";
import { recordedAgentVault } from "@/server/agent/agentvault";
import { scriptedLlm } from "@/server/agent/llm";
import { localToUtc, type Fare } from "@/server/agent/rules";
import type { FareResult } from "@/server/agent/fares";

const RATES = { USD: 1, QAR: 3.64, NGN: 1540, GBP: 0.79 };
const tripIn = (o: Partial<TripInput> = {}): TripInput => ({
  name: "Doha to Lagos", fromCode: "DOH", fromCity: "Doha", fromTz: "Asia/Qatar", fromAirports: ["DOH"], toCode: "LOS", toCity: "Lagos", toAirports: ["LOS"],
  tripType: "one-way", dateFrom: "2027-12-18", dateTo: "2027-12-22", adults: 1, cabin: "Economy", maxStops: 1, maxLayoverH: 8, allowOvernightChange: false,
  nightFrom: "20:00", nightTo: "02:00", minPrice: 850, maxPrice: 1200, currency: "USD", ...o,
});
const fare = (o: Partial<Fare>): Fare => ({
  id: "f1", airline: "Qatar Airways", flight: "QR1405", departLocal: "2027-12-18T23:40", departUtc: localToUtc("2027-12-18T23:40", "Asia/Qatar"),
  stops: 0, layovers: [], base: 1000, bags: 0, fees: 80, currency: "USD", ...o,
});
const fares = (...f: Fare[]) => (q: { origin: string; destination: string; date: string }): FareResult => ({
  fares: f.map((x) => ({ ...x, departLocal: q.date + x.departLocal.slice(10) })),
  paid: { amount: 0.023, token: "USDT", txHash: null },
  mock: true,
  rawCount: f.length,
});

async function setup(settings: Record<string, unknown> = { av_limit_per_tx: 2000, av_limit_confirm_above: 20 }) {
  const db = await openMemory();
  const [u0] = await upsertUser(db, "ada@example.com");
  await updateSettings(db, u0.id, settings);
  const user = (await one<UserRow>(db, "SELECT * FROM users WHERE id = ?", [u0.id]))!;
  return { db, user };
}
const fresh = (db: DB, id: string) => one<UserRow>(db, "SELECT * FROM users WHERE id = ?", [id]) as Promise<UserRow>;
const av = (u: UserRow, ownerAnswer: "approve" | "deny" | "ignore" = "ignore") =>
  recordedAgentVault({ limits: { perTransaction: u.av_limit_per_tx, confirmAbove: u.av_limit_confirm_above }, ownerAnswer });
const go = (db: DB, user: UserRow, f: ReturnType<typeof fares>, extra: Parameters<typeof startRun>[2] = { trigger: "test" }) =>
  startRun(db, user, { mode: "mock", llm: null, rates: RATES, av: av(user), fareOverride: f, ...extra, trigger: "test" });

describe("agent loop (fixed steps, recorded Agent Vault)", () => {
  it("case 1: fare inside the range + night window → booking prepared → approval requested + important alerts queued", async () => {
    const { db, user } = await setup();
    const t = await createTrip(db, user.id, tripIn());
    await go(db, user, fares(fare({})));
    const b = (await all<{ status: string; reason: string; approval_deadline: string }>(db, "SELECT * FROM bookings WHERE trip_id = ?", [t.id]))[0];
    expect(b.status).toBe("approval");
    expect(b.reason).toMatch(/enter CVV/);
    expect(Date.parse(b.approval_deadline)).toBeGreaterThan(Date.now() + 29 * 60_000);
    const notes = await all<{ channel: string; priority: string; title: string }>(db, "SELECT channel, priority, title FROM notifications WHERE user_id = ? AND title LIKE '%Approve payment%'", [user.id]);
    expect(notes.map((n) => n.channel).sort()).toEqual(["email", "telegram"]);
    expect(notes.every((n) => n.priority === "important")).toBe(true);
    expect((await one<{ status: string }>(db, "SELECT status FROM trips WHERE id = ?", [t.id]))!.status).toBe("approval");
    const kinds = (await all<{ kind: string }>(db, "SELECT kind FROM activity WHERE user_id = ? ORDER BY at", [user.id])).map((a) => a.kind);
    expect(kinds).toEqual(expect.arrayContaining(["x402_payment", "cheapest_found", "av_signin", "approval_needed"]));
  });

  it("case 2: over max → not booked, logged over budget", async () => {
    const { db, user } = await setup();
    await createTrip(db, user.id, tripIn());
    await go(db, user, fares(fare({ base: 1500 })));
    expect(await all(db, "SELECT id FROM bookings")).toHaveLength(0);
    const a = await one<{ detail: string }>(db, "SELECT detail FROM activity WHERE detail LIKE '%over budget%'");
    expect(a).not.toBeNull();
  });

  it("case 5: inside the range but over the Agent Vault limit → blocked, alert sent, nothing paid", async () => {
    const { db, user } = await setup({ av_limit_per_tx: 40, av_limit_confirm_above: 20 });
    await createTrip(db, user.id, tripIn());
    await go(db, user, fares(fare({})));
    const b = (await one<{ status: string; reason: string }>(db, "SELECT status, reason FROM bookings"))!;
    expect(b.status).toBe("blocked");
    expect(b.reason).toBe("Blocked: over your limit ($40 per transaction)");
    expect(await one(db, "SELECT id FROM activity WHERE kind = 'blocked_by_limit' AND title LIKE '%Blocked: over your limit%'")).not.toBeNull();
    expect((await all(db, "SELECT id FROM notifications WHERE title LIKE '%Blocked: over your limit%' AND priority = 'important'")).length).toBe(2);
  });

  it("case 6: approval denied → Meno stops, nothing booked", async () => {
    const { db, user } = await setup();
    const t = await createTrip(db, user.id, tripIn());
    await go(db, user, fares(fare({})));
    await go(db, user, fares(fare({})), { trigger: "test", av: av(user, "deny") });
    const b = (await one<{ status: string }>(db, "SELECT status FROM bookings WHERE trip_id = ?", [t.id]))!;
    expect(b.status).toBe("denied");
    expect(await all(db, "SELECT id FROM bookings WHERE status = 'booked'")).toHaveLength(0);
  });

  it("approved → booked with a reference", async () => {
    const { db, user } = await setup();
    await createTrip(db, user.id, tripIn());
    await go(db, user, fares(fare({})));
    await go(db, user, fares(fare({})), { trigger: "test", av: av(user, "approve") });
    const b = (await one<{ status: string; reference: string }>(db, "SELECT status, reference FROM bookings"))!;
    expect(b.status).toBe("booked");
    expect(b.reference).toMatch(/^MOCK-/);
  });

  it("case 7: approval timeout → price re-check, alert when it changed", async () => {
    const { db, user } = await setup();
    await createTrip(db, user.id, tripIn());
    await go(db, user, fares(fare({})));
    await run(db, "UPDATE bookings SET approval_deadline = ?", [new Date(Date.now() - 1000).toISOString()]);
    await go(db, user, fares(fare({ base: 1050 })));
    expect(await one(db, "SELECT id FROM activity WHERE kind = 'price_changed'")).not.toBeNull();
    expect((await one<{ total_usd: number; rechecked_at: string }>(db, "SELECT total_usd, rechecked_at FROM bookings"))!.total_usd).toBe(1130);
  });

  it("case 8: no fare in range → reported, budget never raised", async () => {
    const { db, user } = await setup();
    const t = await createTrip(db, user.id, tripIn());
    await go(db, user, fares(fare({ departLocal: "2027-12-18T09:00" })));
    expect(await one(db, "SELECT id FROM activity WHERE detail LIKE '%none fit your rules%'")).not.toBeNull();
    expect((await one<{ max_price: number }>(db, "SELECT max_price FROM trips WHERE id = ?", [t.id]))!.max_price).toBe(1200);
  });

  it("case 11: two trips on different routes are checked independently", async () => {
    const { db, user } = await setup({ av_limit_per_tx: 40, av_limit_confirm_above: 20 });
    const a = await createTrip(db, user.id, tripIn());
    const b = await createTrip(db, user.id, tripIn({ fromCode: "ABV", fromCity: "Abuja", fromTz: "Africa/Lagos", toCode: "DXB", toCity: "Dubai", minPrice: 500, maxPrice: 700 }));
    await go(db, user, (q) => (q.origin === "DOH" ? fares(fare({}))(q) : fares(fare({ id: "x", base: 900 }))(q)));
    expect((await one<{ status: string }>(db, "SELECT status FROM trips WHERE id = ?", [a.id]))!.status).toBe("blocked");
    expect((await one<{ status: string }>(db, "SELECT status FROM trips WHERE id = ?", [b.id]))!.status).toBe("watching"); // its fare was over budget
    expect((await all(db, "SELECT id FROM fare_checks")).length).toBe(2);
  });

  it("case 12: daily x402 cap reached → paid checks pause + one alert", async () => {
    const { db, user } = await setup({ x402_daily_cap: 0.05 });
    await createTrip(db, user.id, tripIn());
    for (let i = 0; i < 4; i++) await go(db, await fresh(db, user.id), fares(fare({ base: 1500 })));
    expect((await all(db, "SELECT id FROM fare_checks")).length).toBe(2); // 2 × 0.023 = 0.046 ≤ 0.05
    expect((await all(db, "SELECT id FROM activity WHERE kind = 'daily_cap_reached'")).length).toBe(1);
  });

  it("case 13: booking blocked when owner requires verification; a name mismatch stops the booking", async () => {
    const { db, user } = await setup({ only_book_verified: true, av_limit_per_tx: 2000, av_limit_confirm_above: 20 });
    await createTrip(db, user.id, tripIn());
    await go(db, user, fares(fare({})));
    expect(await all(db, "SELECT id FROM bookings")).toHaveLength(0);
    expect(await one(db, "SELECT id FROM activity WHERE kind = 'booking_stopped_identity'")).not.toBeNull();

    await run(db, "UPDATE users SET self_verified = 1, self_verified_name = 'ADA OBI' WHERE id = ?", [user.id]);
    await run(db, "UPDATE trips SET passenger_name = 'John Smith'");
    await go(db, await fresh(db, user.id), fares(fare({})));
    expect(await all(db, "SELECT id FROM bookings")).toHaveLength(0);

    await run(db, "UPDATE trips SET passenger_name = 'Obi Ada'");
    await go(db, await fresh(db, user.id), fares(fare({})));
    expect((await all(db, "SELECT id FROM bookings")).length).toBe(1);
  });

  it("paused → no checks, no payments", async () => {
    const { db, user } = await setup({ paused: true });
    await createTrip(db, user.id, tripIn());
    const r = await go(db, user, fares(fare({})));
    expect(r.summary).toMatch(/paused/);
    expect(await all(db, "SELECT id FROM fare_checks")).toHaveLength(0);
  });

  it("MOCK runs are labelled MOCK and never carry a tx hash", async () => {
    const { db, user } = await setup();
    await createTrip(db, user.id, tripIn());
    await go(db, user, fares(fare({})));
    const acts = await all<{ title: string; mock: number; tx_hash: string | null }>(db, "SELECT title, mock, tx_hash FROM activity");
    expect(acts.every((a) => a.title.startsWith("[MOCK]") && a.mock === 1 && a.tx_hash === null)).toBe(true);
  });
});

describe("agent loop with an LLM (scripted)", () => {
  it("runs the tools the model asks for, and blocks a second paid check of the same trip", async () => {
    const { db, user } = await setup();
    const t = await createTrip(db, user.id, tripIn());
    const llm = scriptedLlm([
      [{ name: "get_active_trips" }],
      [{ name: "check_fares", args: { trip_id: t.id } }],
      [{ name: "check_fares", args: { trip_id: t.id } }], // a confused model trying to pay twice
      [{ name: "pick_cheapest", args: { trip_id: t.id } }],
      [{ name: "verify_identity", args: { trip_id: t.id } }],
      [{ name: "sign_in_and_prepare_booking", args: { trip_id: t.id } }],
      "Prepared DOH→LOS; waiting for the user's approval.",
    ]);
    const r = await startRun(db, user, { trigger: "test", mode: "mock", llm, rates: RATES, av: av(user), fareOverride: fares(fare({})) });
    expect(r.usedLlm).toBe(true);
    expect((await all(db, "SELECT id FROM fare_checks")).length).toBe(1);
    expect(r.steps.filter((s) => s.tool === "check_fares").length).toBe(1);
    expect((await one<{ status: string }>(db, "SELECT status FROM bookings"))!.status).toBe("prepared");
  });

  it("the model can't skip the identity check or book an over-budget fare", async () => {
    const { db, user } = await setup();
    const t = await createTrip(db, user.id, tripIn());
    const llm = scriptedLlm([
      [{ name: "sign_in_and_prepare_booking", args: { trip_id: t.id } }],
      [{ name: "check_fares", args: { trip_id: t.id } }],
      [{ name: "pick_cheapest", args: { trip_id: t.id } }],
      [{ name: "sign_in_and_prepare_booking", args: { trip_id: t.id } }],
      "done",
    ]);
    const r = await startRun(db, user, { trigger: "test", mode: "mock", llm, rates: RATES, av: av(user), fareOverride: fares(fare({ base: 5000 })) });
    expect(r.steps.filter((s) => s.tool === "sign_in_and_prepare_booking").every((s) => !s.ok)).toBe(true);
    expect(await all(db, "SELECT id FROM bookings")).toHaveLength(0);
  });

  it("falls back to the fixed steps when the model fails", async () => {
    const { db, user } = await setup();
    await createTrip(db, user.id, tripIn());
    const broken = { name: "broken", chat: async () => Promise.reject(new Error("HTTP 503")) };
    const r = await startRun(db, user, { trigger: "test", mode: "mock", llm: broken, rates: RATES, av: av(user), fareOverride: fares(fare({})) });
    expect(r.usedLlm).toBe(false);
    expect((await one<{ status: string }>(db, "SELECT status FROM bookings"))!.status).toBe("approval");
  });
});

describe("real-run guards (live mode, no network)", () => {
  it("with 0 automatic checks nothing is paid; with 1, exactly one a day", async () => {
    const { db, user } = await setup();
    await createTrip(db, user.id, tripIn());
    let paid = 0;
    const liveAv = { ...av(user), mode: "live" as const, payRequest: async () => (paid++, { status: 200, body: [], amount: 0.023, token: "USDT", txHash: "0xabc" }) };
    await run(db, "UPDATE users SET av_wallet_handle = 'av_wallet_x' WHERE id = ?", [user.id]);
    const u = await fresh(db, user.id);
    const go2 = () => startRun(db, u, { trigger: "test", mode: "live", llm: null, rates: RATES, av: liveAv });
    await go2();
    expect(paid).toBe(0); // allowance 0 → refused
    await run(db, "UPDATE users SET auto_checks_per_day = 1 WHERE id = ?", [user.id]);
    await go2();
    await go2();
    expect(paid).toBe(1); // exactly one
    expect((await one<{ used: number }>(db, "SELECT used FROM auto_checks WHERE user_id = ?", [user.id]))!.used).toBe(1);
  });

  it("sends only the fields Buy accepts; a refused unpaid request gives the allowance back", async () => {
    const { db, user } = await setup();
    await createTrip(db, user.id, tripIn());
    await run(db, "UPDATE users SET av_wallet_handle = 'av_wallet_x' WHERE id = ?", [user.id]);
    await run(db, "UPDATE users SET auto_checks_per_day = 1 WHERE id = ?", [user.id]);
    let sent: unknown = null;
    const liveAv = { ...av(user), mode: "live" as const, payRequest: async (a: { body?: unknown }) => ((sent = a.body), { status: 400, body: { error: "invalid_request" }, amount: 0.023, token: "USDT", txHash: null }) };
    await startRun(db, await fresh(db, user.id), { trigger: "test", mode: "live", llm: null, rates: RATES, av: liveAv });
    expect(Object.keys(sent as object).sort()).toEqual(["date", "destination", "origin"]);
    expect((await one<{ used: number }>(db, "SELECT used FROM auto_checks WHERE user_id = ?", [user.id]))!.used).toBe(0);
  });

  it("a pending payment: alert to approve, no second payment, collected on the next run", async () => {
    const { db, user } = await setup();
    await createTrip(db, user.id, tripIn());
    await run(db, "UPDATE users SET av_wallet_handle = 'av_wallet_x' WHERE id = ?", [user.id]);
    await run(db, "UPDATE users SET auto_checks_per_day = 1 WHERE id = ?", [user.id]);
    const TX = "0x" + "ab".repeat(32);
    const body = { data: [{ id: "o1", price: { grandTotal: "1080.00", base: "1000.00", currency: "USD" }, itineraries: [{ segments: [{ departure: { iataCode: "DOH", at: "2027-12-18T23:40:00" }, arrival: { iataCode: "LOS", at: "2027-12-19T05:30:00" }, carrierCode: "QR", number: "1405" }] }] }] };
    let pays = 0;
    const resumed: unknown[] = [];
    const liveAv = {
      ...av(user),
      mode: "live" as const,
      payRequest: async () => (pays++, { outcome: "pending" as const, status: 0, body: null, amount: 0, token: "USDT", txHash: null, pending: { wait: "w_1", idempotencyKey: "k_1", reason: "new_seller", site: "mrscraper", expiresAt: null, waitingOnOwner: true } }),
      payResume: async (a: { wait: string | null; resumeKey: string | null }) => (resumed.push([a.wait, a.resumeKey]), { outcome: "paid" as const, status: 200, body, amount: 0.023, token: "USDT", txHash: TX }),
    };
    await startRun(db, await fresh(db, user.id), { trigger: "test", mode: "live", llm: null, rates: RATES, av: liveAv });
    expect(await one(db, "SELECT id FROM fare_checks")).toBeNull(); // nothing recorded as paid
    expect(await one(db, "SELECT id FROM activity WHERE kind = 'x402_payment'")).toBeNull();
    expect(await one(db, "SELECT id FROM activity WHERE kind = 'approval_needed' AND title LIKE 'Approve the fare-data payment%'")).not.toBeNull();
    expect(await one(db, "SELECT id FROM notifications WHERE priority = 'important' AND title LIKE 'Approve 0.023%'")).not.toBeNull();
    // next run collects the same payment (no new pay_request, no new allowance)
    await startRun(db, await fresh(db, user.id), { trigger: "test", mode: "live", llm: null, rates: RATES, av: liveAv });
    expect(pays).toBe(1);
    expect(resumed).toEqual([["w_1", "k_1"]]);
    const fc = (await one<{ tx_hash: string; x402_amount: number; fares_count: number }>(db, "SELECT tx_hash, x402_amount, fares_count FROM fare_checks"))!;
    expect(fc).toMatchObject({ tx_hash: TX, x402_amount: 0.023, fares_count: 1 });
    expect(await one(db, "SELECT key FROM app_kv WHERE key LIKE 'x402:pending:%'")).toBeNull();
  });

  it("a declined payment gives the allowance back and pays nothing", async () => {
    const { db, user } = await setup();
    await createTrip(db, user.id, tripIn());
    await run(db, "UPDATE users SET av_wallet_handle = 'av_wallet_x' WHERE id = ?", [user.id]);
    await run(db, "UPDATE users SET auto_checks_per_day = 1 WHERE id = ?", [user.id]);
    const liveAv = { ...av(user), mode: "live" as const, payRequest: async () => ({ outcome: "denied" as const, status: 0, body: null, amount: 0, token: "USDT", txHash: null, message: "status=error code=approval_denied" }) };
    await startRun(db, await fresh(db, user.id), { trigger: "test", mode: "live", llm: null, rates: RATES, av: liveAv });
    expect(await one(db, "SELECT id FROM fare_checks")).toBeNull();
    expect(await one(db, "SELECT id FROM activity WHERE kind = 'approval_denied'")).not.toBeNull();
    expect((await one<{ used: number }>(db, "SELECT used FROM auto_checks WHERE user_id = ?", [user.id]))!.used).toBe(0);
  });

  it("0 automatic checks (the default): nothing paid without a yes, one yes pays once, an unpaid try keeps the yes", async () => {
    const { decide, openApprovals } = await import("@/server/approvals");
    const { db, user } = await setup();
    await createTrip(db, user.id, tripIn());
    await run(db, "UPDATE users SET av_wallet_handle = 'av_wallet_x' WHERE id = ?", [user.id]);
        let paid = 0, refuse = true;
    const liveAv = { ...av(user), mode: "live" as const, payRequest: async () => (refuse ? { status: 400, body: {}, amount: 0, token: "USDT", txHash: null } : (paid++, { status: 200, body: [], amount: 0.023, token: "USDT", txHash: "0xabc" })) };
    const go2 = async () => startRun(db, await fresh(db, user.id), { trigger: "test", mode: "live", llm: null, rates: RATES, av: liveAv });
    await go2();
    await go2();
    const asks = await openApprovals(db, user.id);
    expect(asks).toHaveLength(1);
    expect(paid).toBe(0);
    await decide(db, user.id, asks[0].id, "approve", "telegram");
    await go2(); // refused before payment: the yes is kept
    refuse = false;
    await go2();
    await go2();
    expect(paid).toBe(1);
    expect(await one(db, "SELECT day FROM auto_checks")).toBeNull(); // no automatic check was touched
  });

  it("scheduled checks follow the same rule: 0 automatic checks means ask, not pay", async () => {
    const { openApprovals } = await import("@/server/approvals");
    const { db, user } = await setup();
    await createTrip(db, user.id, tripIn());
    await run(db, "UPDATE users SET av_wallet_handle = 'av_wallet_x' WHERE id = ?", [user.id]);
    let paid = 0;
    const liveAv = { ...av(user), mode: "live" as const, payRequest: async () => (paid++, { status: 200, body: [], amount: 0.023, token: "USDT", txHash: "0xabc" }) };
    await startRun(db, await fresh(db, user.id), { trigger: "cron", mode: "live", llm: null, rates: RATES, av: liveAv });
    expect(paid).toBe(0);
    expect(await openApprovals(db, user.id)).toHaveLength(1);
  });

  it("above the user's max booking price: says so, never asks to book", async () => {
    const { db, user } = await setup();
    await createTrip(db, user.id, tripIn());
    await run(db, "UPDATE users SET max_booking_usd = 50 WHERE id = ?", [user.id]);
    const u = await fresh(db, user.id);
    await startRun(db, u, { trigger: "test", mode: "mock", llm: null, rates: RATES, av: av(u), fareOverride: fares(fare({})) });
    expect(await one(db, "SELECT id FROM bookings")).toBeNull();
    expect(await one(db, "SELECT id FROM activity WHERE kind = 'approval_needed'")).toBeNull();
    expect(await one(db, "SELECT id FROM activity WHERE title LIKE '%Above your max booking price'")).not.toBeNull();
  });

  it("a limit lowered after Meno asked still counts", async () => {
    const { carryOut } = await import("@/server/agent/carry-out");
    const { askApproval } = await import("@/server/approvals");
    const { db, user } = await setup();
    const a = await askApproval(db, user.id, { kind: "booking", tripId: "t", title: "T", body: "B", payload: { totalUsd: 959 } });
    await run(db, "UPDATE users SET max_booking_usd = 900 WHERE id = ?", [user.id]);
    expect(await carryOut(db, { ...a, status: "approved" })).toMatch(/above your max booking price/);
  });

  it("live mode with fills off stops before the sign-in (nothing filled, no false alert)", async () => {
    const { db, user } = await setup();
    await createTrip(db, user.id, tripIn());
    await run(db, "UPDATE users SET av_wallet_handle = 'av_wallet_x' WHERE id = ?", [user.id]);
    await run(db, "UPDATE users SET auto_checks_per_day = 1 WHERE id = ?", [user.id]);
    const body = { data: [{ id: "o1", price: { grandTotal: "1080.00", base: "1000.00", currency: "USD" }, itineraries: [{ segments: [{ departure: { iataCode: "DOH", at: "2027-12-18T23:40:00" }, arrival: { iataCode: "LOS", at: "2027-12-19T05:30:00" }, carrierCode: "QR", number: "1405" }] }] }] };
    let signIns = 0;
    const liveAv = { ...av(user), mode: "live" as const, payRequest: async () => ({ status: 200, body, amount: 0.023, token: "USDT", txHash: "0xabc" }), signIn: async () => (signIns++, { session: "s", ok: true, detail: "" }) };
    await startRun(db, await fresh(db, user.id), { trigger: "test", mode: "live", llm: null, rates: RATES, av: liveAv });
    expect(signIns).toBe(0);
    expect(await one(db, "SELECT id FROM activity WHERE title = 'Booking step waits for your go'")).not.toBeNull();
    expect(await one(db, "SELECT id FROM activity WHERE kind = 'error_signin_failed'")).toBeNull();
    const fc = (await one<{ tx_hash: string; mock: number; x402_amount: number }>(db, "SELECT tx_hash, mock, x402_amount FROM fare_checks"))!;
    expect(fc).toMatchObject({ tx_hash: "0xabc", mock: 0, x402_amount: 0.023 });
  });
});
