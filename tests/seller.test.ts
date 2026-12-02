import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { all, one, openMemory } from "@/server/db";
import { CACHE_MS, handleFareCheck, paymentRequired, PRICE_ATOMIC, putCache, setUpstreamCap, upstreamCap, type Ports } from "@/server/seller/seller";
import { MENO_AGENT_WALLET } from "@/lib/celo";
import type { Fare } from "@/server/agent/rules";

const NOW = Date.parse("2026-12-03T10:00:00Z");
const Q = { from: "DOH", to: "LOS", date: "2026-12-20" };
const fare = (over: Partial<Fare> = {}): Fare => ({ id: "x", airline: "Qatar Airways", flight: "QR 1407", departLocal: "2026-12-20T01:30", departUtc: "2026-12-19T22:30:00Z", stops: 0, layovers: [], base: 959, bags: 0, fees: 0, currency: "USD", ...over }) as Fare;

/** Fake Self: agent key "a1"/"a2" belong to human 7, "b1" to human 8. "bad" is forged. */
function ports(over: Partial<Ports> = {}) {
  const calls = { upstream: 0, settle: 0, verify: 0 };
  const p: Ports = {
    verify: async () => (calls.verify++, { isValid: true }),
    settle: async () => (calls.settle++, { success: true, transaction: "0xabc" }),
    proof: async ({ agentKey }) => agentKey === "bad" ? { valid: false, nullifier: BigInt(0), agentId: BigInt(0), error: "Agent not verified on-chain" } : { valid: true, nullifier: BigInt(agentKey === "b1" ? 8 : 7), agentId: BigInt(1) },
    upstream: async () => (calls.upstream++, [fare()]),
    now: () => NOW,
    ...over,
  };
  return { p, calls };
}
let n = 0;
const signed = (key = "a1", o: { sig?: string; ts?: number } = {}) => ({ "x-self-agent-signature": o.sig ?? "0xsig" + n++, "x-self-agent-timestamp": String(o.ts ?? NOW), "x-self-agent-key": key });
const pay = (over: Record<string, unknown> = {}, o: { from?: string; nonce?: string } = {}) => ({
  "payment-signature": Buffer.from(JSON.stringify({ x402Version: 2, accepted: { ...paymentRequired().accepts[0], ...over }, payload: { authorization: { from: o.from ?? "0xbuyer", nonce: o.nonce ?? "0xn" + n++ } } })).toString("base64"),
});
async function setup(over: Partial<Ports> = {}, cached = true) {
  const db = await openMemory();
  const { p, calls } = ports(over);
  if (cached) await putCache(db, Q, [fare()], NOW);
  const call = (headers: Record<string, string> = {}, body: unknown = Q, ip = "1.1.1.1") => handleFareCheck(db, p, { headers: new Headers(headers), url: "https://x/api/x402/fare-check", body: typeof body === "string" ? body : JSON.stringify(body), ip });
  return { db, p, calls, call };
}
beforeEach(() => { process.env.X402_API_KEY = "test"; });
afterEach(() => { delete process.env.X402_API_KEY; });

describe("caller WITH Self Agent ID", () => {
  it("5 free checks, then pays", async () => {
    const { call, calls } = await setup();
    for (let i = 4; i >= 0; i--) expect((await call(signed())).body).toMatchObject({ paid: false, selfVerified: true, freeLeftToday: i });
    const r = await call(signed());
    expect(r.status).toBe(402);
    expect(r.headers?.["PAYMENT-REQUIRED"]).toBeTruthy();
    expect((await call({ ...signed(), ...pay() })).body).toMatchObject({ paid: true, selfVerified: true, transaction: "0xabc" });
    expect(calls.settle).toBe(1);
  });
  it("two agents of the same person share ONE quota; another person has their own", async () => {
    const { call } = await setup();
    for (const k of ["a1", "a2", "a1", "a2", "a1"]) expect((await call(signed(k))).status).toBe(200);
    expect((await call(signed("a2"))).status).toBe(402);
    expect((await call(signed("b1"))).status).toBe(200);
  });
  it("10 calls at the same moment never give more than 5 free", async () => {
    const { call } = await setup();
    const rs = await Promise.all(Array.from({ length: 10 }, (_, i) => call(signed(i % 2 ? "a1" : "a2"))));
    expect(rs.filter((r) => r.status === 200)).toHaveLength(5);
  });
  it("a new day gives 5 again", async () => {
    let now = NOW;
    const { db, call } = await setup({ now: () => now });
    for (let i = 0; i < 5; i++) await call(signed());
    now += 24 * 3600_000;
    await putCache(db, Q, [fare()], now);
    expect((await call(signed("a1", { ts: now }))).status).toBe(200);
  });
  it("keeps no readable person number", async () => {
    const { db, call } = await setup();
    await call(signed());
    expect((await all<{ k: string }>(db, "SELECT k FROM seller_quota"))[0].k).toMatch(/^[0-9a-f]{40}$/);
  });
});

