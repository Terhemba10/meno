// Buys ONE fare check from Meno with x402, from a SEPARATE test wallet. Costs 0.03 USD₮ on Celo.
// Default is a DRY RUN: asks for the price, checks it, shows the wallet's balance. Signs and sends NOTHING.
//
//   node --env-file=.env.local scripts/x402-test-buyer.mjs
//   CONFIRM_X402_BUY=I_APPROVE node --env-file=.env.local scripts/x402-test-buyer.mjs --pay
//
// X402_TEST_BUYER_KEY in .env.local: a NEW wallet, only for this. Never Meno's agent wallet. Never printed.
import { createPublicClient, formatUnits, http, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { celo } from "viem/chains";
import { x402Client, x402HTTPClient } from "@x402/core/client";
import { ExactEvmScheme } from "@x402/evm/exact/client";

const URL = "https://meno-sand.vercel.app/api/x402/fare-check";
const PAY_TO = "0x5a181D2a9eFa45Acb158f0c8A0b78A1F733B1330";
const USDT = "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e";
const [from = "DOH", to = "LOS", date = "2026-12-20"] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const body = JSON.stringify({ from, to, date });
const stop = (m) => (console.error(m), process.exit(1));
const call = (headers = {}) => fetch(URL, { method: "POST", headers: { "content-type": "application/json", ...headers }, body });

const key = process.env.X402_TEST_BUYER_KEY;
if (!key) stop("X402_TEST_BUYER_KEY is missing in .env.local.");
const account = privateKeyToAccount(key);
if (account.address.toLowerCase() === PAY_TO.toLowerCase()) stop("Use a separate wallet, not Meno's.");
const chain = createPublicClient({ chain: celo, transport: http() });
const bal = await chain.readContract({ address: USDT, abi: parseAbi(["function balanceOf(address) view returns (uint256)"]), functionName: "balanceOf", args: [account.address] });
console.log("Buyer:", account.address, "| USDT:", formatUnits(bal, 6));

const first = await call();
if (first.status !== 402) stop(`Expected 402, got ${first.status}: ${await first.text()}`);
const client = new x402Client().register("eip155:42220", new ExactEvmScheme(account));
const web = new x402HTTPClient(client);
const need = web.getPaymentRequiredResponse((n) => first.headers.get(n), await first.json().catch(() => undefined));
const a = need.accepts?.[0];
// never sign anything but exactly this
if (need.accepts?.length !== 1 || a.scheme !== "exact" || a.network !== "eip155:42220" || a.amount !== "30000" || a.asset.toLowerCase() !== USDT.toLowerCase() || a.payTo.toLowerCase() !== PAY_TO.toLowerCase()) stop("The price, token or receiver is not what was agreed. Nothing signed.");
console.log("Price: 0.03 USDT to", a.payTo, "| checked");
if (!process.argv.includes("--pay") || process.env.CONFIRM_X402_BUY !== "I_APPROVE") {
  console.log("DRY RUN: nothing was signed or paid.");
  process.exit(0);
}
if (bal < 30000n) stop("Not enough USDT in the test wallet.");
const payment = await client.createPaymentPayload(need);
const r = await call(web.encodePaymentSignatureHeader(payment));
console.log("Status:", r.status);
console.log(JSON.stringify(await r.json(), null, 2));
