import { CreditCard, Mail, Plane, Send, ShieldCheck, Wallet, type LucideIcon } from "lucide-react";

export type StepKey = "email" | "vault" | "card" | "telegram" | "wallet" | "trip";

/** One-place onboarding: everything is set up from inside Meno, in this order. */
export const SETUP_STEPS: { key: StepKey; label: string; short: string; icon: LucideIcon; why: string }[] = [
  { key: "email", label: "Confirm your email", short: "Email", icon: Mail, why: "Your sign-in address." },
  { key: "vault", label: "Connect Agent Vault", short: "Agent Vault", icon: ShieldCheck, why: "Agent Vault holds your wallet and pays for paid fare checks. Meno only ever gets placeholders." },
  { key: "card", label: "Card limits (optional)", short: "Card & limits", icon: CreditCard, why: "Meno doesn't use your card: you book flights yourself. Skip this if you like." },
  { key: "telegram", label: "Connect Telegram", short: "Telegram", icon: Send, why: "Instant alerts with an Approve button." },
  { key: "wallet", label: "Fund the wallet", short: "Wallet", icon: Wallet, why: "Free fare checks cost nothing. A paid check costs 0.023 USD₮ on Celo, through x402." },
  { key: "trip", label: "Create your first trip", short: "First trip", icon: Plane, why: "Route, dates and budget, set once." },
];

export const AGENT_VAULT_DASHBOARD = "https://app.agentvault.io/dashboard";
/** where Agent Vault's own approvals are answered */
export const AGENT_VAULT_APPROVALS = "https://app.agentvault.io/dashboard/activity";
export const WHY_AGENT_VAULT = "Only Agent Vault can approve this, because it holds your card and wallet.";
export const USDT_FAUCET = "https://app.faucetdrops.io/faucet/celo-agentic-hackathons-usdt-c654";
export const USDT_FAUCET_CODE = "QXO4ND";
