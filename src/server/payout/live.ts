import "server-only";
import { randomBytes } from "node:crypto";
import { concatHex, createPublicClient, decodeEventLog, encodeFunctionData, getAddress, http, keccak256, parseAbi, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { celo } from "viem/chains";
import { toDataSuffix } from "@celo/attribution-tags";
import { ATTRIBUTION_CODES, CELO_MAINNET_CHAIN_ID, CELO_RPC_DEFAULT } from "@/lib/celo";
import { CNGN, payoutsOn, REACTOR, USDT, WALLET, type Firm, type PayoutPort, type Quote, type Signed } from "./payout";

const API = "https://api.textilecredit.com/v2";
const abi = parseAbi([
  "function approve(address,uint256) returns (bool)",
  "function transfer(address,uint256) returns (bool)",
  "function allowance(address,address) view returns (uint256)",
  "function balanceOf(address) view returns (uint256)",
  "event Transfer(address indexed from, address indexed to, uint256 value)",
]);
/** Every transaction ends with Meno's Loops House tag. Added in this one place. */
export const tagged = (data: Hex): Hex => concatHex([data, toDataSuffix([...ATTRIBUTION_CODES])]);

type Json = Record<string, unknown>;
const big = (v: unknown) => (typeof v === "string" && /^\d{1,30}$/.test(v) ? BigInt(v) : null);
const body = (kind: "USDT" | "NGN", amount: bigint) => ({ chainId: CELO_MAINNET_CHAIN_ID, sellToken: USDT, buyToken: CNGN, ...(kind === "USDT" ? { sellAmount: String(amount) } : { buyAmount: String(amount) }) });
async function post(path: string, b: Json, timeout: number, headers: Record<string, string> = {}): Promise<Json | null> {
  const r = await fetch(API + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(b), signal: AbortSignal.timeout(timeout), cache: "no-store" });
  const j = (await r.json().catch(() => null)) as { data?: Json } | null;
  return r.ok ? (j?.data ?? null) : null;
}
export function readPreview(d: Json | null): Quote | null {
  if (d?.status !== "preview") return null;
  const sell = big(d.takerPays), buy = big(d.buyAmount);
  return sell && buy ? { sell, buy } : null;
}
/** Refuses anything that isn't exactly a Celo swap on Textile's known contract for Meno's own wallet. */
export function readFirm(d: Json | null): Omit<Firm, "done"> | null {
  const q = d?.quote as Json | undefined, s = (d?.transactions as Json | undefined)?.swap as Json | undefined;
  if (d?.status !== "quoted" || !q || !s) return null;
  const same = (a: unknown, b: string) => typeof a === "string" && a.toLowerCase() === b.toLowerCase();
  const sell = big(q.takerPays), buy = big(q.buyAmount), exp = Date.parse(String(q.expiresAt));
  if (!sell || !buy || Number.isNaN(exp) || !same(q.taker, WALLET) || !same(q.reactor, REACTOR) || !same(s.to, REACTOR)) return null;
  if (Number(s.chainId) !== CELO_MAINNET_CHAIN_ID || String(s.value) !== "0" || typeof s.data !== "string" || !/^0x([0-9a-f]{2})+$/i.test(s.data)) return null;
  return { sell, buy, to: REACTOR, data: s.data as Hex, expiresAt: exp };
}

