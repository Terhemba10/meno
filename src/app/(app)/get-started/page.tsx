import { Wizard } from "./wizard";
import { requireUser } from "@/server/auth/current";
import { db } from "@/server/db";
import { setupState } from "@/server/setup";
import { walletBalances } from "@/server/celo";
import { maxUsdTripPrice } from "@/server/repo";
import { SETUP_STEPS, type StepKey } from "@/lib/setup-steps";

export const metadata = { title: "Get started" };

export default async function GetStartedPage({ searchParams }: { searchParams: Promise<{ step?: string }> }) {
  const user = await requireUser();
  const { step } = await searchParams;
  const initial = SETUP_STEPS.some((s) => s.key === step) ? (step as StepKey) : undefined;
  const d = (await db());
  const [state, balances] = await Promise.all([setupState(d, user), walletBalances(user.wallet_address)]);
  const maxTrip = { m: await maxUsdTripPrice(d, user.id) };
  return (
    <Wizard
      key={`${initial ?? "auto"}-${Object.values(state).join("")}`}
      initial={initial}
      state={state}
      email={user.email}
      wallet={user.wallet_address}
      balances={balances}
      tripMax={maxTrip.m}
      av={{ connected: !!user.av_access_token_enc, accessChosen: !!user.av_connected, card: user.av_card_label, login: user.av_login_label, limitsConfirmed: !!user.av_limits_confirmed }}
    />
  );
}
