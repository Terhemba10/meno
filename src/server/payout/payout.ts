import "server-only";
import { randomBytes } from "node:crypto";
import { getAddress, isAddress, zeroAddress } from "viem";
import { MENO_AGENT_WALLET, TOKENS } from "@/lib/celo";
import { all, newId, nowIso, one, run, type DB } from "../db";
import type { UserRow } from "../auth/sessions";
import { APPROVAL_TTL_MS, askApproval } from "../approvals";
import { logAndNotify } from "../events";
import { activityStmt } from "../repo";

/**
 * "Pay in Nigeria": the owner pays someone in cNGN. Textile FX turns USD₮ into cNGN, then Meno sends the cNGN.
 * Celo mainnet only, from Meno's own registered wallet, every transaction tagged.
 *   asked → approved → approving → ready → swapping → swapped → sending → done
 * Each transaction is signed and SAVED before it is sent, and only the saved one is ever sent.
 * So a crash, a second tab or a second server can never pay twice.
 */
export const USDT = TOKENS.USDT.address as `0x${string}`;
export const CNGN = "0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f" as const;
export const REACTOR = "0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3" as const;
export const WALLET = MENO_AGENT_WALLET as `0x${string}`;
export const MIN_USDT = 1_000_000n;
export const DEFAULT_LIMIT = 10;
export const MAX_LIMIT = 50;
/** the price may move this much between your yes and the swap (1%) */
export const SLIP_BPS = 100n;

export const payoutsOn = () => process.env.LIVE_PAYOUTS === "1";
/** The owner's own Pause button. Paused: no new payment, and one that hasn't swapped yet stops. */
export const paymentsPaused = async (db: DB) => (await one<{ value: string }>(db, "SELECT value FROM app_kv WHERE key = 'payout:paused'"))?.value === "1";
export const setPaymentsPaused = (db: DB, on: boolean) =>
  run(db, "INSERT INTO app_kv (key, value, updated_at) VALUES ('payout:paused', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at", [on ? "1" : "0", nowIso()]);
export const isOwner = (u: Pick<UserRow, "email">) => !!process.env.OWNER_EMAIL && u.email === process.env.OWNER_EMAIL.trim().toLowerCase();

export type Stage = "asked" | "approved" | "approving" | "ready" | "swapping" | "swapped" | "sending" | "done" | "declined" | "stopped" | "check";
export const RUNNING: Stage[] = ["approved", "approving", "ready", "swapping", "swapped", "sending"];
export type Payout = {
  id: string; user_id: string; recipient_id: string; name: string; address: string; note: string; kind: "USDT" | "NGN";
  max_sell: string; min_buy: string; sell: string | null; buy: string | null; stage: Stage; detail: string; token: string;
  raw: string | null; approve_tx: string | null; swap_tx: string | null; send_tx: string | null; v: number;
  approved_at: string | null; created_at: string; updated_at: string;
};
export type Recipient = { id: string; user_id: string; name: string; address: string; note: string };

/* ---------------- money: whole numbers only ---------------- */
export function parseAmount(text: string): bigint | null {
  if (!/^\d{1,9}(\.\d{1,6})?$/.test(text)) return null;
  const [w, f = ""] = text.split(".");
  return BigInt(w + f.padEnd(6, "0"));
}
export function show(v: bigint | string, places = 2): string {
  const s = BigInt(v).toString().padStart(7, "0");
  return `${s.slice(0, -6).replace(/\B(?=(\d{3})+$)/g, ",")}.${s.slice(-6).slice(0, places)}`;
}
const up = (a: bigint, b: bigint) => (a + b - 1n) / b;

/* ---------------- ports (replaced in tests) ---------------- */
export type Quote = { sell: bigint; buy: bigint };
export type Firm = Quote & { to: string; data: `0x${string}`; expiresAt: number; done?: (hash: string) => Promise<void> };
export type Receipt = { status: "success" | "reverted"; received: bigint };
export interface PayoutPort {
  preview(kind: "USDT" | "NGN", amount: bigint): Promise<Quote | null>;
  /** a firm quote for Meno's wallet; asks makers, moves nothing */
  firm(kind: "USDT" | "NGN", amount: bigint): Promise<Firm | null>;
  balances(): Promise<{ usdt: bigint; cngn: bigint; celo: bigint }>;
  allowance(): Promise<bigint>;
  signApprove(amount: bigint): Promise<Signed>;
  signSwap(to: string, data: `0x${string}`): Promise<Signed>;
  signSend(to: string, amount: bigint): Promise<Signed>;
  broadcast(raw: string): Promise<void>;
  /** null while it isn't mined */
  receipt(hash: string): Promise<Receipt | null>;
  /** true once the server Meno reads from has caught up with this mined transaction */
  synced(hash: string): Promise<boolean>;
  pause(ms: number): Promise<void>;
}
export type Signed = { hash: `0x${string}`; raw: string };

