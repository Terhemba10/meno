import Link from "next/link";
import { ArrowRight, CheckCircle2, ExternalLink } from "lucide-react";
import { Card, CardHeader, LinkButton, Meter, SampleBadge, Stat, StatusBadge, TrustBadge } from "@/components/ui";
import { OnboardingChecklist } from "@/components/onboarding-checklist";
import { ActivityList } from "@/components/activity-list";
import { activity, bookings, onboarding, spend, toCurrency, trips, wallet } from "@/lib/sample-data";
import { dateTime, money, usdt } from "@/lib/format";

export const metadata = { title: "Overview" };

export default function OverviewPage() {
  const pending = bookings.filter((b) => b.status === "approval");
  const allDone = onboarding.every((s) => s.done);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TrustBadge />
        <SampleBadge />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <Stat label="Trips watched" value={trips.filter((t) => t.status !== "paused").length} hint={`${trips.length} trips in total`} />
        </Card>
        <Card>
          <Stat label="Waiting for your approval" value={pending.length} tone={pending.length ? "wait" : undefined} hint={pending.length ? "Approve in Agent Vault" : "Nothing waiting"} />
        </Card>
        <Card>
          <Stat label="x402 spend today" value={usdt(spend.todayUsdt)} hint={`Cap ${usdt(spend.capUsdt)} · ${usdt(spend.perCallUsdt)} per check`} />
          <div className="mt-3">
            <Meter value={spend.todayUsdt} max={spend.capUsdt} label="x402 spend today against daily cap" />
          </div>
        </Card>
        <Card>
          <Stat label="Wallet balance" value={usdt(wallet.balanceUsdt)} hint={`About ${Math.floor(wallet.balanceUsdt / spend.perCallUsdt)} fare checks left`} />
        </Card>
      </div>

      {pending.length > 0 && (
        <Card className="border-wait-dot/50">
          <CardHeader title="Waiting for you" sub="Your approval in Agent Vault is the payment. Meno can't pay without it." />
          <ul className="space-y-3">
            {pending.map((b) => (
              <li key={b.id} className="flex flex-col gap-3 rounded-lg bg-wait-bg p-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-wait-fg">
                    {b.route} · {money(b.totalUsd)}
                  </p>
                  <p className="text-sm text-wait-fg">
                    {b.airline} {b.flight} · departs {dateTime(b.depart, b.tz)} local
                  </p>
                </div>
                <LinkButton href="/approvals" className="w-full sm:w-auto">
                  Review & approve <ArrowRight aria-hidden className="size-4" />
                </LinkButton>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Best fare per trip" sub="Cheapest valid fare by total price (with bags and fees) against your range" action={<Link href="/fare-watch" className="text-sm font-medium text-accent hover:underline">Fare watch</Link>} />
          <ul className="divide-y divide-border">
            {trips.map((t) => {
              const best = t.bestUsd;
              const span = t.maxUsd * 1.15 - t.minUsd * 0.85;
              const pos = (v: number) => `${Math.max(0, Math.min(100, ((v - t.minUsd * 0.85) / span) * 100))}%`;
              const over = best !== null && best > t.maxUsd;
              const deal = best !== null && best <= t.minUsd;
              return (
                <li key={t.id} className="py-4 first:pt-0 last:pb-0">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <p className="font-medium">
                      {t.from.code} → {t.to.code}
                      <span className="ml-2 text-sm font-normal text-muted">{t.name}</span>
                    </p>
                    <span className="flex-1" />
                    {deal ? <StatusBadge status="great-deal" /> : <StatusBadge status={t.status} />}
                  </div>
                  <div className="relative h-8" aria-hidden>
                    <div className="absolute inset-x-0 top-3 h-2 rounded-full bg-surface-2" />
                    <div className="absolute top-3 h-2 rounded-full bg-accent-soft" style={{ left: pos(t.minUsd), right: `calc(100% - ${pos(t.maxUsd)})` }} />
                    {best !== null && (
                      <div className={`absolute top-1 size-6 -translate-x-1/2 rounded-full border-2 border-surface ${over ? "bg-bad-dot" : "bg-accent"}`} style={{ left: pos(best) }} />
                    )}
                  </div>
                  <p className="text-sm text-muted">
                    Best <span className="font-semibold text-fg">{best !== null ? money(best) : "none yet"}</span>
                    {best !== null && t.currency !== "USD" && <> ({money(toCurrency(best, t.currency), t.currency)})</>} · range {money(t.minUsd)}–{money(t.maxUsd)}
                    {over && <span className="text-bad-fg"> · over your max, not booked</span>}
                  </p>
                </li>
              );
            })}
          </ul>
        </Card>

        {allDone ? (
          <Card>
            <CardHeader title="All set" />
            <p className="flex items-center gap-2 text-sm text-ok-fg">
              <CheckCircle2 aria-hidden className="size-5" /> Meno is ready to book for you.
            </p>
          </Card>
        ) : (
          <OnboardingChecklist steps={onboarding} />
        )}
      </div>

      <Card>
        <CardHeader
          title="Latest activity"
          action={
            <Link href="/activity" className="inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline">
              All activity <ExternalLink aria-hidden className="size-3.5" />
            </Link>
          }
        />
        <ActivityList items={activity.slice(0, 5)} />
      </Card>
    </div>
  );
}
