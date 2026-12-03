import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fromDataSuffix } from "@celo/attribution-tags";
import { all, one, openMemory, run } from "@/server/db";
import { upsertUser, type UserRow } from "@/server/auth/sessions";
import { approvalById, decide } from "@/server/approvals";
import { addRecipient, advancePayout, approvePayout, cancelPayout, CNGN, parseAmount, payoutByToken, REACTOR, requestPayout, setDailyLimit, setPaymentsPaused, show, USDT, WALLET, type Payout, type PayoutPort, type Receipt } from "@/server/payout/payout";
import { livePayoutPort, readFirm, readPreview, tagged } from "@/server/payout/live";

const MUM = "0x74e934471c5f603592baa1283e6a030a978a4f17";
const RATE = 1440n;
/** A pretend chain and Textile. Nothing real is called. */
function fake(o: { firm?: { sell?: bigint; buy?: bigint; to?: string; late?: boolean } | null; usdt?: bigint; receipts?: Partial<Record<string, Receipt | null>>; crash?: string; stale?: number; unsynced?: boolean; swapFails?: boolean } = {}) {
  const sent: string[] = [], signed: string[] = [];
  let usdt = o.usdt ?? 100_000_000n, cngn = 0n, allow = 0n, n = 0, got = 0n;
  const mined = new Set<string>();
  const sign = (k: string) => { signed.push(k); n++; return { hash: ("0x" + k + n) as `0x${string}`, raw: "raw:0x" + k + n }; };
  const p: PayoutPort = {
    preview: async (k, a) => (k === "USDT" ? { sell: a, buy: a * RATE } : { sell: a / RATE, buy: a }),
    firm: async (k, a) => (o.firm === null ? null : { sell: o.firm?.sell ?? (k === "USDT" ? a : a / RATE), buy: o.firm?.buy ?? (k === "USDT" ? a * RATE : a), to: o.firm?.to ?? REACTOR, data: "0x01", expiresAt: Date.now() + (o.firm?.late ? 1000 : 60_000) }),
    // the first reads after the swap are old, like a slow Celo server
    balances: async () => ({ usdt, cngn: cngn > 0n && (o.stale ?? 0) > 0 ? (o.stale!--, 0n) : cngn, celo: 10n ** 18n }),
    synced: async () => !o.unsynced,
    allowance: async () => allow,
    signApprove: async (x) => { allow = x; return sign("approve"); },
    signSwap: async () => { if (o.swapFails) throw new Error("would revert"); return sign("swap"); },
    signSend: async (to, x) => { signed.push("to:" + to.toLowerCase() + ":" + x); return sign("send"); },
    broadcast: async (raw) => {
      sent.push(raw);
      if (o.crash && raw.includes(o.crash)) { const c = o.crash; o.crash = undefined; throw new Error("crash " + c); }
      if (mined.has(raw)) return;
      mined.add(raw);
      if (raw.includes("swap")) { const r = (await one<Payout>(dbRef.db, "SELECT * FROM payouts WHERE stage = 'swapping'"))!; got = BigInt(r.buy!); cngn += got; usdt -= BigInt(r.sell!); }
    },
    receipt: async (h) => { const k = Object.keys(o.receipts ?? {}).find((x) => h.includes(x)); if (k) return o.receipts![k] ?? null; return mined.has("raw:" + h) ? { status: "success", received: h.includes("swap") ? got : 0n } : null; },
    pause: async () => {},
  };
  return { p, sent, signed, distinct: (k: string) => new Set(sent.filter((x) => x.includes(k))).size };
}
const dbRef: { db: never } = { db: null as never };
async function setup(o: Parameters<typeof fake>[0] = {}) {
  const db = await openMemory();
  dbRef.db = db as never;
  const [u] = await upsertUser(db, "owner@example.com");
  const user = (await one<UserRow>(db, "SELECT * FROM users WHERE id = ?", [u.id]))!;
  expect(await addRecipient(db, user, { name: "Ada", address: MUM, note: "Mum" })).toBeNull();
  const rec = (await one<{ id: string }>(db, "SELECT id FROM payout_recipients"))!.id;
  const f = fake(o);
  const ask = (kind = "USDT", amount = "2") => requestPayout(db, f.p, user, { recipientId: rec, kind, amount });
  const row = () => one<Payout>(db, "SELECT * FROM payouts ORDER BY created_at DESC, id LIMIT 1");
  const yes = async () => {
    const a = (await one<{ id: string }>(db, "SELECT id FROM action_approvals WHERE status = 'pending'"))!;
    expect((await decide(db, user.id, a.id, "approve", "telegram")).state).toBe("approved");
    const id = (await approvalById(db, a.id))!.trip_id;
    expect(await approvePayout(db, user, id)).toBe("");
    return id;
  };
  const go = async (kind?: string, amount?: string) => { const r = await ask(kind, amount); expect(r.ok, r.message).toBe(true); return yes(); };
  return { db, user, rec, f, ask, row, yes, go };
}
beforeEach(() => { process.env.LIVE_PAYOUTS = "1"; process.env.OWNER_EMAIL = "owner@example.com"; });
afterEach(() => { delete process.env.LIVE_PAYOUTS; delete process.env.OWNER_EMAIL; });

