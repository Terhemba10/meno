import { BadgeCheck, CreditCard, KeyRound, Mail, Plane, Send, ShieldCheck, Wallet, type LucideIcon } from "lucide-react";

export type StepKey = "email" | "self" | "vault" | "card" | "login" | "telegram" | "wallet" | "trip";

/** One-place onboarding: everything is set up from inside Meno, in this order. */
export const SETUP_STEPS: { key: StepKey; label: string; short: string; icon: LucideIcon; why: string }[] = [
  { key: "email", label: "Confirm your email", short: "Email", icon: Mail, why: "Your sign-in and your alert address." },
  { key: "self", label: "Verify your ID with Self", short: "Verify ID", icon: BadgeCheck, why: "Meno only books for a verified human. The passenger name must match yours." },
  { key: "vault", label: "Connect Agent Vault", short: "Agent Vault", icon: ShieldCheck, why: "Agent Vault holds your card and logins. Meno only ever gets placeholders." },
  { key: "card", label: "Add a card and limits", short: "Card & limits", icon: CreditCard, why: "Your card stays in Agent Vault. Your limits decide what can be paid." },
  { key: "login", label: "Save your booking-site login", short: "Booking login", icon: KeyRound, why: "Meno signs in to the booking site through Agent Vault, without seeing your password." },
  { key: "telegram", label: "Connect Telegram", short: "Telegram", icon: Send, why: "Instant alerts with an Approve button. Email alerts go to your confirmed email." },
  { key: "wallet", label: "Fund the wallet", short: "Wallet", icon: Wallet, why: "Each live fare check costs a few cents in USD₮ on Celo, paid through x402." },
  { key: "trip", label: "Create your first trip", short: "First trip", icon: Plane, why: "Route, dates and budget, set once." },
];

export const AGENT_VAULT_DASHBOARD = "https://app.agentvault.io/dashboard";
/** where Agent Vault's own approvals are answered */
export const AGENT_VAULT_APPROVALS = "https://app.agentvault.io/dashboard/activity";
export const WHY_AGENT_VAULT = "Only Agent Vault can approve this, because it holds your card, wallet and logins.";
export const USDT_FAUCET = "https://app.faucetdrops.io/faucet/celo-agentic-hackathons-usdt-c654";
export const USDT_FAUCET_CODE = "QXO4ND";