/* ---------------- recipients ---------------- */
export async function addRecipient(db: DB, user: UserRow, r: { name: string; address: string; note: string }): Promise<string | null> {
  const name = r.name.trim(), note = r.note.trim();
  if (!name || name.length > 60 || note.length > 60) return "Enter a name and a note of up to 60 letters.";
  if (!isAddress(r.address.trim()) || getAddress(r.address.trim()) === zeroAddress) return "Enter a full Celo wallet address, starting with 0x.";
  const a = getAddress(r.address.trim());
  if ([USDT, CNGN, REACTOR, WALLET].some((x) => x.toLowerCase() === a.toLowerCase())) return "That isn't a person's wallet.";
  if (((await one<{ n: number }>(db, "SELECT COUNT(*) AS n FROM payout_recipients WHERE user_id = ?", [user.id]))?.n ?? 0) >= 50) return "You have 50 people saved. Remove one first.";
  await run(db, "INSERT INTO payout_recipients (id, user_id, name, address, note, created_at) VALUES (?, ?, ?, ?, ?, ?)", [newId("pr_"), user.id, name, a, note, nowIso()]);
  return null;
}
export const listRecipients = (db: DB, userId: string) => all<Recipient>(db, "SELECT * FROM payout_recipients WHERE user_id = ? ORDER BY name", [userId]);
export const removeRecipient = (db: DB, userId: string, id: string) => run(db, "DELETE FROM payout_recipients WHERE id = ? AND user_id = ?", [id, userId]);

/* ---------------- daily limit ---------------- */
export async function dailyLimit(db: DB) {
  const n = Number((await one<{ value: string }>(db, "SELECT value FROM app_kv WHERE key = 'payout:limit'"))?.value ?? DEFAULT_LIMIT);
  return Number.isFinite(n) && n >= 0 && n <= MAX_LIMIT ? n : DEFAULT_LIMIT;
}
export async function setDailyLimit(db: DB, n: number) {
  if (!Number.isInteger(n) || n < 0 || n > MAX_LIMIT) return false;
  await run(db, "INSERT INTO app_kv (key, value, updated_at) VALUES ('payout:limit', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at", [String(n), nowIso()]);
  return true;
}
const day = () => nowIso().slice(0, 10);
export async function usedToday(db: DB, userId: string) {
  // anything that was approved today counts, unless it stopped before a swap was signed
  const r = await one<{ s: number | null }>(db, "SELECT SUM(CAST(max_sell AS INTEGER)) AS s FROM payouts WHERE user_id = ? AND approved_at >= ? AND NOT (stage = 'stopped' AND swap_tx IS NULL)", [userId, day()]);
  return BigInt(r?.s ?? 0);
}