describe("caller WITHOUT Self Agent ID", () => {
  it("always pays: 402 with the exact price, token and receiver", async () => {
    const { call, calls } = await setup();
    const r = await call();
    expect(r.status).toBe(402);
    const need = JSON.parse(Buffer.from(r.headers!["PAYMENT-REQUIRED"], "base64").toString());
    expect(need.accepts[0]).toMatchObject({ amount: PRICE_ATOMIC, network: "eip155:42220", payTo: MENO_AGENT_WALLET, scheme: "exact" });
    expect((await call(pay())).body).toMatchObject({ paid: true, selfVerified: false });
    expect(calls.settle).toBe(1);
  });
  it("10 paid requests an hour, then 429; also from many addresses with one wallet", async () => {
    const { call, calls } = await setup();
    for (let i = 0; i < 10; i++) expect((await call(pay())).status).toBe(200);
    const r = await call(pay());
    expect(r.status).toBe(429);
    expect(r.headers?.["Retry-After"]).toBeTruthy();
    expect((await call(pay(), Q, "2.2.2.2")).status).toBe(429);
    expect(calls.settle).toBe(10);
  });
});

describe("bad proof is refused, never treated as no proof", () => {
  it("fake", async () => {
    const { call, calls } = await setup();
    expect((await call(signed("bad"))).status).toBe(401);
    expect((await call({ ...signed("bad"), ...pay() })).status).toBe(401);
    expect(calls.settle).toBe(0);
  });
  it("valid signature but no human behind it", async () => {
    const { call } = await setup({ proof: async () => ({ valid: true, nullifier: BigInt(0), agentId: BigInt(1) }) });
    expect((await call(signed())).status).toBe(401);
  });
  it("expired, from the future, or without a time", async () => {
    const { call } = await setup();
    expect((await call(signed("a1", { ts: NOW - 6 * 60_000 }))).status).toBe(401);
    expect((await call(signed("a1", { ts: NOW + 6 * 60_000 }))).status).toBe(401);
    expect((await call({ "x-self-agent-signature": "0x1" })).status).toBe(401);
  });
  it("replayed: once only, also in upper case and at the same moment", async () => {
    const { call } = await setup();
    const h = signed("a1", { sig: "0xabcdef" });
    const rs = await Promise.all([call(h), call(h), call(h)]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 401, 401]);
    expect((await call({ ...h, "x-self-agent-signature": "0xABCDEF" })).status).toBe(401);
  });
  it("Self can't be reached: 503, nothing used", async () => {
    const { call } = await setup({ proof: async () => { throw new Error("down"); } });
    expect((await call(signed())).status).toBe(503);
  });
});

describe("Meno's own money", () => {
  it("cap 0: never buys, no charge, no free check used", async () => {
    const { db, call, calls } = await setup({}, false);
    expect(await upstreamCap(db)).toBe(0);
    expect((await call(pay())).status).toBe(409);
    expect((await call(signed())).status).toBe(409);
    expect(calls).toMatchObject({ upstream: 0, settle: 0 });
    expect((await one<{ used: number }>(db, "SELECT used FROM seller_quota"))?.used).toBe(0);
  });
  it("many callers at once can't pass the cap", async () => {
    const { db, call, calls } = await setup({}, false);
    await setUpstreamCap(db, 2);
    await Promise.all(Array.from({ length: 8 }, (_, i) => call(pay({}, { from: "0xb" + i }), { ...Q, date: `2026-12-1${i}` }, "9.9.9." + i)));
    expect(calls.upstream).toBe(2);
  });
  it("the saved answer is used for 15 minutes", async () => {
    let now = NOW;
    const { db, call, calls } = await setup({ now: () => now }, false);
    await setUpstreamCap(db, 5);
    expect((await call(pay())).body.fresh).toBe(true);
    now += CACHE_MS - 1;
    expect((await call(pay())).body.fresh).toBe(false);
    expect(calls.upstream).toBe(1);
    now += 2;
    expect((await call(pay())).body.fresh).toBe(true);
    expect(calls.upstream).toBe(2);
  });
  it("an upstream error keeps its place used; nothing bought gives it back", async () => {
    const a = await setup({ upstream: async () => { throw new Error("x"); } }, false);
    await setUpstreamCap(a.db, 1);
    expect((await a.call(pay())).status).toBe(409);
    expect((await one<{ used: number }>(a.db, "SELECT used FROM seller_upstream"))?.used).toBe(1);
    const b = await setup({ upstream: async () => null }, false);
    await setUpstreamCap(b.db, 1);
    await b.call(pay());
    expect((await one<{ used: number }>(b.db, "SELECT used FROM seller_upstream"))?.used).toBe(0);
  });
  it("an invalid payment never makes Meno buy", async () => {
    const { db, call, calls } = await setup({ verify: async () => ({ isValid: false }) }, false);
    await setUpstreamCap(db, 5);
    expect((await call(pay())).status).toBe(402);
    expect(calls.upstream).toBe(0);
  });
});

