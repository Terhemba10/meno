"use client";

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { AlertTriangle, Copy } from "lucide-react";
import { Button } from "@/components/ui";
import { Steps } from "./panels";
import { USDT_FAUCET, USDT_FAUCET_CODE } from "@/lib/setup-steps";
import { usdt } from "@/lib/format";

export type BalancesView = { USDT: number; USDC: number; USAT: number; total: number; at: string } | null;

/** Address QR + copy, live Celo balance, and plain funding instructions. */
export function WalletFunding({ address, balances }: { address: string; balances: BalancesView }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <div className="space-y-4">
      <p className="flex items-start gap-3 rounded-xl border-2 border-bad-dot bg-bad-bg p-4 text-base font-semibold text-bad-fg" role="alert">
        <AlertTriangle aria-hidden className="mt-0.5 size-6 shrink-0" />
        Send only USD₮, USDC or USA₮ on the CELO network. Anything else, or any other network, may be lost.
      </p>
      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="self-start rounded-xl bg-white p-3 ring-1 ring-border" aria-label="Wallet address QR code">
          <QRCodeSVG value={address} size={152} />
        </div>
        <div className="min-w-0 space-y-3">
          <p className="text-sm text-muted">Your Agent Vault wallet on Celo mainnet</p>
          <p className="break-all font-mono text-sm">{address}</p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => navigator.clipboard?.writeText(address).then(() => setCopied(true), () => setCopied(false))}
          >
            <Copy aria-hidden className="size-4" /> {copied ? "Copied" : "Copy address"}
          </Button>
          {balances ? (
            <div className="text-sm">
              <p>
                Balance <span className="text-lg font-semibold">{usdt(balances.total)}</span>
                {balances.total < 0.2 && <span className="ml-2 font-medium text-bad-fg">Low: add funds</span>}
              </p>
              <p className="text-muted">
                USD₮ {balances.USDT.toFixed(3)} · USDC {balances.USDC.toFixed(3)} · USA₮ {balances.USAT.toFixed(3)} · read live from Celo
              </p>
            </div>
          ) : (
            <p className="text-sm text-muted">Couldn&apos;t read the balance from Celo just now. Try again in a minute.</p>
          )}
        </div>
      </div>
      <Steps
        items={[
          <>On an exchange, withdraw USD₮ and choose the <strong>Celo</strong> network. Send a tiny test amount first.</>,
          "Paste the address above as the destination. 1–2 USD₮ pays for about 40–80 fare checks.",
          <>
            Just testing? Claim 0.10 USD₮ from the{" "}
            <a href={USDT_FAUCET} target="_blank" rel="noreferrer" className="font-medium text-accent underline">
              hackathon faucet
            </a>{" "}
            with code <span className="font-mono">{USDT_FAUCET_CODE}</span>.
          </>,
        ]}
      />
    </div>
  );
}