describe("money and people", () => {
  it("whole-number amounts only", () => {
    expect(parseAmount("1.5")).toBe(1_500_000n);
    for (const x of ["", "-1", "1e3", "0x1", "1.1234567", "1,000", " 1"]) expect(parseAmount(x), x).toBeNull();
    expect(show(1_234_567_890n)).toBe("1,234.56");
    expect(show(5n)).toBe("0.00");
  });
  it("refuses bad wallets, token contracts and Meno's own wallet", async () => {
    const { db, user } = await setup();
    for (const address of ["0x123", "0x" + "0".repeat(40), USDT, CNGN, REACTOR, WALLET, "hello"]) expect(await addRecipient(db, user, { name: "X", address, note: "" }), address).toBeTruthy();
  });
});

describe("a payment", () => {
  it("USD₮: approve exactly, swap once, send exactly what arrived", async () => {
    const { db, f, go, row } = await setup();
    const id = await go("USDT", "2");
    expect((await advancePayout(db, f.p, id))!.stage).toBe("done");
    expect(f.signed).toEqual(["approve", "swap", "to:" + MUM + ":" + 2_000_000n * RATE, "send"]);
    expect((await row())!).toMatchObject({ sell: "2000000", buy: String(2_000_000n * RATE), raw: null });
    expect((await all(db, "SELECT id FROM activity WHERE tx_hash IS NOT NULL")).length).toBe(3);
    expect(await payoutByToken(db, (await row())!.token)).toBeTruthy();
    expect(await payoutByToken(db, "x")).toBeNull();
  });
  it("naira: the person gets exactly the naira you typed", async () => {
    const { db, f, go } = await setup();
    const id = await go("NGN", "2880");
    expect((await advancePayout(db, f.p, id))!.stage).toBe("done");
    expect(f.signed).toContain("to:" + MUM + ":2880000000");
  });
  it("an old balance right after the swap: waits, reads again, then pays once", async () => {
    const { db, f, go } = await setup({ stale: 5 });
    expect((await advancePayout(db, f.p, await go()))!.stage).toBe("done");
    expect(f.distinct("swap")).toBe(1);
    expect(f.signed.filter((x) => x === "send")).toHaveLength(1);
    expect(f.signed).toContain("to:" + MUM + ":" + 2_000_000n * RATE);
  });
  it("a balance that stays too low: asks for eyes, never swaps again", async () => {
    const { db, f, go } = await setup({ stale: 100_000 });
    const id = await go();
    expect((await advancePayout(db, f.p, id))!.stage).toBe("swapped");
    await run(db, "UPDATE payouts SET updated_at = '2026-01-01T00:00:00.000Z'");
    expect((await advancePayout(db, f.p, id))!.stage).toBe("check");
    expect(f.distinct("swap")).toBe(1);
    expect(f.distinct("send")).toBe(0);
  });
  it("a server that hasn't caught up: signs nothing more yet", async () => {
    const { db, f, go } = await setup({ unsynced: true });
    expect((await advancePayout(db, f.p, await go()))!.stage).toBe("ready");
    expect(f.signed).toEqual(["approve"]);
  });
  it.each(["approve", "swap", "send"])("a crash while sending the %s transaction never pays twice", async (k) => {
    const { db, f, go } = await setup({ crash: k });
    const id = await go();
    expect((await advancePayout(db, f.p, id))!.stage).toBe("done");
    for (const x of ["approve", "swap", "send"]) expect(f.distinct(x)).toBe(1);
  });
  it("six tabs at once: one swap and one transfer", async () => {
    const { db, f, go } = await setup();
    const id = await go();
    await Promise.all(Array.from({ length: 6 }, () => advancePayout(db, f.p, id)));
    expect((await advancePayout(db, f.p, id))!.stage).toBe("done");
    for (const x of ["swap", "send"]) expect(f.distinct(x)).toBe(1);
  });
});

