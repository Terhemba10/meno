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
        "Meno watches flight fares (free on Kiwi.com, or 0.023 USD₮ per paid check over x402 on Celo from the owner's Agent Vault wallet), picks the cheapest fare in budget and sends the booking link; the owner books it themselves. It also pays people in Nigeria in digital naira (cNGN), after the owner approves each payment. It never sees card numbers or passwords.",
      image: `${base}/meno-logo.svg`,
      services: [
        { name: "web", endpoint: base },
        { name: "public-info", endpoint: `${base}/api/public/info` },
        { name: "llms-txt", endpoint: `${base}/llms.txt` },
        { name: "pricing", endpoint: `${base}/pricing` },
        { name: "agent-wallet", endpoint: caip(MENO_AGENT_WALLET) },
        { name: "x402-payer-wallet", endpoint: caip(AGENT_VAULT_WALLET), version: "agent-vault" },
      ],
      x402Support: true,
      active: true,
      supportedTrust: ["reputation"],
      registrations: agentId ? [{ agentId: Number(agentId), agentRegistry: ERC8004_REGISTRY_CAIP10 }] : [],
    },
    { headers: { "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*" } },
  );
}
