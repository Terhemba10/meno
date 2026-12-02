import "server-only";
import { createHash, createHmac } from "node:crypto";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { declareDiscoveryExtension } from "@x402/extensions/bazaar";
import { declareBuilderCodeExtension } from "@x402/extensions/builder-code";
import { SelfAgentVerifier } from "@selfxyz/agent-sdk";
import { ATTRIBUTION_TAG, MENO_AGENT_WALLET, TOKENS } from "@/lib/celo";
import { airportByCode } from "../airports";
import { all, nowIso, one, run, type DB } from "../db";
import type { Fare } from "../agent/rules";
import { describeFare, historyNote, type PastCheck, type PublicFare } from "../agent/price";

/**
 * Meno sells its own ANALYSIS of fares to other agents: one pick, a price-drop signal and a 14-day low, with credit
 * to the source. Never the raw list of fares (the source's terms on reselling are unclear) (x402 on Celo, USD₮, paid to Meno's registered agent wallet).
 * Self Agent ID decides how a caller is treated:
 *   valid proof  → 5 free checks per day PER HUMAN (all agents of one person share them), then 0.03 USD₮
 *   no proof     → always 0.03 USD₮, 10 requests an hour
 *   bad proof    → refused (never silently treated as "no proof")
 * Meno's own money is protected: answers come from a 15-minute cache; a fresh upstream check happens only
 * inside the owner's daily upstream cap (0 = never).
 */
export const PRICE_ATOMIC = "30000"; // 0.03 USD₮ (6 decimals)
export const PRICE_USD = 0.03;
export const FREE_PER_DAY = 5;
export const CACHE_MS = 15 * 60_000;
export const PROOF_MAX_AGE_MS = 5 * 60_000;
export const LIMITS = { unverifiedPerHour: 10, verifiedPerHour: 60, probesPerHour: 60 };
export const SELLER_PATH = "/api/x402/fare-check";
export const NETWORK = "eip155:42220";
export const MAX_BODY = 4_000;

const base = () => (process.env.APP_URL ?? "https://meno-sand.vercel.app").replace(/\/$/, "");
export const sellerUrl = () => base() + SELLER_PATH;
/** Payments can be collected only with a Celo facilitator key. Without it nobody is ever charged. */
export const paymentsOpen = () => !!process.env.X402_API_KEY;

const requirement = () => ({
  scheme: "exact" as const,
  network: NETWORK as `${string}:${string}`,
  amount: PRICE_ATOMIC,
  asset: TOKENS.USDT.address,
  payTo: MENO_AGENT_WALLET,
  maxTimeoutSeconds: 120,
  extra: { name: "Tether USD", version: "1" }, // USD₮'s signing domain on Celo
});
export type Requirement = ReturnType<typeof requirement>;

const EXAMPLE = { from: "DOH", to: "LOS", date: "2026-12-20" };
export function paymentRequired(error = "Payment required") {
  return {
    x402Version: 2,
    error,
    resource: { url: sellerUrl(), description: "Meno's analysis of live flight fares for one route and date: the cheapest by true total, price drops and 14-day lows.", mimeType: "application/json" },
    accepts: [requirement()],
    extensions: {
      ...declareDiscoveryExtension({
        bodyType: "json",
        input: EXAMPLE,
        inputSchema: { type: "object", properties: { from: { type: "string" }, to: { type: "string" }, date: { type: "string" } }, required: ["from", "to", "date"] },
        output: { example: { route: "DOH-LOS", date: "2026-12-20", pick: { flight: "QR 1407", total: 959, currency: "USD", feesKnown: false }, compared: 59, lowestIn14Days: true, droppedUsd: 41, roseUsd: null } },
      } as Parameters<typeof declareDiscoveryExtension>[0]),
      // Celo's facilitator doesn't write this tag yet; it is picked up by itself once it does
      "builder-code": declareBuilderCodeExtension(ATTRIBUTION_TAG),
    },
  };
}

