import Link from "next/link";
import { CheckCircle2, LineChart, XCircle } from "lucide-react";
import { Badge, Card, CardHeader, EmptyState, LinkButton, PageIntro, StatusBadge } from "@/components/ui";
import { FareChart } from "@/components/fare-chart";
import { requireUser } from "@/server/auth/current";
import { db } from "@/server/db";
import { nextCheck } from "@/server/agent/auto";
import { kiwiLink } from "@/server/agent/kiwi";
import { feeNote, historyNote } from "@/server/agent/price";
import { latestFares, listTrips, pastChecks } from "@/server/repo";
import { fareStats, periodLines } from "@/server/stats";
import { tripBudgetsUsd } from "@/server/budget";
import { dateOnly, dateTime, durationMins, money, timeOnly } from "@/lib/format";

export const metadata = { title: "Fare watch" };

export default async function FareWatchPage() {
  const user = await requireUser();
  const d = await db();
  const trips = await listTrips(d, user.id);
  const data = await Promise.all(trips.map(async (t) => ({ history: await pastChecks(d, user.id, t.id), fares: await latestFares(d, user.id, t.id) })));
  const budgets = await tripBudgetsUsd(d, trips); // fares are in USD, so the budget lines are too
  const stats = await fareStats(d, user.id);
  const statLines = (id?: string) => {
    const p = id ? stats.trips[id] : stats.total;
    return p ? periodLines(p, user.timezone) : ["No saved fare checks yet."];
  };
  const auto = process.env.SCHEDULER_ENABLED === "1";
  const nextLabel = (t: (typeof trips)[number]) => {
    if (user.paused) return "Meno is paused";
    if (t.status === "paused") return "this trip is paused";
    if (t.date_to < new Date().toISOString().slice(0, 10)) return "the dates have passed";
    const n = auto ? nextCheck(user.check_every_min, t) : null;
    return n === null ? "only when you press Check fares now" : n <= new Date().getTime() + 60_000 ? "in a few minutes" : dateTime(new Date(n).toISOString(), user.timezone);
  };
  if (!trips.length)
    return <EmptyState icon={LineChart} title="No fares to show yet" body="Create a trip and Meno starts watching its price. The chart fills in with every check." action={<LinkButton href="/trips/new">Create a trip</LinkButton>} />;

  return (
    <div className="space-y-6">
      <PageIntro>The cheapest valid fare per check, by total price (fare + bags + seats when the source lists them). The dashed lines are your budget (USD).</PageIntro>
      <Card>
        <CardHeader title="Checks and alerts, all trips" sub="Counted from your saved history only. Sample data and practice runs are left out." />
        <ul className="space-y-1 text-sm">
          {statLines().map((l) => <li key={l}>{l}</li>)}
        </ul>
      </Card>
      {trips.map((t, i) => {
        const { history, fares } = data[i];
        const note = historyNote(history);
        const cheapestValid = fares.find((f) => f.valid);
        return (
          <Card key={t.id}>
            <CardHeader
              title={
                <span className="inline-flex flex-wrap items-center gap-2">
                  {t.from_code} → {t.to_code} · {t.name} {t.sample ? <Badge tone="idle">Sample data</Badge> : null}
                </span>
              }
              sub={`Range ${money(t.min_price, t.currency)}–${money(t.max_price, t.currency)}${t.currency !== "USD" ? (budgets[t.id] ? ` (about ${money(budgets[t.id]!.min)}–${money(budgets[t.id]!.max)})` : " (no exchange rate right now, so no budget lines)") : ""} ·${t.night_from ? `night window ${t.night_from}–${t.night_to} ${t.from_code} time` : "any departure time"}`}
              action={<StatusBadge status={t.status} />}
            />
            {!t.sample && (
              <p className="mb-3 text-sm text-muted">
                Last checked: {t.last_checked_at ? dateTime(t.last_checked_at, user.timezone) : "not yet"} · Next check: {nextLabel(t)}
              </p>
            )}
            {!t.sample && (
              <ul aria-label="Checks and alerts for this trip" className="mb-3 space-y-1 text-sm text-muted">
                {statLines(t.id).map((l) => <li key={l}>{l}</li>)}
              </ul>
            )}
            {history.length ? (
              <>
              {(note.lowest14 || note.drop || note.rise) && (
                <p className="mb-3 flex flex-wrap gap-2">
                  {note.lowest14 && <Badge tone="ok">Lowest in 14 days</Badge>}
                  {note.drop && <Badge tone="ok">Dropped {money(note.drop)} since the last check</Badge>}
                  {note.rise && <Badge tone="wait">Up {money(note.rise)} since the last check</Badge>}
                </p>
              )}
              <FareChart data={history.map((h) => ({ day: dateTime(h.at, user.timezone), usd: h.usd }))} min={budgets[t.id]?.min ?? null} max={budgets[t.id]?.max ?? null} label={`Cheapest fare over time, ${t.from_code} to ${t.to_code}`} />
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer py-2 font-medium">Past checks ({history.length})</summary>
                <ul className="mt-2 space-y-1">
                  {[...history].reverse().slice(0, 30).map((h) => (
                    <li key={h.at} className="flex flex-wrap justify-between gap-x-4">
                      <span className="text-muted">{dateTime(h.at, user.timezone)}{h.travelDate ? ` · travel ${h.travelDate}` : ""}</span>
                      <span className="font-medium">{money(h.usd)}</span>
                    </li>
                  ))}
                </ul>
              </details>
              </>
            ) : (
              <p className="rounded-lg bg-surface-2 p-4 text-sm text-muted">No fare checks yet. The first check fills this chart.</p>
            )}

            {fares.length > 0 && (
              <div className="mt-6 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <caption className="mb-2 text-left text-sm text-muted">Fares from the last check, cheapest total first</caption>
                  <thead className="text-muted">
                    <tr className="border-b border-border">
                      <th className="py-2 pr-4 font-medium">Flight</th>
                      <th className="py-2 pr-4 font-medium">Departs ({t.from_code} time)</th>
                      <th className="py-2 pr-4 font-medium">Stops</th>
                      <th className="py-2 pr-4 text-right font-medium">Base</th>
                      <th className="py-2 pr-4 text-right font-medium">Bags + seats</th>
                      <th className="py-2 pr-4 text-right font-medium">Total</th>
                      <th className="py-2 font-medium">Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fares.map((f) => {
                      const pick = f === cheapestValid;
                      // some sources (Buy's flight search) list one price and give no layover times: say so, don't show 0
                      const meta = (() => { try { return JSON.parse(f.raw ?? "{}") as { id?: string; layovers?: unknown[]; bagsKnown?: boolean; seatsKnown?: boolean; warnings?: string[]; departLocal?: string; bookingUrl?: string | null; source?: string | null; arriveLocal?: string | null }; } catch { return {}; } })();
                      const unknown = feeNote({ bagsKnown: meta.bagsKnown ?? !String(meta.id ?? "").startsWith("buy_"), seatsKnown: meta.seatsKnown ?? !String(meta.id ?? "").startsWith("buy_") });
                      const layoverKnown = (meta.layovers?.length ?? 0) > 0 || f.layover_mins > 0;
                      return (
                        <tr key={f.id} className={`border-b border-border last:border-0 ${pick ? "bg-accent-soft" : ""}`}>
                          <td className="py-3 pr-4">
                            <span className="font-medium">{f.airline}</span> <span className="text-muted">{f.flight}</span>
                            {meta.source === "kiwi" && <span className="block text-xs text-muted">source: Kiwi.com</span>}
                            {(meta.warnings ?? []).map((w) => (
                              <span key={w} className="block text-xs text-wait-fg">{w}</span>
                            ))}
                          </td>
                          <td className="py-3 pr-4">
                            {dateOnly(f.depart, t.from_tz)} {timeOnly(f.depart, t.from_tz)}
                            {meta.arriveLocal && <span className="block text-xs text-muted">arrives {meta.arriveLocal.slice(8, 10)}/{meta.arriveLocal.slice(5, 7)} {meta.arriveLocal.slice(11, 16)} ({t.to_code} time)</span>}
                          </td>
                          <td className="py-3 pr-4">{f.stops === 0 ? "Direct" : layoverKnown ? `${f.stops} · ${durationMins(f.layover_mins)}` : `${f.stops} stop${f.stops > 1 ? "s" : ""} · layover n/a`}</td>
                          <td className="py-3 pr-4 text-right">{money(f.base, f.currency)}</td>
                          <td className="py-3 pr-4 text-right">{unknown ? <>{f.bags + f.fees > 0 ? money(f.bags + f.fees, f.currency) : null} <span className="block text-xs text-wait-fg">{unknown}</span></> : money(f.bags + f.fees, f.currency)}</td>
                          <td className="py-3 pr-4 text-right font-semibold">{money(f.total_usd)}</td>
                          <td className={`py-3 ${pick ? "text-accent-soft-fg" : ""}`}>
                            {f.valid ? (
                              <span className={`inline-flex items-center gap-1 ${pick ? "" : "text-ok-fg"}`}>
                                <CheckCircle2 aria-hidden className="size-4" /> {pick ? "Cheapest valid" : "Valid"}
                                {kiwiLink(meta.bookingUrl) && <a className="ml-2 inline-flex min-h-11 items-center font-semibold underline" href={kiwiLink(meta.bookingUrl)!} target="_blank" rel="noreferrer">Open booking link</a>}
                                {pick && !kiwiLink(meta.bookingUrl) && <Link className="ml-2 inline-flex min-h-11 items-center font-semibold underline" href={`/bookings?book=${encodeURIComponent(`${f.flight} ${t.from_code} → ${t.to_code}`)}&usd=${f.total_usd}&from=${t.from_code}&to=${t.to_code}&day=${(meta.departLocal ?? f.depart).slice(0, 10)}${meta.bookingUrl ? `&link=${encodeURIComponent(meta.bookingUrl)}` : ""}`}>Book this</Link>}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-bad-fg">
                                <XCircle aria-hidden className="size-4" /> {f.reason}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}
