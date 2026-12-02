import { Wizard } from "./wizard";
import { emailBlocked } from "@/server/email";
import { requireUser } from "@/server/auth/current";
import { db } from "@/server/db";
import { setupState } from "@/server/setup";
import { walletBalances } from "@/server/celo";
import { getUser, maxUsdTripPrice } from "@/server/repo";
import { detect } from "@/server/agent/av-oauth";
import { SETUP_STEPS, type StepKey } from "@/lib/setup-steps";

export const metadata = { title: "Get started" };

export default async function GetStartedPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const user = await requireUser();
  const { step } = await searchParams;
  const initial = SETUP_STEPS.some((s) => s.key === step) ? (step as StepKey) : undefined;
  const d = (await db());
  // connected but card/login not seen yet: ask Agent Vault again (read-only) so steps 4 and 5 can turn ✓
  let user2 = user;
  if (user.av_access_token_enc && (!user.av_connected || !user.av_card_label || !user.av_login_label)) {
    await detect(d, user).catch(() => null);
    user2 = (await getUser(d, user.id)) ?? user;
  }
  const [state, balances] = await Promise.all([setupState(d, user2), walletBalances(user2.wallet_address)]);
  const maxTrip = { m: await maxUsdTripPrice(d, user.id) };
  return (
    <Wizard
      key={`${initial ?? "auto"}-${Object.values(state).join("")}`}
      initial={initial}
      state={state}
      email={user.email}
      emailOk={!emailBlocked(user.email)}
      wallet={user.wallet_address}
      balances={balances}
      tripMax={maxTrip.m}
      av={{ connected: !!user2.av_access_token_enc, accessChosen: !!user2.av_connected, card: user2.av_card_label, login: user2.av_login_label, limitsConfirmed: !!user2.av_limits_confirmed }}
    />
  );
}