/* ---------------- ports (replaced in tests) ---------------- */
export type Verify = { isValid: boolean; payer?: string; invalidReason?: string };
export type Settle = { success: boolean; transaction?: string; payer?: string; errorReason?: string; network?: string };
export type Ports = {
  verify: (payload: unknown, req: Requirement) => Promise<Verify>;
  settle: (payload: unknown, req: Requirement) => Promise<Settle>;
  proof: (a: { signature: string; timestamp: string; method: string; url: string; body: string; keytype?: string; agentKey?: string }) => Promise<{ valid: boolean; nullifier: bigint; agentId: bigint; error?: string }>;
  /** one fresh upstream check, paid by the owner's own Agent Vault wallet. Null when it can't. */
  upstream: (q: { from: string; to: string; date: string }) => Promise<Fare[] | null>;
  now: () => number;
};

export function livePorts(upstream: Ports["upstream"]): Ports {
  const f = new HTTPFacilitatorClient({
    url: "https://api.x402.celo.org",
    createAuthHeaders: async () => {
      const h: Record<string, string> = process.env.X402_API_KEY ? { "X-API-Key": process.env.X402_API_KEY } : {};
      return { verify: h, settle: h, supported: h };
    },
  });
  return {
    verify: (p, r) => f.verify(p as never, r as never),
    settle: (p, r) => f.settle(p as never, r as never),
    proof: async (a) => {
      // a limit of 0 would hide WHO the human is (nullifier 0), so it is set high instead; Meno counts per human itself
      const v = SelfAgentVerifier.create().network("mainnet").sybilLimit(1000).maxAge(PROOF_MAX_AGE_MS).replayProtection(false).build();
      const r = await v.verify(a);
      return { valid: r.valid, nullifier: r.nullifier, agentId: r.agentId, error: r.error };
    },
    upstream,
    now: () => Date.now(),
  };
}

/* ---------------- small, atomic counters ---------------- */
const mac = (purpose: string, v: string) => {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET missing");
  return createHmac("sha256", s).update(`seller:${purpose}:${v}`).digest("hex").slice(0, 40);
};
const dayOf = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Adds one if still below the limit. Two requests at once can't both take the last one. */
async function take(db: DB, table: "seller_quota" | "seller_rate" | "seller_upstream", k: string, slot: string, limit: number) {
  if (limit < 1) return false;
  const r = await run(db, `INSERT INTO ${table} (k, slot, used) VALUES (?, ?, 1) ON CONFLICT(k, slot) DO UPDATE SET used = used + 1 WHERE used < ?`, [k, slot, limit]);
  return r.changes === 1;
}
const giveBack = (db: DB, table: "seller_quota" | "seller_upstream", k: string, slot: string) => run(db, `UPDATE ${table} SET used = MAX(0, used - 1) WHERE k = ? AND slot = ?`, [k, slot]);

export async function upstreamCap(db: DB) {
  const v = Number((await one<{ value: string }>(db, "SELECT value FROM app_kv WHERE key = 'seller:upstream_cap'"))?.value ?? 0);
  return Number.isInteger(v) && v > 0 ? Math.min(v, 20) : 0;
}
export const setUpstreamCap = (db: DB, n: number) =>
  run(db, "INSERT INTO app_kv (key, value, updated_at) VALUES ('seller:upstream_cap', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at", [String(n), nowIso()]);
export async function sellerStats(db: DB, now = Date.now()) {
  const day = dayOf(now);
  const up = (await one<{ used: number }>(db, "SELECT used FROM seller_upstream WHERE k = 'owner' AND slot = ?", [day]))?.used ?? 0;
  const sold = await one<{ n: number }>(db, "SELECT COUNT(*) AS n FROM seller_payments WHERE status = 'settled'");
  return { cap: await upstreamCap(db), usedToday: up, sold: sold?.n ?? 0 };
}

