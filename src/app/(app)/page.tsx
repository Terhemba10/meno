import Link from "next/link";
import { ArrowRight, ExternalLink, Plane } from "lucide-react";
import { Card, CardHeader, EmptyState, LinkButton, Meter, Stat, StatusBadge, TrustBadge, Badge } from "@/components/ui";
import { OnboardingChecklist } from "@/components/onboarding-checklist";
import { ActivityList } from "@/components/activity-list";
import { SampleToggle } from "@/components/sample-toggle";
import { TravelHeader } from "@/components/travel-header";
import { requireUser } from "@/server/auth/current";
import { db } from "@/server/db";
import { bestFare, hasSample, listActivity, listBookings, listTrips, x402SpentToday } from "@/server/repo";
import { overMaxBooking } from "@/server/user-limits";
import { tripBudgetsUsd, verdictUsd } from "@/server/budget";
import { setupState } from "@/server/setup";
import { walletBalances } from "@/server/celo";
import { SETUP_STEPS } from "@/lib/setup-steps";
import { dateTime, money, usdt } from "@/lib/format";
import { FLIGHTS_X402_PRICE } from "@/lib/celo";

export const metadata = { title: "Overview" };

export default async function OverviewPage() {
  const user = await requireUser();
  const d = (await db());
  const [setup, bal] = await Promise.all([setupState(d, user), walletBalances(user.wallet_address)]);
  const trips = await listTrips(d, user.id);
  const bests = await Promise.all(trips.map((t) => bestFare(d, user.id, t.id)));
  const budgets = await tripBudgetsUsd(d, trips);
  const pending = (await listBookings(d, user.id, "approval")).filter((b) => !overMaxBooking(user, b.total_usd));
  const activity = await listActivity(d, user.id, { limit: 5 });
  const spent = await x402SpentToday(d, user.id);
  const sample = await hasSample(d, user.id);
  const steps = SETUP_STEPS.map((s) => ({ key: s.key, label: s.label, done: setup[s.key] === "done", href: `/get-started?step=${s.key}`, hint: setup[s.key] === "skipped" ? "Skipped for now" : undefined }));
  const allDone = steps.every((s) => s.done);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TrustBadge />
        <SampleToggle has={sample} />
      </div>

      <TravelHeader
        name={user.name?.split(" ")[0] ?? null}
        line={pending.length ? "A booking is waiting for your approval." : trips.length ? "Meno is watching your fares. You'll hear from us when one fits." : "Tell Meno where and when. It watches the fares for you."}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <Stat label="Trips watched" value={trips.filter((t) => t.status !== "paused").length} hint={`${trips.length} trip${trips.length === 1 ? "" : "s"} in total`} />
        </Card>
        <Card>
          <Stat label="Waiting for your approval" value={pending.length} tone={pending.length ? "wait" : undefined} hint={pending.length ? "Approve in Agent Vault" : "Nothing waiting"} />
        </Card>
        <Card>
          <Stat label="x402 spend today" value={usdt(spent)} hint={`Cap ${usdt(user.x402_daily_cap)} · ${usdt(FLIGHTS_X402_PRICE)} per check`} />
          <div className="mt-3">
            <Meter value={spent} max={user.x402_daily_cap || 0.25} label="x402 spend today against daily cap" />
          </div>
        </Card>
        <Card>
          <Stat
            label="Wallet balance"
            value={bal ? usdt(bal.total) : "—"}
            tone={bal && bal.total < 0.2 ? "bad" : undefined}
            hint={bal ? `About ${Math.floor(bal.total / FLIGHTS_X402_PRICE)} fare checks` : user.wallet_address ? "Couldn't read Celo just now" : "Add your wallet address"}
          />
        </Card>
      </div>

      {pending.length > 0 && (
        <Card className="border-wait-dot/50">
          <CardHeader title="Waiting for you" sub="Meno asks before it does anything. You book and pay for flights yourself." />
          <ul className="space-y-3">
            {pending.map((b) => (
              <li key={b.id} className="flex flex-col gap-3 rounded-lg bg-wait-bg p-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-wait-fg">
                    {b.route} · {money(b.total_usd)} {b.sample ? <Badge tone="idle">Sample data</Badge> : null}
                  </p>
                  <p className="text-sm text-wait-fg">
                    {b.airline} {b.flight} {b.depart && <>· departs {dateTime(b.depart, b.tz ?? "UTC")} local</>}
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
          <CardHeader
            title="Best fare per trip"
            sub="The cheapest valid fare by total price, against your budget"
            action={trips.length ? <Link href="/fare-watch" className="inline-flex min-h-9 items-center text-sm font-medium text-accent hover:underline">Fare watch</Link> : undefined}
          />
          {trips.length === 0 ? (
            <EmptyState
              icon={Plane}
              title="No trips yet. Create your first."
              body="Set the route, dates and budget once. Meno watches the fares and alerts you the moment the cheapest one fits."
              action={<LinkButton href="/trips/new">Create a trip</LinkButton>}
            />
          ) : (
            <ul className="divide-y divide-border">
              {trips.map((t, i) => {
                const best = bests[i];
                // the fare is in USD and the budget in the trip's currency: compare and draw both in USD
                const b = budgets[t.id];
                const lo = b ? b.min * 0.85 : 0, span = b ? b.max * 1.15 - lo : 1;
                const pos = (v: number) => `${Math.max(0, Math.min(100, ((v - lo) / span) * 100))}%`;
                const verdict = best !== null && b ? verdictUsd(best, b) : null;
                const over = verdict === "over-budget";
                const deal = verdict === "great-deal";
                return (
                  <li key={t.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <p className="font-medium">
                        {t.from_code} → {t.to_code}
                        <span className="ml-2 text-sm font-normal text-muted">{t.name}</span>
                      </p>
                      {t.sample ? <Badge tone="idle">Sample data</Badge> : null}
                      <span className="flex-1" />
                      {deal ? <StatusBadge status="great-deal" /> : <StatusBadge status={t.status} />}
                    </div>
                    {b && (
                      <div className="relative h-8" aria-hidden>
                        <div className="absolute inset-x-0 top-3 h-2 rounded-full bg-surface-2" />
                        <div className="absolute top-3 h-2 rounded-full bg-accent-soft" style={{ left: pos(b.min), right: `calc(100% - ${pos(b.max)})` }} />
                        {best !== null && <div className={`absolute top-1 size-6 -translate-x-1/2 rounded-full border-2 border-surface ${over ? "bg-bad-dot" : "bg-accent"}`} style={{ left: pos(best) }} />}
                      </div>
                    )}
                    <p className="text-sm text-muted">
                      Best <span className="font-semibold text-fg">{best !== null ? money(best) : "none yet"}</span> · range {money(t.min_price, t.currency)}–{money(t.max_price, t.currency)}
                      {t.currency !== "USD" && (b ? <> (about {money(b.min)}–{money(b.max)})</> : <> (no exchange rate right now, so no comparison)</>)}
                      {over && <span className="text-bad-fg"> · over your max, not booked</span>}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {!allDone && <OnboardingChecklist steps={steps} />}
      </div>

      <Card>
        <CardHeader
          title="Latest activity"
          action={
            <Link href="/activity" className="inline-flex min-h-9 items-center gap-1 text-sm font-medium text-accent hover:underline">
              All activity <ExternalLink aria-hidden className="size-3.5" />
            </Link>
          }
        />
        {activity.length ? <ActivityList items={activity} timeZone={user.timezone} /> : <p className="text-sm text-muted">Nothing yet. Every step Meno takes will show up here.</p>}
      </Card>
    </div>
  );
}