describe("payment checks", () => {
  it("wrong price, receiver, token or chain is refused", async () => {
    const { call, calls } = await setup();
    for (const o of [{ amount: "1" }, { payTo: "0x0000000000000000000000000000000000000001" }, { asset: "0x0000000000000000000000000000000000000002" }, { network: "eip155:8453" }]) expect((await call(pay(o))).status).toBe(402);
    expect((await call({ "payment-signature": "%%%" })).status).toBe(400);
    expect(calls.settle).toBe(0);
  });
  it("one payment buys one answer, also when sent twice at once", async () => {
    const { call, calls } = await setup();
    const h = pay({}, { nonce: "0xsame" });
    const rs = await Promise.all([call(h), call(h)]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await call(h)).status).toBe(409);
    expect(calls.settle).toBe(1);
  });
  it("settle fails: no fares, and that wallet is stopped for a day", async () => {
    const { call } = await setup({ settle: async () => ({ success: false }) });
    const r = await call(pay());
    expect(r.status).toBe(402);
    expect(r.body.pick).toBeUndefined();
    expect((await call(pay())).status).toBe(403);
  });
  it("settle answer lost: 502, and the payment can't be used again", async () => {
    const { call } = await setup({ settle: async () => { throw new Error("timeout"); } });
    const h = pay({}, { nonce: "0xlost" });
    expect((await call(h)).status).toBe(502);
    expect((await call(h)).status).toBe(409);
  });
  it("no key: nobody can be charged, free checks still work", async () => {
    delete process.env.X402_API_KEY;
    const { call, calls } = await setup();
    expect((await call(pay())).status).toBe(503);
    expect(calls).toMatchObject({ verify: 0, settle: 0 });
    expect((await call(signed())).status).toBe(200);
  });
});

it("bad input: clear 400, never charged", async () => {
  const { call, calls } = await setup();
  for (const b of ["nope", "[]", { ...Q, from: "ZZZ" }, { ...Q, to: "DOH" }, { ...Q, date: "2026-02-30" }, { ...Q, date: "2020-01-01" }, { ...Q, date: "2029-01-01" }]) expect((await call(pay(), b)).status).toBe(400);
  expect((await call(pay(), "x".repeat(5000))).status).toBe(413);
  expect(calls.settle).toBe(0);
});

it("sells Meno's own analysis with credit, never the list of fares", async () => {
  const { db, call } = await setup({}, false);
  await putCache(db, Q, [fare({ flight: "CHEAP BASE", base: 900, bags: 80, seats: 30, bagsKnown: true, seatsKnown: true }), fare()], NOW);
  const b = (await call(pay())).body;
  expect(b.pick).toMatchObject({ flight: "QR 1407", total: 959, feesKnown: false, bags: null });
  expect(b).toMatchObject({ compared: 2, lowestIn14Days: false, droppedUsd: null });
  expect(b.credit).toMatch(/MrScraper.*Buy/);
  expect(JSON.stringify(b)).not.toContain("CHEAP BASE");
  expect(JSON.stringify(await all(db, "SELECT data FROM seller_cache"))).not.toContain("CHEAP BASE");
});

it("price-drop and 14-day low compare the same route and day only", async () => {
  const { db } = await setup({}, false);
  await putCache(db, Q, [fare({ base: 1000 })], NOW - 2 * 86_400_000);
  await putCache(db, { ...Q, date: "2026-12-21" }, [fare({ base: 500 })], NOW - 86_400_000);
  expect(await putCache(db, Q, [fare()], NOW)).toMatchObject({ lowestIn14Days: true, droppedUsd: 41, roseUsd: null });
  expect(await putCache(db, Q, [fare({ base: 990 })], NOW + 1)).toMatchObject({ lowestIn14Days: false, roseUsd: 31 });
  expect(await putCache(db, Q, [], NOW)).toBeNull();
});