/* ---------------- cache ---------------- */
const cacheKey = (q: { from: string; to: string; date: string }) => `${q.from}-${q.to}-${q.date}`;
export const CREDIT = "Analysis by Meno (meno-sand.vercel.app). Based on flight search data from MrScraper, bought through Buy (usebuy.ai).";
export type Analysis = { pick: PublicFare; compared: number; lowestIn14Days: boolean; droppedUsd: number | null; roseUsd: number | null };
/** Keeps only Meno's own result and the cheapest totals it has seen. The list of fares is never stored or sold. */
export async function putCache(db: DB, q: { from: string; to: string; date: string }, fares: Fare[], now = Date.now()): Promise<Analysis | null> {
  const list = fares.map(describeFare).sort((a, b) => a.total - b.total);
  if (!list.length) return null;
  const at = new Date(now).toISOString(), pick = list[0];
  const put = (key: string, data: unknown) => run(db, "INSERT INTO seller_cache (key, data, at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data, at = excluded.at", [key, JSON.stringify(data), at]);
  const old = await one<{ data: string }>(db, "SELECT data FROM seller_cache WHERE key = ?", ["low:" + cacheKey(q)]);
  const past = (old ? (JSON.parse(old.data) as PastCheck[]) : []).filter((p) => now - Date.parse(p.at) <= 30 * 86_400_000);
  // signals compare US dollars only, for this exact route and day
  if (pick.currency === "USD") past.push({ at, usd: pick.total, travelDate: q.date });
  const n = pick.currency === "USD" ? historyNote(past, now) : { lowest14: false, drop: null, rise: null };
  const a: Analysis = { pick, compared: list.length, lowestIn14Days: n.lowest14, droppedUsd: n.drop, roseUsd: n.rise };
  await put("low:" + cacheKey(q), past.slice(-60));
  await put("a:" + cacheKey(q), a);
  return a;
}
async function getCache(db: DB, q: { from: string; to: string; date: string }, now: number) {
  const r = await one<{ data: string; at: string }>(db, "SELECT data, at FROM seller_cache WHERE key = ?", ["a:" + cacheKey(q)]);
  return r && now - Date.parse(r.at) < CACHE_MS ? { analysis: JSON.parse(r.data) as Analysis, at: r.at } : null;
}

/* ---------------- input ---------------- */
export function parseInput(raw: string, now: number): { ok: true; q: { from: string; to: string; date: string } } | { ok: false; error: string } {
  let b: Record<string, unknown>;
  try {
    b = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return { ok: false, error: "Send a JSON body." };
  }
  if (!b || typeof b !== "object" || Array.isArray(b)) return { ok: false, error: "Send a JSON object." };
  const from = String(b.from ?? "").toUpperCase(), to = String(b.to ?? "").toUpperCase(), date = String(b.date ?? "");
  if (!/^[A-Z]{3}$/.test(from) || !airportByCode(from)) return { ok: false, error: "from: a known 3-letter airport code, like DOH." };
  if (!/^[A-Z]{3}$/.test(to) || !airportByCode(to)) return { ok: false, error: "to: a known 3-letter airport code, like LOS." };
  if (from === to) return { ok: false, error: "from and to must be different." };
  const t = Date.parse(date + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== date) return { ok: false, error: "date: a real day, like 2026-12-20." };
  if (t < now - 86_400_000 || t > now + 340 * 86_400_000) return { ok: false, error: "date: from today up to 11 months ahead." };
  return { ok: true, q: { from, to, date } };
}

/* ---------------- the endpoint ---------------- */
export type Answer = { status: number; body: Record<string, unknown>; headers?: Record<string, string> };
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64");
const ask402 = (error?: string): Answer => ({ status: 402, body: { error: error ?? "Payment required", price: "0.03 USD₮ on Celo", docs: `${base()}/agents` }, headers: { "PAYMENT-REQUIRED": b64(paymentRequired(error)) } });
const limited = (msg: string): Answer => ({ status: 429, body: { error: msg }, headers: { "Retry-After": "3600" } });

