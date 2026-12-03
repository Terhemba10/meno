import "server-only";
import { CELO_RPC_DEFAULT } from "@/lib/celo";
import { CNGN, USDT, WALLET } from "./payout";

/** Meno's payments wallet, read only: balances from Celo, history from Celo's public Blockscout. No key is used. */
export type PayBalances = { usdt: bigint; cngn: bigint; celo: bigint };
export type Move = { hash: string; at: string; kind: "in" | "swap" | "sent"; usdt: bigint; cngn: bigint; party: string | null };

let held: { at: number; v: PayBalances } | null = null;
async function rpc(method: string, params: unknown[]): Promise<bigint> {
  const r = await fetch(process.env.CELO_RPC_URL || CELO_RPC_DEFAULT, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(4000), cache: "no-store",
  });
  const j = (await r.json()) as { result?: string };
  if (!j.result || !/^0x[0-9a-f]+$/i.test(j.result)) throw new Error("rpc");
  return BigInt(j.result);
}
/** Null when Celo didn't answer: never shown as 0. */
export async function payBalances(now = Date.now()): Promise<PayBalances | null> {
  if (held && now - held.at < 15_000) return held.v;
  const of = (t: string) => rpc("eth_call", [{ to: t, data: "0x70a08231" + WALLET.slice(2).toLowerCase().padStart(64, "0") }, "latest"]);
  try {
    const [usdt, cngn, celo] = await Promise.all([of(USDT), of(CNGN), rpc("eth_getBalance", [WALLET, "latest"])]);
    held = { at: now, v: { usdt, cngn, celo } };
    return held.v;
  } catch {
    return null;
  }
}
/** CELO has 18 decimals. Cut off, never rounded up. */
export const showCelo = (v: bigint) => `${(v / 10n ** 18n).toString()}.${(v % 10n ** 18n).toString().padStart(18, "0").slice(0, 2)}`;

type Item = { transaction_hash?: string; timestamp?: string; from?: { hash?: string }; to?: { hash?: string }; total?: { value?: string }; token?: { address_hash?: string; address?: string } };
/** Groups token moves by transaction. Only the real USD₮ and cNGN count, so fake tokens never show up. */
export function readMoves(items: Item[]): Move[] {
  const same = (a: string | undefined, b: string) => !!a && a.toLowerCase() === b.toLowerCase();
  const by = new Map<string, { at: string; uIn: bigint; uOut: bigint; cIn: bigint; cOut: bigint; from: string; to: string }>();
  for (const i of items) {
    const token = i.token?.address_hash ?? i.token?.address, isU = same(token, USDT), isC = same(token, CNGN);
    const h = i.transaction_hash, v = i.total?.value;
    if ((!isU && !isC) || !h || !/^0x[0-9a-f]{64}$/i.test(h) || !v || !/^\d{1,30}$/.test(v)) continue;
    const out = same(i.from?.hash, WALLET), inn = same(i.to?.hash, WALLET);
    if (out === inn) continue;
    const t = by.get(h) ?? { at: i.timestamp ?? "", uIn: 0n, uOut: 0n, cIn: 0n, cOut: 0n, from: "", to: "" };
    const n = BigInt(v);
    if (isU && inn) {
      t.uIn += n;
      t.from = i.from?.hash ?? "";
    }
    if (isU && out) t.uOut += n;
    if (isC && inn) t.cIn += n;
    if (isC && out) {
      t.cOut += n;
      t.to = i.to?.hash ?? "";
    }
    by.set(h, t);
  }
  const list: Move[] = [];
  for (const [hash, t] of by) {
    if (t.uOut > 0n && t.cIn > 0n) list.push({ hash, at: t.at, kind: "swap", usdt: t.uOut, cngn: t.cIn, party: null });
    else if (t.cOut > 0n) list.push({ hash, at: t.at, kind: "sent", usdt: 0n, cngn: t.cOut, party: t.to });
    else if (t.uIn > 0n) list.push({ hash, at: t.at, kind: "in", usdt: t.uIn, cngn: 0n, party: t.from });
  }
  return list.sort((a, b) => b.at.localeCompare(a.at));
}
let seen: { at: number; v: Move[] } | null = null;
/** Null when the history couldn't be read: never shown as "no history". */
export async function payHistory(now = Date.now()): Promise<Move[] | null> {
  if (seen && now - seen.at < 30_000) return seen.v;
  try {
    const r = await fetch(`https://celo.blockscout.com/api/v2/addresses/${WALLET}/token-transfers?type=ERC-20`, { signal: AbortSignal.timeout(6000), cache: "no-store" });
    const j = (await r.json()) as { items?: Item[] };
    if (!r.ok || !Array.isArray(j.items)) return null;
    seen = { at: now, v: readMoves(j.items) };
    return seen.v;
  } catch {
    return null;
  }
}