/* ---------------- asking ---------------- */
export async function requestPayout(db: DB, port: PayoutPort, user: UserRow, f: { recipientId: string; kind: string; amount: string }): Promise<{ ok: boolean; message: string }> {
  const no = (message: string) => ({ ok: false, message });
  if (!isOwner(user)) return no("Only the owner can send for now.");
  if (user.paused) return no("Meno is paused. Resume it first.");
  if (await paymentsPaused(db)) return no("Payments are paused. Resume them first.");
  if (f.kind !== "USDT" && f.kind !== "NGN") return no("Choose USD₮ or naira.");
  const amount = parseAmount(f.amount.trim());
  if (!amount) return no("Enter an amount, like 2 or 2000.");
  const to = await one<Recipient>(db, "SELECT * FROM payout_recipients WHERE id = ? AND user_id = ?", [f.recipientId, user.id]);
  if (!to) return no("Choose who to pay.");
  await run(db, "UPDATE payouts SET stage = 'stopped', detail = 'Not answered in time.', v = v + 1 WHERE user_id = ? AND stage = 'asked' AND created_at < ?", [user.id, new Date(Date.now() - APPROVAL_TTL_MS).toISOString()]);
  const q = await port.preview(f.kind, amount).catch(() => null);
  if (!q) return no("No price right now. Try a smaller amount, or try again in a minute.");
  // you approve the most that can leave the wallet and the least the person gets
  const maxSell = f.kind === "USDT" ? amount : up(q.sell * (10_000n + SLIP_BPS), 10_000n);
  const minBuy = f.kind === "NGN" ? amount : (q.buy * (10_000n - SLIP_BPS)) / 10_000n;
  if (maxSell < MIN_USDT || q.sell < MIN_USDT) return no("The smallest payment is 1 USD₮.");
  const limit = BigInt(await dailyLimit(db)) * 1_000_000n;
  if ((await usedToday(db, user.id)) + maxSell > limit) return no(`That is over your daily limit of ${show(limit)} USD₮.`);
  const id = newId("po_");
  const r = await run(
    db,
    `INSERT INTO payouts (id, user_id, recipient_id, name, address, note, kind, max_sell, min_buy, stage, detail, token, v, created_at, updated_at)
     SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, 'asked', '', ?, 0, ?, ? WHERE NOT EXISTS (SELECT 1 FROM payouts WHERE stage IN ('asked','approved','approving','ready','swapping','swapped','sending','check'))`,
    [id, user.id, to.id, to.name, to.address, to.note, f.kind, String(maxSell), String(minBuy), randomBytes(24).toString("base64url"), nowIso(), nowIso()],
  );
  if (r.changes !== 1) return no("Another payment is still open. Finish it first.");
  await askApproval(db, user.id, {
    kind: "payout", tripId: id, title: `Pay ${to.name} about ₦${show(q.buy)}?`,
    body: `Costs up to ${show(maxSell)} USD₮. ${to.name} gets at least ₦${show(minBuy)} (cNGN) at ${to.address}. This can't be undone.`,
    payload: { payoutId: id },
  });
  await (await import("../dispatch")).dispatch(db, { userId: user.id, limit: 5 }).catch(() => {});
  return { ok: true, message: "Meno asked you on Telegram and on Approvals." };
}

/** After your yes. The limit and the one-at-a-time rule are checked again, in one step. */
export async function approvePayout(db: DB, user: UserRow, id: string): Promise<string> {
  const p = await one<Payout>(db, "SELECT * FROM payouts WHERE id = ? AND user_id = ? AND stage = 'asked'", [id, user.id]);
  if (!p) return "That approval was already used.";
  const stop = async (why: string) => {
    await run(db, "UPDATE payouts SET stage = 'stopped', detail = ?, v = v + 1, updated_at = ? WHERE id = ? AND stage = 'asked'", [why, nowIso(), id]);
    return why;
  };
  if (!payoutsOn()) return stop("Real payments are switched off.");
  if (await paymentsPaused(db)) return stop("Payments are paused.");
  if (!isOwner(user) || user.paused) return stop(user.paused ? "Meno is paused." : "Only the owner can send for now.");
  const limit = (await dailyLimit(db)) * 1_000_000;
  const r = await run(
    db,
    `UPDATE payouts SET stage = 'approved', detail = '', approved_at = ?, v = v + 1, updated_at = ? WHERE id = ? AND stage = 'asked'
     AND CAST(max_sell AS INTEGER) + COALESCE((SELECT SUM(CAST(max_sell AS INTEGER)) FROM payouts WHERE user_id = ? AND approved_at >= ? AND NOT (stage = 'stopped' AND swap_tx IS NULL)), 0) <= ?`,
    [nowIso(), nowIso(), id, user.id, day(), limit],
  );
  return r.changes === 1 ? "" : stop("That is over your daily limit now.");
}

/* ---------------- moving forward ---------------- */
const get = (db: DB, id: string) => one<Payout>(db, "SELECT * FROM payouts WHERE id = ?", [id]);
type Set = Partial<Pick<Payout, "detail" | "raw" | "approve_tx" | "swap_tx" | "send_tx" | "sell" | "buy">>;
/** True for exactly one caller. */
async function move(db: DB, p: Payout, stage: Stage, set: Set = {}) {
  const k = Object.keys(set) as (keyof Set)[];
  const r = await run(db, `UPDATE payouts SET stage = ?, v = v + 1, updated_at = ?${k.map((x) => `, ${x} = ?`).join("")} WHERE id = ? AND v = ?`, [stage, nowIso(), ...k.map((x) => set[x] ?? null), p.id, p.v]);
  return r.changes === 1;
}
const scan = (h: string) => `https://celoscan.io/tx/${h}`;
async function log(db: DB, p: Payout, title: string, detail: string, tx: string | null) {
  await db.execute(activityStmt(p.user_id, { kind: "agent_log", title, detail, tone: "watch", txHash: tx }));
}
async function stop(db: DB, p: Payout, why: string, stage: "stopped" | "check" = "stopped") {
  if (!(await move(db, p, stage, { detail: why }))) return;
  await logAndNotify(db, p.user_id, { kind: "agent_note", title: stage === "check" ? "Payment needs your eyes" : "Payment stopped", detail: `${p.name}. ${why}`, tone: "bad" }, { title: stage === "check" ? "Payment needs your eyes" : "Payment stopped", body: `${p.name}. ${why}` });
}