describe("asking and limits", () => {
  it("nothing moves before the yes; decline and cancel move nothing", async () => {
    const { db, user, f, ask, row } = await setup();
    await ask();
    await advancePayout(db, f.p, (await row())!.id);
    expect(f.signed).toEqual([]);
    const a = (await one<{ id: string }>(db, "SELECT id FROM action_approvals"))!;
    await decide(db, user.id, a.id, "decline", "telegram");
    expect((await row())!.stage).toBe("declined");
    const b = await setup();
    await b.ask();
    expect(await cancelPayout(b.db, "other", (await b.row())!.id)).toBe(false);
    expect(await cancelPayout(b.db, b.user.id, (await b.row())!.id)).toBe(true);
    expect(await approvePayout(b.db, b.user, (await b.row())!.id)).toMatch(/already used/);
  });
  it("only the owner, only 1 USD₮ or more, only the owner's own people", async () => {
    const { db, user, f, rec, ask } = await setup();
    expect((await ask("USDT", "0.5")).message).toMatch(/smallest/);
    const [o] = await upsertUser(db, "judge@example.com");
    const other = (await one<UserRow>(db, "SELECT * FROM users WHERE id = ?", [o.id]))!;
    expect((await requestPayout(db, f.p, other, { recipientId: rec, kind: "USDT", amount: "2" })).message).toMatch(/owner/);
    expect((await requestPayout(db, f.p, { ...user, id: "x" } as UserRow, { recipientId: rec, kind: "USDT", amount: "2" })).message).toMatch(/who to pay/);
  });
  it("10 USD₮ a day: checked when asking and again at the yes", async () => {
    const { db, user, f, ask, go, row } = await setup();
    expect((await ask("USDT", "10.01")).message).toMatch(/daily limit/);
    await advancePayout(db, f.p, await go("USDT", "6"));
    expect((await ask("USDT", "5")).message).toMatch(/daily limit/);
    expect((await ask("USDT", "4")).ok).toBe(true);
    await setDailyLimit(db, 7);
    expect(await approvePayout(db, user, (await row())!.id)).toMatch(/daily limit/);
    for (const n of [-1, 51, 1.5, NaN]) expect(await setDailyLimit(db, n)).toBe(false);
  });
  it("one payment at a time, also with two clicks", async () => {
    const { ask } = await setup();
    const r = await Promise.all([ask(), ask()]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
  });
  it("switched off: nothing starts, and the live wallet refuses to sign", async () => {
    const { db, user, f, ask, row } = await setup();
    await ask();
    delete process.env.LIVE_PAYOUTS;
    expect(await approvePayout(db, user, (await row())!.id)).toMatch(/switched off/);
    expect(f.signed).toEqual([]);
    const live = livePayoutPort();
    await expect(live.firm("USDT", 1n)).rejects.toThrow(/switched off/);
    await expect(live.signSend(MUM, 1n)).rejects.toThrow(/switched off/);
  });
  it("switched off or paused after the yes, before the swap: stops", async () => {
    for (const how of ["off", "pause"]) {
      const { db, f, go } = await setup();
      const id = await go();
      if (how === "off") delete process.env.LIVE_PAYOUTS; else await run(db, "UPDATE users SET paused = 1");
      expect((await advancePayout(db, f.p, id))!.stage).toBe("stopped");
      expect(f.signed).toEqual([]);
      process.env.LIVE_PAYOUTS = "1";
    }
  });
});

describe("the Pause payments button", () => {
  it("paused: can't ask, and an old approval can't start; resumed: works again", async () => {
    const { db, user, f, ask, row } = await setup();
    await ask();
    await setPaymentsPaused(db, true);
    expect(await approvePayout(db, user, (await row())!.id)).toMatch(/paused/);
    expect((await ask()).message).toMatch(/paused/);
    expect(f.signed).toEqual([]);
    await setPaymentsPaused(db, false);
    expect((await ask()).ok).toBe(true);
  });
  it("paused after the yes, also while the price is being asked: no swap", async () => {
    const a = await setup();
    const id = await a.go();
    await setPaymentsPaused(a.db, true);
    expect((await advancePayout(a.db, a.f.p, id))!.stage).toBe("stopped");
    expect(a.f.signed).toEqual([]);
    const b = await setup();
    const firm = b.f.p.firm;
    b.f.p.firm = async (k, n) => { await setPaymentsPaused(b.db, true); return firm(k, n); };
    expect((await advancePayout(b.db, b.f.p, await b.go()))!.stage).toBe("stopped");
    expect(b.f.distinct("swap")).toBe(0);
  });
  it("paused after the swap: the naira still reaches the person, once", async () => {
    const { db, f, go } = await setup();
    const send = f.p.signSwap;
    f.p.signSwap = async (t, d) => { const s = await send(t, d); await setPaymentsPaused(db, true); return s; };
    expect((await advancePayout(db, f.p, await go()))!.stage).toBe("done");
    expect(f.distinct("send")).toBe(1);
  });
});

describe("stops safely", () => {
  it.each([
    ["not enough USD₮", { usdt: 1n }],
    ["a worse price", { firm: { buy: 1n } }],
    ["a higher cost", { firm: { sell: 99_000_000n } }],
    ["another contract", { firm: { to: "0x0000000000000000000000000000000000000009" } }],
    ["the swap would fail", { swapFails: true }],
  ])("%s: no swap", async (_n, o) => {
    const { db, f, go } = await setup(o as never);
    expect((await advancePayout(db, f.p, await go()))!.stage).toBe("stopped");
    expect(f.distinct("swap")).toBe(0);
  });
  it("no price, or a quote about to end: waits and signs no swap", async () => {
    for (const o of [{ firm: null }, { firm: { late: true } }]) {
      const { db, f, go } = await setup(o);
      expect((await advancePayout(db, f.p, await go()))!.stage).toBe("ready");
      expect(f.distinct("swap")).toBe(0);
    }
  });
  it("the swap fails on Celo: nothing is sent to the person, and the limit is not given back", async () => {
    const { db, f, go, ask } = await setup({ receipts: { swap: { status: "reverted", received: 0n } } });
    expect((await advancePayout(db, f.p, await go("USDT", "6")))!.stage).toBe("stopped");
    expect(f.distinct("send")).toBe(0);
    expect((await ask("USDT", "6")).message).toMatch(/daily limit/);
  });
  it("too little cNGN arrived, or the transfer failed: stops and asks for eyes", async () => {
    const a = await setup({ receipts: { swap: { status: "success", received: 5n } } });
    expect((await advancePayout(a.db, a.f.p, await a.go()))!.stage).toBe("check");
    expect(a.f.distinct("send")).toBe(0);
    const b = await setup({ receipts: { send: { status: "reverted", received: 0n } } });
    expect((await advancePayout(b.db, b.f.p, await b.go()))!.stage).toBe("check");
    expect(b.f.distinct("send")).toBe(1);
  });
  it("a swap that never shows up is never swapped again", async () => {
    const { db, f, go } = await setup({ receipts: { swap: null } });
    const id = await go();
    expect((await advancePayout(db, f.p, id))!.stage).toBe("swapping");
    await run(db, "UPDATE payouts SET updated_at = '2026-01-01T00:00:00.000Z'");
    expect((await advancePayout(db, f.p, id))!.stage).toBe("check");
    expect(f.distinct("swap")).toBe(1);
  });
});

describe("Textile answers and the tag", () => {
  const good = () => ({ status: "quoted", quote: { takerPays: "2000000", buyAmount: "2881406464", expiresAt: new Date(Date.now() + 60_000).toISOString(), reactor: REACTOR, taker: WALLET }, transactions: { swap: { to: REACTOR, data: "0xabcd", value: "0", chainId: 42220 } } });
  it("reads the real preview shape", () => {
    expect(readPreview({ status: "preview", takerPays: "2000000", buyAmount: "2881406464" })).toEqual({ sell: 2_000_000n, buy: 2_881_406_464n });
    expect(readPreview({ status: "no_quote" })).toBeNull();
  });
  it("accepts only a Celo swap on the known contract for Meno's wallet", () => {
    expect(readFirm(good())).toMatchObject({ sell: 2_000_000n, to: REACTOR });
    const bad: ((g: ReturnType<typeof good>) => void)[] = [(g) => (g.transactions.swap.to = MUM as never), (g) => (g.quote.reactor = MUM as never), (g) => (g.quote.taker = MUM as never), (g) => (g.transactions.swap.chainId = 56), (g) => (g.transactions.swap.value = "1"), (g) => (g.transactions.swap.data = "0xabc"), (g) => (g.quote.takerPays = "-1"), (g) => (g.status = "no_quote"), (g) => (g.quote.expiresAt = "soon")];
    for (const b of bad) { const g = good(); b(g); expect(readFirm(g), String(b)).toBeNull(); }
  });
  it("every transaction ends with Meno's tag", () => {
    const t = tagged("0xabcd");
    expect(t.startsWith("0xabcd")).toBe(true);
    expect(JSON.stringify(fromDataSuffix(t))).toContain("celo_3b809d9d0629");
  });
});
