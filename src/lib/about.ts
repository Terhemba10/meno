/** What Meno is, what it costs and how to check it. One source for the public pages and the machine-readable files. */
import { ATTRIBUTION_TAG, ERC8004_AGENT_ID, ERC8004_REGISTER_TX, ERC8004_REGISTRY_CAIP10, FLIGHTS_X402_PRICE, MENO_AGENT_WALLET } from "./celo";

export const SITE = "https://meno-sand.vercel.app";
export const REPO = "https://github.com/Terhemba10/meno";
export const UPDATED = "4 December 2026";
const tx = (h: string) => `https://celoscan.io/tx/${h}`;

export const PURPOSE = "Meno watches flight fares and pays people in Nigeria in digital naira (cNGN) on Celo, and never spends without your approval or a limit you set.";
export const SUMMARY = "AI travel agent on Celo: watches flight fares, sends you the booking link, and pays people in Nigeria in cNGN after you approve.";
export const PRIMARY_ACTION = "Sign in with Google, add a trip, and Meno checks its fares and alerts you with a booking link, which you book yourself.";

export const PRICES: { what: string; price: string; note: string }[] = [
  { what: "Using Meno", price: "Free", note: "Meno adds no fee of its own." },
  { what: "Fare check on Kiwi.com", price: "Free", note: "Up to 60 a day for each account." },
  { what: "Fare check on Buy flight search (x402 on Celo)", price: `${FLIGHTS_X402_PRICE} USD₮ each`, note: "Paid from your own Agent Vault wallet, after your approval or inside your daily allowance (0 by default). Buy has switched this search off for now." },
  { what: "Pay in Nigeria (owner only for now)", price: "Textile FX fee, about 0.02%, included in the price shown", note: "Plus Celo network fees, about 0.07 CELO for the first real payment. Meno's wallet pays them." },
  { what: "Flights", price: "The airline or booking site's price", note: "You book and pay there yourself. Meno never pays for a flight." },
];

export const HOW = [
  "Add a trip: route, dates, budget, stops and layover rules.",
  "Meno checks fares when you press the button, or on the interval you choose (30 minutes to 12 hours, or off).",
  "It picks the cheapest fare that fits your rules, by total price.",
  "It alerts you on Telegram (and email where available) with a booking link. You book it yourself.",
  "Pay in Nigeria: after your Approve, Meno swaps USD₮ to cNGN on Textile FX and sends it to the person you chose.",
];

export const AI = "Meno has no chat and no public AI input. When you press Check fares now, a Google Gemini model can run the steps: it receives trip and fare details, never payment details. Budgets, limits, approvals and payments are enforced by code, not by the model, and Meno falls back to fixed steps if the model fails. Scheduled checks use no AI.";
export const AGENTS = "Agents can read these public pages and files. There is no API that lets an agent act on an account or spend money: signing in and approving are for the person, on purpose.";

export const EXAMPLE = "A real result from 3 December 2026 (prices change): Doha to Lagos, Qatar Airways QR 1407, direct, departs 20 December 00:50, $1,039, source Kiwi.com.";

export const PROOF: { label: string; url: string }[] = [
  { label: `ERC-8004 agent #${ERC8004_AGENT_ID} registration`, url: tx(ERC8004_REGISTER_TX) },
  { label: "x402 fare check 1 (0.023 USD₮)", url: tx("0xe0ba869ef59f468d15cd3f9e192899195c8cb0a9bfa23e972abf364225fa0e1c") },
  { label: "x402 fare check 2 (0.023 USD₮)", url: tx("0x351ead301fac05b5a7da74d732f1af1814005e1a38adf87216b2b3555c55b226") },
  { label: "x402 fare check 3 (0.023 USD₮)", url: tx("0x8b5804556455b68fa2e53c723319b959045869a57f8fd0b1abfc9849f55911fa") },
  { label: "Pay in Nigeria 1: swap, 2 USD₮ to 2,881.39816 cNGN", url: tx("0x6335876054514dd952c27d0ae664429546a56a2a26a27462aae0b0b9885db00c") },
  { label: "Pay in Nigeria 1: 2,881.39816 cNGN to a family member", url: tx("0xbfe0020237f226a939cdc46d124a83c058bcaa404c8b13a4650f750de4be2acf") },
  { label: "Pay in Nigeria 2: swap, 1.99 USD₮ to 2,867.842476 cNGN", url: tx("0xde33a50d11c39388479a52b64a6b16eb0d867557bfc33d3d85822b6efddb606e") },
  { label: "Pay in Nigeria 2: 2,867.842476 cNGN to a friend", url: tx("0xd88fa6ec5ff42ad82f0e13a54d28cadb02d032e40c150cbdd93fe66ab9aaafde") },
];
export const WHY_ZERO = "Meno's payment wallet usually holds no cNGN: it sends the naira on to the recipient right after each swap, so look at the transfers, not the balance.";