/** Does the next safe steps. Safe to call at any time, from anywhere, as often as needed. */
export async function advancePayout(db: DB, port: PayoutPort, id: string, budgetMs = 45_000): Promise<Payout | null> {
  const until = Date.now() + budgetMs;
  for (let i = 0; i < 40 && Date.now() < until; i++) {
    const p = await get(db, id);
    if (!p || !RUNNING.includes(p.stage)) return p;
    if (!(await step(db, port, p))) await port.pause(2_000);
  }
  return get(db, id);
}

/** Returns true when something moved, false when it is waiting for the chain. */
async function step(db: DB, port: PayoutPort, p: Payout): Promise<boolean> {
  const user = (await one<UserRow>(db, "SELECT * FROM users WHERE id = ?", [p.user_id]))!;
  const cap = BigInt(p.max_sell), min = BigInt(p.min_buy);
  // before the swap is signed, the switch, pause and limit can still stop everything
  if (["approved", "approving", "ready"].includes(p.stage) && (!payoutsOn() || user.paused || !isOwner(user) || (await paymentsPaused(db)))) {
    await stop(db, p, payoutsOn() ? "Payments were paused. Nothing was swapped." : "Real payments were switched off. Nothing was swapped.");
    return true;
  }

  if (p.stage === "approved") {
    const b = await port.balances();
    if (b.usdt < cap) return void (await stop(db, p, `Meno's wallet has ${show(b.usdt)} USD₮ and needs ${show(cap)}. Nothing was sent.`)), true;
    if (b.celo < 10n ** 17n) return void (await stop(db, p, "Meno's wallet needs a little CELO for fees. Nothing was sent.")), true;
    if ((await port.allowance()) === cap) return move(db, p, "ready");
    const s = await port.signApprove(cap);
    if (await move(db, p, "approving", { raw: s.raw, approve_tx: s.hash })) await port.broadcast(s.raw).catch(() => {});
    return true;
  }

  if (p.stage === "approving") {
    const r = await port.receipt(p.approve_tx!);
    if (!r) return void (await port.broadcast(p.raw!).catch(() => {})), false;
    if (r.status !== "success") return void (await stop(db, p, "The approval failed on Celo. Nothing was swapped.")), true;
    if (await move(db, p, "ready", { raw: null })) await log(db, p, "USD₮ approved for the swap", `Exactly ${show(cap)} USD₮, only for Textile's contract.`, p.approve_tx);
    return true;
  }

  if (p.stage === "ready") {
    if (p.approve_tx && !(await port.synced(p.approve_tx).catch(() => false))) return false;
    const q = await port.firm(p.kind, p.kind === "USDT" ? cap : min).catch(() => null);
    if (!q) {
      if (Date.now() - Date.parse(p.updated_at) > 10 * 60_000) return void (await stop(db, p, "Textile had no price. Nothing was swapped.")), true;
      return false;
    }
    if (q.to.toLowerCase() !== REACTOR.toLowerCase()) return void (await stop(db, p, "Textile named another contract. Nothing was swapped.")), true;
    if (q.sell > cap || q.buy < min) return void (await stop(db, p, "The price got worse than you approved. Nothing was swapped.")), true;
    if (Date.now() > q.expiresAt - 8_000) return false;
    // asking for the price takes a moment: look at Pause once more, right before signing
    if (!payoutsOn() || (await paymentsPaused(db))) return void (await stop(db, p, "Payments were paused. Nothing was swapped.")), true;
    const s = await port.signSwap(q.to, q.data).catch(() => null);
    if (!s) return void (await stop(db, p, "The swap would fail, so Meno didn't send it.")), true;
    // saved first: only this one swap can ever be sent for this payment
    if (await move(db, p, "swapping", { raw: s.raw, swap_tx: s.hash, sell: String(q.sell), buy: String(q.buy) })) {
      await port.broadcast(s.raw).catch(() => {});
      await q.done?.(s.hash).catch(() => {});
    }
    return true;
  }

  if (p.stage === "swapping") {
    const r = await port.receipt(p.swap_tx!);
    if (!r) {
      if (Date.now() - Date.parse(p.updated_at) < 90_000) await port.broadcast(p.raw!).catch(() => {});
      else if (Date.now() - Date.parse(p.updated_at) > 10 * 60_000) return void (await stop(db, p, "The swap isn't on Celo yet. Meno won't swap again. Look at the link in Activity.", "check")), true;
      return false;
    }
    if (r.status !== "success") return void (await stop(db, p, "The swap failed on Celo. No USD₮ was spent, only the network fee.")), true;
    if (r.received < min) return void (await stop(db, p, `The swap gave only ₦${show(r.received)}. It is still in Meno's wallet.`, "check")), true;
    if (await move(db, p, "swapped", { raw: null, buy: String(r.received) })) await log(db, p, "Swapped on Textile FX", `${show(p.sell!)} USD₮ → ${show(r.received)} cNGN.`, p.swap_tx);
    return true;
  }

  if (p.stage === "swapped") {
    // Celo's servers can be a few blocks behind: an old balance is not an answer, so wait and read again
    const late = Date.now() - Date.parse(p.updated_at) > 10 * 60_000;
    if (!(await port.synced(p.swap_tx!).catch(() => false)) && !late) return false;
    const b = await port.balances().catch(() => null);
    if (!b || (b.cngn < BigInt(p.buy!) && !late)) return false;
    if (b.cngn < BigInt(p.buy!)) return void (await stop(db, p, "Meno's wallet doesn't hold the cNGN. Nothing was sent to the person.", "check")), true;
    const s = await port.signSend(p.address, BigInt(p.buy!)).catch(() => null);
    if (!s) {
      if (Date.now() - Date.parse(p.updated_at) > 10 * 60_000) return void (await stop(db, p, "The cNGN couldn't be sent. It is still in Meno's wallet.", "check")), true;
      return false;
    }
    if (await move(db, p, "sending", { raw: s.raw, send_tx: s.hash })) await port.broadcast(s.raw).catch(() => {});
    return true;
  }

  // sending
  const r = await port.receipt(p.send_tx!);
  if (!r) {
    if (Date.now() - Date.parse(p.updated_at) > 10 * 60_000) return void (await stop(db, p, "The transfer isn't on Celo yet. Meno won't send again. Look at the link in Activity.", "check")), true;
    return void (await port.broadcast(p.raw!).catch(() => {})), false;
  }
  if (r.status !== "success") return void (await stop(db, p, "The transfer failed. The cNGN is still in Meno's wallet.", "check")), true;
  if (await move(db, p, "done", { raw: null, detail: "Paid." }))
    await logAndNotify(
      db, p.user_id,
      { kind: "agent_note", title: `Paid ${p.name} ₦${show(p.buy!)}`, detail: `${show(p.sell!)} USD₮ → ${show(p.buy!)} cNGN. Swap: ${scan(p.swap_tx!)}`, tone: "ok", txHash: p.send_tx },
      { title: `Paid ${p.name} ₦${show(p.buy!)}`, body: `${show(p.sell!)} USD₮ became ${show(p.buy!)} cNGN, and it was sent.`, link: scan(p.send_tx!) },
    );
  return true;
}

export const listPayouts = (db: DB, userId: string) => all<Payout>(db, "SELECT * FROM payouts WHERE user_id = ? ORDER BY created_at DESC LIMIT 20", [userId]);
export const payoutByToken = (db: DB, token: string) => (/^[\w-]{32}$/.test(token) ? one<Payout>(db, "SELECT * FROM payouts WHERE token = ? AND stage = 'done'", [token]) : Promise.resolve(null));
export async function cancelPayout(db: DB, userId: string, id: string) {
  const r = await run(db, "UPDATE payouts SET stage = 'stopped', detail = 'You closed it.', v = v + 1, updated_at = ? WHERE id = ? AND user_id = ? AND stage = 'asked'", [nowIso(), id, userId]);
  if (r.changes === 1) await run(db, "UPDATE action_approvals SET status = 'declined', decided_at = ? WHERE user_id = ? AND kind = 'payout' AND trip_id = ? AND status = 'pending'", [nowIso(), userId, id]);
  return r.changes === 1;
}
