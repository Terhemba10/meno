import "server-only";
import type { DB } from "./db";
import type { UserRow } from "./auth/sessions";
import { walletBalances } from "./celo";
import type { StepKey } from "@/lib/setup-steps";

export type StepState = "done" | "skipped" | "todo";

/** Real per-user setup progress (no browser storage). Agent Vault and Telegram detection land in Phases 4–5. */
export async function setupState(db: DB, user: UserRow): Promise<Record<StepKey, StepState>> {
  const skipped = new Set<string>(JSON.parse(user.onboarding_skipped || "[]"));
  const trips = (db.prepare("SELECT COUNT(*) AS n FROM trips WHERE user_id = ? AND sample = 0").get(user.id) as { n: number }).n;
  const bal = user.wallet_address ? await walletBalances(user.wallet_address) : null;
  const done: Record<StepKey, boolean> = {
    email: true,
    self: !!user.self_verified,
    vault: !!user.av_connected,
    card: !!user.av_card_label && !!user.av_limits_confirmed,
    login: !!user.av_login_label,
    telegram: !!user.telegram_chat_id,
    wallet: !!bal && bal.total > 0,
    trip: trips > 0,
  };
  return Object.fromEntries(
    (Object.keys(done) as StepKey[]).map((k) => [k, done[k] ? "done" : skipped.has(k) ? "skipped" : "todo"]),
  ) as Record<StepKey, StepState>;
}