export async function handleFareCheck(db: DB, ports: Ports, r: { headers: Headers; url: string; body: string; ip: string }): Promise<Answer> {
  const now = ports.now();
  const hour = new Date(now).toISOString().slice(0, 13);
  const ip = mac("ip", r.ip);
  if (Buffer.byteLength(r.body) > MAX_BODY) return { status: 413, body: { error: "The body is too large." } };

  /* 1. who is asking? */
  const signature = r.headers.get("x-self-agent-signature"), timestamp = r.headers.get("x-self-agent-timestamp");
  const claimsProof = [...r.headers.keys()].some((k) => k.toLowerCase().startsWith("x-self-agent-"));
  let human: string | null = null;
  if (claimsProof) {
    if (!(await take(db, "seller_rate", `proof:${ip}`, hour, LIMITS.verifiedPerHour * 2))) return limited("Too many requests. Try again in an hour.");
    if (!signature || !timestamp) return { status: 401, body: { error: "Incomplete Self Agent ID headers." } };
    const ts = Number(timestamp);
    if (!/^\d{13}$/.test(timestamp) || Math.abs(now - ts) > PROOF_MAX_AGE_MS) return { status: 401, body: { error: "The Self Agent ID proof is too old. Sign each request again." } };
    const p = await ports.proof({ signature, timestamp, method: "POST", url: r.url, body: r.body, keytype: r.headers.get("x-self-agent-keytype") ?? undefined, agentKey: r.headers.get("x-self-agent-key") ?? undefined }).catch(() => null);
    if (!p) return { status: 503, body: { error: "Couldn't check Self Agent ID just now. Nothing was charged." } };
    if (!p.valid || p.nullifier === BigInt(0)) return { status: 401, body: { error: "Self Agent ID proof refused.", reason: p.error ?? "No human behind this agent." } };
    // replay protection shared by all servers (the SDK's own list lives in one process only)
    const seen = createHash("sha256").update(signature.toLowerCase()).digest("hex");
    const first = await run(db, "INSERT INTO seller_replays (sig, expires) VALUES (?, ?) ON CONFLICT DO NOTHING", [seen, new Date(now + 2 * PROOF_MAX_AGE_MS).toISOString()]);
    if (first.changes !== 1) return { status: 401, body: { error: "This signed request was already used. Sign each request again." } };
    await run(db, "DELETE FROM seller_replays WHERE expires < ?", [new Date(now).toISOString()]);
    human = mac("human", p.nullifier.toString());
    if (!(await take(db, "seller_rate", `human:${human}`, hour, LIMITS.verifiedPerHour))) return limited("Too many requests for this person's agents. Try again in an hour.");
  }

  /* 2. what do they want? */
  const input = parseInput(r.body, now);
  if (!input.ok) return { status: 400, body: { error: input.error } };
  const q = input.q;
  const payHeader = r.headers.get("payment-signature");
  if (!human && !(await take(db, "seller_rate", `${payHeader ? "pay" : "probe"}:${ip}`, hour, payHeader ? LIMITS.unverifiedPerHour : LIMITS.probesPerHour)))
    return limited(payHeader ? "10 requests an hour without Self Agent ID. Verify with Self for more." : "Too many requests. Try again in an hour.");

  /* 3. free (verified humans) */
  const day = dayOf(now);
  if (human && !payHeader && (await take(db, "seller_quota", human, day, FREE_PER_DAY))) {
    const got = await getFares(db, ports, q, now);
    if (!got) {
      await giveBack(db, "seller_quota", human, day);
      return noData();
    }
    const used = (await one<{ used: number }>(db, "SELECT used FROM seller_quota WHERE k = ? AND slot = ?", [human, day]))?.used ?? FREE_PER_DAY;
    return { status: 200, body: { ...result(q, got), paid: false, selfVerified: true, freeLeftToday: Math.max(0, FREE_PER_DAY - used) } };
  }

  /* 4. paid */
  if (!payHeader) return ask402(human ? "Your 5 free checks for today are used. Payment required" : undefined);
  if (!paymentsOpen()) return { status: 503, body: { error: "Payments aren't open yet. Nothing was charged." } };
  let payload: { accepted?: Partial<Requirement>; payload?: { authorization?: { from?: string; nonce?: string } } };
  try {
    payload = JSON.parse(Buffer.from(payHeader, "base64").toString("utf8"));
  } catch {
    return { status: 400, body: { error: "PAYMENT-SIGNATURE isn't valid." } };
  }
  const req = requirement(), a = payload?.accepted, auth = payload?.payload?.authorization;
  const same = !!a && a.scheme === req.scheme && a.network === req.network && a.amount === req.amount && a.asset?.toLowerCase() === req.asset.toLowerCase() && a.payTo?.toLowerCase() === req.payTo.toLowerCase();
  if (!same || !auth?.nonce || !auth.from) return ask402("The payment doesn't match the price, token or receiver");
  const payer = mac("payer", auth.from.toLowerCase());
  if (!human && !(await take(db, "seller_rate", `payer:${payer}`, hour, LIMITS.unverifiedPerHour))) return limited("10 requests an hour without Self Agent ID. Verify with Self for more.");
  // a payer whose payment failed to settle can't make Meno buy more data today
  if (await one(db, "SELECT nonce FROM seller_payments WHERE payer = ? AND status = 'failed' AND at > ?", [payer, new Date(now - 86_400_000).toISOString()])) return { status: 403, body: { error: "An earlier payment from this wallet failed. Try again tomorrow." } };

  const nonce = mac("nonce", `${auth.from.toLowerCase()}:${auth.nonce.toLowerCase()}`);
  const mine = await run(db, "INSERT INTO seller_payments (nonce, payer, status, at) VALUES (?, ?, 'checking', ?) ON CONFLICT DO NOTHING", [nonce, payer, new Date(now).toISOString()]);
  if (mine.changes !== 1) return { status: 409, body: { error: "This payment was already used." } };
  const drop = () => run(db, "DELETE FROM seller_payments WHERE nonce = ? AND status = 'checking'", [nonce]);

  const v = await ports.verify(payload, req).catch(() => null);
  if (!v) {
    await drop();
    return { status: 503, body: { error: "Couldn't check the payment just now. Nothing was charged." } };
  }
  if (!v.isValid) {
    await drop();
    return ask402("The payment isn't valid");
  }
  const got = await getFares(db, ports, q, now);
  if (!got) {
    await drop(); // no data, so no charge
    return noData();
  }
  const s = await ports.settle(payload, req).catch(() => null);
  if (!s) {
    // the answer was lost: it may or may not have been paid, so this payment can't be used again
    await run(db, "UPDATE seller_payments SET status = 'unknown' WHERE nonce = ?", [nonce]);
    return { status: 502, body: { error: "The payment result is unknown. Check your wallet before you pay again." } };
  }
  if (!s.success) {
    await run(db, "UPDATE seller_payments SET status = 'failed' WHERE nonce = ?", [nonce]);
    return ask402("The payment didn't settle");
  }
  await run(db, "UPDATE seller_payments SET status = 'settled', tx = ? WHERE nonce = ?", [s.transaction ?? null, nonce]);
  return { status: 200, body: { ...result(q, got), paid: true, selfVerified: !!human, transaction: s.transaction ?? null }, headers: { "PAYMENT-RESPONSE": b64(s) } };
}