export function livePayoutPort(): PayoutPort {
  const pub = createPublicClient({ chain: celo, transport: http(process.env.CELO_RPC_URL || CELO_RPC_DEFAULT) });
  const account = () => {
    if (!payoutsOn()) throw new Error("Real payments are switched off.");
    const a = privateKeyToAccount(process.env.MENO_AGENT_PRIVATE_KEY as Hex);
    if (a.address.toLowerCase() !== WALLET.toLowerCase()) throw new Error("wrong wallet");
    return a;
  };
  /** Signs, never sends. Tries the call first, so a transaction that would fail is never signed. */
  const sign = async (to: `0x${string}`, plain: Hex): Promise<Signed> => {
    const a = account(), data = tagged(plain);
    const gas = await pub.estimateGas({ account: a.address, to, data });
    const [nonce, fees] = await Promise.all([pub.getTransactionCount({ address: a.address, blockTag: "pending" }), pub.estimateFeesPerGas()]);
    const raw = await a.signTransaction({ chainId: CELO_MAINNET_CHAIN_ID, type: "eip1559", to, data, value: 0n, nonce, gas: (gas * 13n) / 10n, maxFeePerGas: fees.maxFeePerGas! * 2n, maxPriorityFeePerGas: fees.maxPriorityFeePerGas! });
    return { raw, hash: keccak256(raw) };
  };
  const bal = (t: `0x${string}`) => pub.readContract({ address: t, abi, functionName: "balanceOf", args: [WALLET] });
  return {
    preview: async (kind, amount) => readPreview(await post("/rfq/preview", body(kind, amount), 20_000)),
    async firm(kind, amount) {
      const a = account();
      const nonce = `0x${randomBytes(32).toString("hex")}` as Hex, issuedAt = Date.now();
      const signature = await a.signTypedData({
        domain: { name: "Textile Taker Control", version: "1", chainId: CELO_MAINNET_CHAIN_ID },
        types: { TakerControl: [{ name: "taker", type: "address" }, { name: "chainId", type: "uint256" }, { name: "nonce", type: "bytes32" }, { name: "issuedAt", type: "uint256" }] },
        primaryType: "TakerControl",
        message: { taker: a.address, chainId: BigInt(CELO_MAINNET_CHAIN_ID), nonce, issuedAt: BigInt(issuedAt) },
      });
      const d = await post("/rfq/request", { ...body(kind, amount), taker: a.address, takerProof: { nonce, issuedAt, signature } }, 30_000);
      const f = readFirm(d);
      if (!f) return null;
      const id = String(d!.rfqId), claim = String(d!.claimToken);
      return { ...f, done: async (txHash) => void (await post(`/rfq/${encodeURIComponent(id)}/submit`, { txHash }, 10_000, { "X-Rfq-Claim": claim })) };
    },
    async balances() {
      const [usdt, cngn, c] = await Promise.all([bal(USDT), bal(CNGN), pub.getBalance({ address: WALLET })]);
      return { usdt, cngn, celo: c };
    },
    allowance: () => pub.readContract({ address: USDT, abi, functionName: "allowance", args: [WALLET, REACTOR] }),
    signApprove: (n) => sign(USDT, encodeFunctionData({ abi, functionName: "approve", args: [REACTOR, n] })),
    signSwap(to, data) {
      if (to.toLowerCase() !== REACTOR.toLowerCase()) throw new Error("wrong contract");
      return sign(REACTOR, data);
    },
    signSend: (to, n) => sign(CNGN, encodeFunctionData({ abi, functionName: "transfer", args: [getAddress(to), n] })),
    broadcast: async (raw) => void (await pub.sendRawTransaction({ serializedTransaction: raw as Hex })),
    async receipt(hash) {
      const r = await pub.getTransactionReceipt({ hash: hash as Hex }).catch(() => null);
      if (!r) return null;
      let received = 0n;
      for (const l of r.logs) {
        if (l.address.toLowerCase() !== CNGN.toLowerCase()) continue;
        try {
          const e = decodeEventLog({ abi, data: l.data, topics: l.topics });
          if (e.eventName === "Transfer" && e.args.to.toLowerCase() === WALLET.toLowerCase()) received += e.args.value;
        } catch {
          /* another event */
        }
      }
      return { status: r.status, received };
    },
    async synced(hash) {
      const [t, r, block, count] = await Promise.all([pub.getTransaction({ hash: hash as Hex }), pub.getTransactionReceipt({ hash: hash as Hex }), pub.getBlockNumber({ cacheTime: 0 }), pub.getTransactionCount({ address: WALLET })]);
      return block > r.blockNumber && count > t.nonce;
    },
    pause: (ms) => new Promise((r) => setTimeout(r, ms)),
  };
}
