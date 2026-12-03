import { afterEach, describe, expect, it, vi } from "vitest";
import { CNGN, USDT, WALLET } from "@/server/payout/payout";
import { payBalances, payHistory, readMoves, showCelo } from "@/server/payout/wallet";

const h = (n: number) => "0x" + String(n).padStart(64, "0");
const A = "0xc50b3C0000000000000000000000000000000001", M = "0x35415f6a36dF75cb09d9A82fdbc33c396E15e71b";
const it_ = (tx: number, from: string, to: string, value: string, token: string, at = "2026-12-03T05:00:0" + tx) => ({ transaction_hash: h(tx), timestamp: at, from: { hash: from }, to: { hash: to }, total: { value }, token: { address_hash: token } });
afterEach(() => vi.unstubAllGlobals());

describe("history", () => {
  it("shows money in, a swap (with its fee) and a transfer, newest first", () => {
    const m = readMoves([
      it_(1, A, WALLET, "2000000", USDT),
      it_(2, WALLET, A, "399", USDT), it_(2, WALLET, A, "1999601", USDT), it_(2, A, WALLET, "2881398160", CNGN),
      it_(3, WALLET, M, "2881398160", CNGN),
    ]);
    expect(m.map((x) => x.kind)).toEqual(["sent", "swap", "in"]);
    expect(m[1]).toMatchObject({ usdt: 2_000_000n, cngn: 2_881_398_160n });
    expect(m[0].party).toBe(M);
  });
  it("a fake token, a broken row or someone else's transfer never shows up", () => {
    expect(readMoves([it_(1, A, WALLET, "999000000", "0x00000000000000000000000000000000000000AA"), it_(2, A, M, "5", USDT), it_(3, A, WALLET, "-1", USDT), { ...it_(4, A, WALLET, "1", USDT), transaction_hash: "javascript:1" }, it_(5, WALLET, WALLET, "5", USDT), {}])).toEqual([]);
  });
  it("upper and lower case addresses are the same", () => expect(readMoves([it_(1, A, WALLET.toLowerCase(), "7", USDT.toLowerCase())])).toHaveLength(1));
});
describe("balances", () => {
  it("CELO uses 18 decimals and is never rounded up", () => {
    expect(showCelo(17_891_710_695_000_000_000n)).toBe("17.89");
    expect(showCelo(999_999_999_999_999_999n)).toBe("0.99");
  });
  it("an unreachable server is not shown as 0 or as empty", async () => {
    vi.stubGlobal("fetch", async () => { throw new Error("down"); });
    expect(await payBalances()).toBeNull();
    expect(await payHistory()).toBeNull();
  });
  it("reads the three balances of Meno's wallet", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (_u: string, o: { body: string }) => { asked.push(o.body); const b = JSON.parse(o.body); return new Response(JSON.stringify({ result: b.method === "eth_getBalance" ? "0x3" : b.params[0].to === USDT ? "0x1" : "0x2" })); });
    expect(await payBalances(9e15)).toEqual({ usdt: 1n, cngn: 2n, celo: 3n });
    expect(asked.every((x) => x.toLowerCase().includes(WALLET.slice(2).toLowerCase()))).toBe(true);
  });
});