const noData = (): Answer => ({ status: 409, body: { error: "No fresh fares for this route and date right now. Nothing was charged and no free check was used." }, headers: { "Retry-After": "900" } });
function result(q: { from: string; to: string; date: string }, got: { analysis: Analysis; at: string; fresh: boolean }) {
  return {
    route: `${q.from}-${q.to}`,
    date: q.date,
    checkedAt: got.at,
    fresh: got.fresh,
    ...got.analysis,
    credit: CREDIT,
    note: "pick = the lowest total of all fares compared. total = fare + bags + seats where the source gives them. feesKnown: false means bags and seats may cost extra.",
  };
}

async function getFares(db: DB, ports: Ports, q: { from: string; to: string; date: string }, now: number) {
  const hit = await getCache(db, q, now);
  if (hit) return { ...hit, fresh: false };
  const day = dayOf(now);
  // reserved BEFORE buying: many callers at once can never pass the owner's cap
  if (!(await take(db, "seller_upstream", "owner", day, await upstreamCap(db)))) return null;
  const fares = await ports.upstream(q).catch(() => undefined);
  if (fares === null) await giveBack(db, "seller_upstream", "owner", day); // nothing was bought
  if (!fares?.length) return null;
  const analysis = await putCache(db, q, fares, now);
  return analysis ? { analysis, at: new Date(now).toISOString(), fresh: true } : null;
}

export const recentSales = (db: DB) => all<{ tx: string | null; at: string }>(db, "SELECT tx, at FROM seller_payments WHERE status = 'settled' AND tx IS NOT NULL ORDER BY at DESC LIMIT 5");
