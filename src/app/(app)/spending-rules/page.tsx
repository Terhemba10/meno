import { ExternalLink, Lock, ShieldCheck } from "lucide-react";
import { Card, CardHeader, Meter, PageIntro, SampleBadge, TrustBadge } from "@/components/ui";
import { agentVaultLimits as L, spend } from "@/lib/sample-data";
import { AGENT_VAULT_DASHBOARD } from "@/lib/setup-steps";
import { money, usdt } from "@/lib/format";

export const metadata = { title: "Spending rules" };

export default function SpendingRulesPage() {
  const rows: [string, string, string][] = [
    ["Per transaction", money(L.perTransaction), "Anything above this is blocked by Agent Vault. Nothing is paid."],
    ["Require confirmation above", money(L.confirmAbove), "Above this, the payment waits for your yes in Agent Vault."],
    ["Daily", money(L.daily), "Total card spend per day"],
    ["Weekly", money(L.weekly), "Total card spend per week"],
    ["Monthly (last 30 days)", money(L.monthly), "Total card spend over 30 days"],
  ];
  return (
    <div className="space-y-6">
      <PageIntro right={<SampleBadge />}>
        Two separate budgets: Agent Vault limits your card (flights), and Meno&apos;s own daily cap limits the few cents it spends on fare checks.
      </PageIntro>

      <Card>
        <CardHeader
          title={
            <span className="inline-flex items-center gap-2">
              <ShieldCheck aria-hidden className="size-5" /> Agent Vault card limits
            </span>
          }
          sub={`${L.card} · ${L.cardLabel} · read-only. Change them in Agent Vault.`}
          action={
            <a href={AGENT_VAULT_DASHBOARD} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg hover:bg-accent-hover">
              Open Agent Vault dashboard <ExternalLink aria-hidden className="size-4" />
            </a>
          }
        />
        <dl className="divide-y divide-border">
          {rows.map(([k, v, hint]) => (
            <div key={k} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-3">
              <dt className="w-56 text-sm font-medium">{k}</dt>
              <dd className="w-24 text-lg font-semibold">{v}</dd>
              <dd className="flex-1 text-sm text-muted">{hint}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 rounded-lg bg-wait-bg p-3 text-sm text-wait-fg">
          Practice mode: with a {money(L.perTransaction)} per-transaction limit, every real fare is blocked, so you can safely see Meno handle “Blocked: over your limit”.
        </p>
        <p className="mt-2 text-sm text-muted">These are the values you told Meno. Agent Vault doesn&apos;t let apps read limits, but it enforces them on every payment.</p>
      </Card>

      <Card>
        <CardHeader title="Meno's daily x402 cap" sub="Paid fare checks stop for the day when this is reached, and you get an alert." />
        <div className="flex flex-wrap items-end gap-6">
          <div>
            <p className="text-sm text-muted">Spent today</p>
            <p className="text-2xl font-semibold">{usdt(spend.todayUsdt)}</p>
          </div>
          <div>
            <p className="text-sm text-muted">Daily cap</p>
            <p className="text-2xl font-semibold">{usdt(spend.capUsdt)}</p>
          </div>
          <div>
            <p className="text-sm text-muted">Per fare check</p>
            <p className="text-2xl font-semibold">{usdt(spend.perCallUsdt)}</p>
          </div>
        </div>
        <div className="mt-4">
          <Meter value={spend.todayUsdt} max={spend.capUsdt} label="x402 spend today against cap" />
        </div>
        <p className="mt-2 text-sm text-muted">
          {Math.floor((spend.capUsdt - spend.todayUsdt) / spend.perCallUsdt)} checks left today. Change the cap in Settings.
        </p>
      </Card>

      <p className="flex items-center gap-2 text-sm text-muted">
        <Lock aria-hidden className="size-4" /> Flights are paid by your card through Agent Vault, never from the USD₮ wallet.
      </p>
      <TrustBadge />
    </div>
  );
}
