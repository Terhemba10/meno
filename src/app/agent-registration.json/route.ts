import { NextResponse } from "next/server";
import { AGENT_VAULT_WALLET, CELO_MAINNET_CHAIN_ID, ERC8004_REGISTRY_CAIP10, MENO_AGENT_WALLET } from "@/lib/celo";

export const dynamic = "force-dynamic";

/**
 * Meno's ERC-8004 registration file (agentURI), format "registration-v1" per
 * https://docs.celo.org/build-on-celo/build-with-ai/8004. Public. `registrations` is filled once
 * MENO_ERC8004_AGENT_ID is set after the on-chain register() call (publish → register → update).
 */
export function GET() {
  const base = (process.env.APP_URL ?? "https://meno-sand.vercel.app").replace(/\/$/, "");
  const agentId = process.env.MENO_ERC8004_AGENT_ID;
  const caip = (a: string) => `eip155:${CELO_MAINNET_CHAIN_ID}:${a}`;
  return NextResponse.json(
    {
      type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
      name: "Meno",
      description:
        "Meno remembers to book your flight. It watches fares for your trips, pays a few cents per live fare check over x402 on Celo (from the owner's Agent Vault wallet), picks the cheapest fare in budget, prepares the booking through Agent Vault and asks the owner to approve payment there. It also sells fare checks to other agents: 5 free a day per person with Self Agent ID, then 0.03 USD₮ over x402. It never sees card numbers or passwords. Owners can verify as a human with Self Agent ID.",
      image: `${base}/meno-logo.svg`,
      services: [
        { name: "web", endpoint: base },
        { name: "agent-wallet", endpoint: caip(MENO_AGENT_WALLET) },
        { name: "x402-payer-wallet", endpoint: caip(AGENT_VAULT_WALLET), version: "agent-vault" },
        { name: "x402-fare-check", endpoint: `${base}/api/x402/fare-check`, version: "x402-v2" },
        { name: "agent-docs", endpoint: `${base}/agents` },
        { name: "self-agent-id-verify", endpoint: `${base}/api/self/verify` },
      ],
      x402Support: true,
      active: true,
      supportedTrust: ["reputation"],
      registrations: agentId ? [{ agentId: Number(agentId), agentRegistry: ERC8004_REGISTRY_CAIP10 }] : [],
    },
    { headers: { "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*" } },
  );
}
