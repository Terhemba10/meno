// Meno's ERC-8004 registration on Celo mainnet, from the Meno agent wallet, tagged with the Loops House
// attribution code. DRY RUN by default: builds and checks the exact transaction with read-only calls and sends NOTHING.
//
//   node --env-file=.env.local scripts/erc8004-register.mjs                 # dry run (free)
//   node --env-file=.env.local scripts/erc8004-register.mjs --fee USDT      # dry run, gas quoted in USD₮
//   CONFIRM_ERC8004_SEND=I_APPROVE node --env-file=.env.local scripts/erc8004-register.mjs --send [--fee USDT]
//
// Never prints the private key. Prints only public data (addresses, calldata size, tag, gas, fees, tx hash).
import { createPublicClient, createWalletClient, decodeEventLog, encodeFunctionData, formatEther, formatUnits, http, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { celo } from "viem/chains";
import { codeFromRepo, fromDataSuffix, toDataSuffix, verifyTx } from "@celo/attribution-tags";

const REGISTRY = "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432"; // Celo mainnet IdentityRegistry
// Tag codes (ERC-8021 Schema 0 carries several): the code Loops House ISSUED at enrollment (the one leaderboards credit)
// first, then the SDK's codeFromRepo("Terhemba10/meno") value, which differs; carrying both costs a few bytes.
const TAG = "celo_3b809d9d0629";
const REPO_CODE = "celo_7b343ec80401";
const CODES = [TAG, REPO_CODE];
const FEE = { USDT: { adapter: "0x0E2A3e05bc9A16F5292A6170456A710cb89C6f72", token: "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e", decimals: 6 } };
const abi = parseAbi([
  "function register(string agentURI) returns (uint256 agentId)",
  "event Registered(uint256 indexed agentId, string agentURI, address indexed owner)",
  "function balanceOf(address) view returns (uint256)",
]);

const send = process.argv.includes("--send");
const feeName = process.argv.includes("--fee") ? process.argv[process.argv.indexOf("--fee") + 1] : "CELO";
const fee = feeName === "USDT" ? FEE.USDT : null;
// Always the PUBLIC production URL, never the localhost APP_URL from .env.local: the identity must point at the live file.
const appUrl = (process.env.MENO_PUBLIC_URL || "https://meno-sand.vercel.app").replace(/\/$/, "");
if (/localhost|127\.0\.0\.1/.test(appUrl)) throw new Error("agentURI must be a public URL, not localhost");
const agentURI = `${appUrl}/agent-registration.json`;

const key = process.env.MENO_AGENT_PRIVATE_KEY;
if (!key) throw new Error("MENO_AGENT_PRIVATE_KEY is not set in .env.local");
const account = privateKeyToAccount(key);
const pub = createPublicClient({ chain: celo, transport: http(process.env.CELO_RPC_URL || "https://forno.celo.org") });

const checks = [];
const check = (ok, label) => (checks.push({ ok, label }), console.log(`${ok ? "✓" : "✗"} ${label}`));

console.log(`ERC-8004 register() — ${send ? "SEND" : "DRY RUN (nothing will be sent)"}\n`);
check(account.address === process.env.MENO_AGENT_ADDRESS, `sender = Meno agent wallet ${account.address}`);
check(codeFromRepo("Terhemba10/meno") === REPO_CODE, `codes: issued ${TAG} + repo-derived ${REPO_CODE}`);

const file = await fetch(agentURI).then((r) => (r.ok ? r.json() : null)).catch(() => null);
check(!!file && file.type?.endsWith("#registration-v1") && file.x402Support === true, `agentURI is live and valid: ${agentURI}`);

const call = encodeFunctionData({ abi, functionName: "register", args: [agentURI] });
const suffix = toDataSuffix(CODES);
const data = `${call}${suffix.slice(2)}`;
const decoded = fromDataSuffix(data);
check(!!decoded?.codes.includes(TAG) && decoded.codes.includes(REPO_CODE), `calldata ends with the ERC-8021 tag (decoded codes: ${decoded?.codes.join(", ")})`);
console.log(`  to: ${REGISTRY} (Celo mainnet IdentityRegistry)\n  function: register(string agentURI)\n  calldata: ${(data.length - 2) / 2} bytes (call ${(call.length - 2) / 2} + tag ${(suffix.length - 2) / 2})`);

const gas = await pub.estimateGas({ account: account.address, to: REGISTRY, data });
const celoPrice = await pub.getGasPrice();
const celoBal = await pub.getBalance({ address: account.address });
console.log(`\n  gas estimate: ${gas} units`);
console.log(`  fee if paid in CELO: ~${formatEther((gas * celoPrice * 12n) / 10n)} CELO (incl. 20% margin) · balance ${formatEther(celoBal)} CELO`);
let usdtPrice = null;
if (fee) {
  usdtPrice = BigInt(await pub.request({ method: "eth_gasPrice", params: [fee.adapter] }));
  const usdtBal = await pub.readContract({ address: fee.token, abi, functionName: "balanceOf", args: [account.address] });
  // adapter prices are in 18-decimal units of the token
  console.log(`  fee if paid in USD₮: ~${formatUnits((gas * usdtPrice * 12n) / 10n, 18)} USD₮ (incl. 20% margin) · balance ${formatUnits(usdtBal, fee.decimals)} USD₮`);
  check(usdtBal > 0n, "agent wallet holds USD₮ for the fee");
} else check(celoBal > (gas * celoPrice * 12n) / 10n, "agent wallet holds enough CELO for the fee");

if (!send) {
  console.log(`\nDRY RUN complete. Nothing was sent. ${checks.every((c) => c.ok) ? "All checks pass." : "Fix the ✗ items before sending."}`);
  process.exit(0);
}

// ---- SEND (only with the owner's explicit approval) ----
if (process.env.CONFIRM_ERC8004_SEND !== "I_APPROVE") throw new Error("Refusing to send: set CONFIRM_ERC8004_SEND=I_APPROVE after the owner approves the exact transaction.");
if (!checks.every((c) => c.ok)) throw new Error("Refusing to send: a check failed.");
// The owner approved a hard cap of 0.044 CELO for this transaction: gas limit × max fee per gas must stay within it.
const CAP_WEI = 44_000_000_000_000_000n; // 0.044 CELO
if (fee) throw new Error("This approval covers a CELO-paid fee only.");
const gasLimit = (gas * 11n) / 10n; // 10% headroom keeps the worst case inside the approved 0.044 CELO cap
const maxFeePerGas = CAP_WEI / gasLimit;
const nowPrice = await pub.getGasPrice();
if (nowPrice > maxFeePerGas) throw new Error(`Gas price ${nowPrice} wei is above the approved cap (${maxFeePerGas} wei per gas). Not sending.`);
const maxPriorityFeePerGas = await pub.estimateMaxPriorityFeePerGas().catch(() => 1_000_000_000n);
console.log(`\nfee cap: gas limit ${gasLimit} × max ${maxFeePerGas} wei = ${formatEther(gasLimit * maxFeePerGas)} CELO (approved ≤ 0.044) · value 0`);
const wallet = createWalletClient({ account, chain: celo, transport: http(process.env.CELO_RPC_URL || "https://forno.celo.org") });
const hash = await wallet.sendTransaction({ to: REGISTRY, data, value: 0n, gas: gasLimit, maxFeePerGas, maxPriorityFeePerGas: maxPriorityFeePerGas < maxFeePerGas ? maxPriorityFeePerGas : maxFeePerGas });
console.log(`\nsent: https://celoscan.io/tx/${hash}`);
const receipt = await pub.waitForTransactionReceipt({ hash });
const ev = receipt.logs.map((l) => { try { return decodeEventLog({ abi, data: l.data, topics: l.topics }); } catch { return null; } }).find((e) => e?.eventName === "Registered");
console.log(`status: ${receipt.status} · agentId: ${ev?.args.agentId ?? "?"}`);
const tagged = await verifyTx({ client: pub, hash });
console.log(`verifyTx: ${tagged?.codes.includes(TAG) ? `tagged ✓ (${tagged.codes.join(", ")})` : "NOT TAGGED"}`);
console.log(`\nNext: set MENO_ERC8004_AGENT_ID=${ev?.args.agentId ?? "<id>"} in .env.local and Vercel, redeploy (fills the file's registrations).`);
