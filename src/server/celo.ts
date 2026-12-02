import "server-only";
import { CELO_RPC_DEFAULT, TOKENS } from "@/lib/celo";

/**
 * Read-only balance lookup on Celo mainnet (public ERC-20 balanceOf via eth_call).
 * Free, sends no transaction, needs no key. Cached for 60 s per address.
 */
export type Balances = { USDT: number; USDC: number; USAT: number; total: number; at: string } | null;
const cache = new Map<string, { at: number; v: Balances }>();

async function balanceOf(rpc: string, token: string, owner: string): Promise<number> {
  const data = "0x70a08231" + owner.toLowerCase().replace(/^0x/, "").padStart(64, "0");
  const res = await fetch(rpc, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: token, data }, "latest"] }),
    signal: AbortSignal.timeout(3000),
    cache: "no-store",
  });
  const j = (await res.json()) as { result?: string; error?: unknown };
  if (!j.result) throw new Error("rpc error");
  return Number(BigInt(j.result)) / 1e6; // all three tokens use 6 decimals
}

export async function walletBalances(address: string | null): Promise<Balances> {
  if (!address || !/^0x[0-9a-fA-F]{40}$/.test(address)) return null;
  const hit = cache.get(address);
  if (hit && Date.now() - hit.at < 60_000) return hit.v;
  const rpc = process.env.CELO_RPC_URL || CELO_RPC_DEFAULT;
  try {
    const [USDT, USDC, USAT] = await Promise.all([
      balanceOf(rpc, TOKENS.USDT.address, address),
      balanceOf(rpc, TOKENS.USDC.address, address),
      balanceOf(rpc, TOKENS.USAT.address, address),
    ]);
    const v = { USDT, USDC, USAT, total: USDT + USDC + USAT, at: new Date().toISOString() };
    cache.set(address, { at: Date.now(), v });
    return v;
  } catch {
    return null;
  }
}
