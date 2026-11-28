import { AlertTriangle, Coins } from "lucide-react";
import { Card, CardHeader, PageIntro, SampleBadge } from "@/components/ui";
import { WalletCard } from "./wallet-card";
import { activity, spend, wallet } from "@/lib/sample-data";
import { dateTime, shortHash, usdt } from "@/lib/format";

export const metadata = { title: "Wallet" };

export default function WalletPage() {
  const x402 = activity.filter((a) => a.kind === "x402_payment");
  const low = wallet.balanceUsdt < wallet.lowBalanceAt;
  return (
    <div className="space-y-6">
      <PageIntro right={<SampleBadge />}>
        Your Agent Vault wallet on {wallet.network}. It pays only for fare checks ({usdt(spend.perCallUsdt)} each). Flights are paid by your card.
      </PageIntro>

      {low && (
        <p className="flex items-center gap-2 rounded-lg bg-bad-bg p-4 text-sm font-medium text-bad-fg" role="alert">
          <AlertTriangle aria-hidden className="size-5" /> Balance below {usdt(wallet.lowBalanceAt)}. Fare checks stop soon. Add USD₮ on Celo.
        </p>
      )}

      <WalletCard address={wallet.address} balance={wallet.balanceUsdt} />

      <Card>
        <CardHeader title="x402 payments" sub="One payment per live fare check" />
        <ul className="divide-y divide-border">
          {x402.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-3 py-3">
              <Coins aria-hidden className="size-4 text-muted" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{a.detail}</p>
                <p className="text-sm text-muted">
                  {dateTime(a.at)} UTC · <span className="font-mono">{a.txHash && shortHash(a.txHash, 8, 6)}</span> (sample, no link)
                </p>
              </div>
              <p className="font-semibold">−{usdt(a.amountUsdt ?? 0)}</p>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
