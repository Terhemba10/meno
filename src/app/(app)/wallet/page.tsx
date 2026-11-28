import { AlertTriangle, Coins } from "lucide-react";
import { Card, CardHeader, PageIntro } from "@/components/ui";
import { WalletFunding } from "@/components/setup/wallet-card";
import { WalletAddressForm } from "@/components/setup/wallet-address-form";
import { requireUser } from "@/server/auth/current";
import { db } from "@/server/db";
import { x402Payments } from "@/server/repo";
import { walletBalances } from "@/server/celo";
import { FLIGHTS_X402_PRICE } from "@/lib/celo";
import { celoscanTx, dateTime, shortHash, usdt } from "@/lib/format";

export const metadata = { title: "Wallet" };

export default async function WalletPage() {
  const user = await requireUser();
  const bal = await walletBalances(user.wallet_address);
  const payments = x402Payments(db(), user.id);
  return (
    <div className="space-y-6">
      <PageIntro>Your Agent Vault wallet on Celo mainnet. It pays only for live fare checks ({usdt(FLIGHTS_X402_PRICE)} each). Flights are paid by your card.</PageIntro>

      {bal && bal.total < 0.2 && (
        <p className="flex items-center gap-2 rounded-lg bg-bad-bg p-4 text-sm font-medium text-bad-fg" role="alert">
          <AlertTriangle aria-hidden className="size-5" /> Balance below 0.20 USD₮. Fare checks stop soon. Add USD₮ on Celo.
        </p>
      )}

      <Card>
        <CardHeader title={user.wallet_address ? "Add funds" : "Connect your wallet address"} />
        {user.wallet_address ? <WalletFunding address={user.wallet_address} balances={bal} /> : <WalletAddressForm />}
      </Card>

      {user.wallet_address && (
        <Card>
          <CardHeader title="Wrong address?" sub="Replace it with the address shown in Agent Vault." />
          <WalletAddressForm initial={user.wallet_address} />
        </Card>
      )}

      <Card>
        <CardHeader title="x402 payments" sub="One payment per live fare check, each with its Celo transaction" />
        {payments.length === 0 ? (
          <p className="text-sm text-muted">No x402 payments yet. Live fare checks start in Phase 4, and only after you OK the first one.</p>
        ) : (
          <ul className="divide-y divide-border">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
                <Coins aria-hidden className="size-4 text-muted" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">Fare check · {p.x402_token ?? "USD₮"}</p>
                  <p className="text-sm text-muted">
                    {dateTime(p.at, user.timezone)}
                    {p.tx_hash && (
                      <>
                        {" · "}
                        <a href={celoscanTx(p.tx_hash)} target="_blank" rel="noreferrer" className="font-mono text-accent hover:underline">
                          Celoscan {shortHash(p.tx_hash, 8, 6)}
                        </a>
                      </>
                    )}
                  </p>
                </div>
                <p className="font-semibold">−{usdt(p.x402_amount)}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