export const CHECK_YOURSELF: { claim: string; url: string }[] = [
  { claim: "Meno can use only four Agent Vault actions, none of which opens a website or fills a card (code)", url: `${REPO}/blob/main/src/server/agent/agentvault.ts` },
  { claim: "An approval works once, for 30 minutes (code)", url: `${REPO}/blob/main/src/server/approvals.ts` },
  { claim: "Payments to Nigeria: owner only, one approval each, daily limit, 1% price guard, never two swaps (code)", url: `${REPO}/blob/main/src/server/payout/payout.ts` },
  { claim: "Automatic tests for those rules", url: `${REPO}/tree/main/tests` },
];
export const NOT_PROVABLE = [
  "That your card and passwords stay hidden depends on Agent Vault, a separate service.",
  "Approvals and limits are enforced by Meno's server and Agent Vault, not by a smart contract: the wallets are ordinary accounts.",
  "That the running site matches the public code can't be proven from outside.",
];

export const FILES = ["/llms.txt", "/skill.md", "/.well-known/agent.json", "/agent-registration.json", "/openapi.json", "/api/public/info", "/sitemap.xml", "/robots.txt"];
export const PAGES = ["/about", "/pricing", "/privacy", "/terms", "/sign-in"];

export const publicInfo = () => ({
  name: "Meno",
  url: SITE,
  updated: UPDATED,
  purpose: PURPOSE,
  primaryAction: PRIMARY_ACTION,
  pricing: PRICES,
  howItWorks: HOW,
  ai: AI,
  agentAccess: AGENTS,
  example: EXAMPLE,
  celo: { chainId: 42220, agentWallet: MENO_AGENT_WALLET, erc8004: { agentId: Number(ERC8004_AGENT_ID), registry: ERC8004_REGISTRY_CAIP10 }, attributionTag: ATTRIBUTION_TAG },
  proof: PROOF,
  proofNote: WHY_ZERO,
  checkYourself: CHECK_YOURSELF,
  notProvableFromOutside: NOT_PROVABLE,
  repository: REPO,
  pages: PAGES.map((p) => SITE + p),
  files: FILES.map((p) => SITE + p),
});

export const llmsText = () =>
  [
    "# Meno",
    "",
    `> ${PURPOSE}`,
    "",
    `Updated ${UPDATED}.`,
    "",
    "## Primary action",
    PRIMARY_ACTION,
    "",
    "## Pricing",
    ...PRICES.map((p) => `- ${p.what}: ${p.price}. ${p.note}`),
    "",
    "## How it works",
    ...HOW.map((h) => `- ${h}`),
    "",
    "## AI",
    AI,
    "",
    "## For agents",
    AGENTS,
    "",
    "## Example",
    EXAMPLE,
    "",
    "## Proof on Celo",
    ...PROOF.map((p) => `- [${p.label}](${p.url})`),
    WHY_ZERO,
    "",
    "## Check it yourself",
    ...CHECK_YOURSELF.map((c) => `- [${c.claim}](${c.url})`),
    "",
    "## Not provable from outside",
    ...NOT_PROVABLE.map((n) => `- ${n}`),
    "",
    "## Links",
    ...[...PAGES, ...FILES].map((p) => `- ${SITE}${p}`),
    `- ${REPO}`,
    "",
  ].join("\n");
