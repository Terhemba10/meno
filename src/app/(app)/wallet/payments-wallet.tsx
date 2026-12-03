import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight } from "lucide-react";
import { Card, CardHeader } from "@/components/ui";
import { CopyButton } from "@/components/copy-button";
import { show, WALLET } from "@/server/payout/payout";
import { payBalances, payHistory, showCelo, type Move } from "@/server/payout/wallet";
import { celoscanTx, dateTime, shortHash } from "@/lib/format";

const ICON = { in: ArrowDownLeft, swap: ArrowLeftRight, sent: ArrowUpRight };
const text = (m: Move) =>
  m.kind === "swap" ? `Swapped ${show(m.usdt)} USD₮ → ${show(m.cngn)} cNGN on Textile` : m.kind === "sent" ? `Sent ${show(m.cngn)} cNGN to ${shortHash(m.party ?? "", 6, 4)}` : `Received ${show(m.usdt)} USD₮ from ${shortHash(m.party ?? "", 6, 4)}`;

/** Owner only. Read from Celo; nothing here can move money. */
export async function PaymentsWallet({ tz }: { tz: string }) {
  const [b, moves] = await Promise.all([payBalances(), payHistory()]);
  return (
    <Card>
      <CardHeader title="Meno's payments wallet" sub="Used for Pay in Nigeria" />
      <dl className="grid grid-cols-3 gap-3">
        {([["USD₮", b && show(b.usdt)], ["cNGN", b && show(b.cngn)], ["CELO", b && showCelo(b.celo)]] as const).map(([k, v]) => (
          <div key={k} className="min-w-0 rounded-lg bg-surface-2 p-3">
            <dt className="text-sm text-muted">{k}</dt>
            <dd className="truncate text-lg font-semibold">{v ?? "—"}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-sm text-muted">{b ? "Read live from Celo. CELO pays the network fees." : "Couldn't read the balances from Celo just now. Try again in a minute."}</p>
      <p className="mt-4 break-all font-mono text-sm">{WALLET}</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <CopyButton text={WALLET} label="Copy address" />
        <p className="text-sm">
          <strong>Add funds:</strong> send USD₮ on the <strong>Celo</strong> network.
        </p>
      </div>
      <h3 className="mt-6 font-semibold">History</h3>
      {moves === null ? (
        <p className="mt-2 text-sm text-muted">Couldn&apos;t read the history just now. Try again in a minute.</p>
      ) : moves.length === 0 ? (
        <p className="mt-2 text-sm text-muted">Nothing yet.</p>
      ) : (
        <ul className="mt-2 divide-y divide-border">
          {moves.map((m) => {
            const Icon = ICON[m.kind];
            return (
              <li key={m.hash} className="flex items-start gap-3 py-3">
                <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted" />
                <div className="min-w-0">
                  <p className="text-sm font-medium">{text(m)}</p>
                  <p className="text-sm text-muted">
                    {dateTime(m.at, tz)} ·{" "}
                    <a href={celoscanTx(m.hash)} target="_blank" rel="noreferrer" className="font-mono text-accent hover:underline">
                      Celoscan {shortHash(m.hash, 8, 6)}
                    </a>
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
