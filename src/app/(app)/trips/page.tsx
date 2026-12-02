import Link from "next/link";
import { Moon, Plane, Plus } from "lucide-react";
import { Badge, Card, EmptyState, LinkButton, PageIntro, StatusBadge } from "@/components/ui";
import { TripActions } from "./trip-actions";
import { requireUser } from "@/server/auth/current";
import { db } from "@/server/db";
import { bestFare, lastCheck, listTrips } from "@/server/repo";
import { dateTime, money } from "@/lib/format";

export const metadata = { title: "Trips" };

const fmt = (d: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(d + "T00:00:00Z"));

export default async function TripsPage() {
  const user = await requireUser();
  const d = await db();
  const trips = await listTrips(d, user.id);
  const extra = await Promise.all(trips.map(async (t) => ({ best: await bestFare(d, user.id, t.id), check: await lastCheck(d, user.id, t.id) })));
  return (
    <div>
      <PageIntro
        right={
          <LinkButton href="/trips/new">
            <Plus aria-hidden className="size-4" /> New trip
          </LinkButton>
        }
      >
        Set a trip once. Meno watches every trip on its own and asks you before it pays.
      </PageIntro>

      {trips.length === 0 ? (
        <EmptyState
          icon={Plane}
          title="No trips yet. Create your first."
          body="Tired after work, busy with exams, or booking for your mum? Tell Meno the route, dates and budget once. It watches the fares and alerts you the moment the cheapest one fits."
          action={<LinkButton href="/trips/new">Create a trip</LinkButton>}
        />
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {trips.map((t, i) => {
            const { best, check } = extra[i];
            return (
              <li key={t.id}>
                <Card className="h-full">
                  <div className="flex flex-wrap items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-lg font-semibold">
                        {t.from_city} ({t.from_code}) → {t.to_city} ({t.to_code})
                      </p>
                      <p className="text-sm text-muted">{t.name}</p>
                    </div>
                    {t.sample ? <Badge tone="idle">Sample data</Badge> : null}
                    <StatusBadge status={t.status} />
                  </div>

                  <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
                    <div>
                      <dt className="text-muted">Depart</dt>
                      <dd>
                        {fmt(t.date_from)} – {fmt(t.date_to)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t.trip_type === "round" ? "Return" : "Trip"}</dt>
                      <dd>{t.trip_type === "round" && t.return_from && t.return_to ? `${fmt(t.return_from)} – ${fmt(t.return_to)}` : "One-way"}</dd>
                    </div>
                    <div>
                      <dt className="text-muted">Travellers</dt>
                      <dd>
                        {t.adults} adult{t.adults > 1 ? "s" : ""} · {t.cabin}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">Rules</dt>
                      <dd>
                        {t.max_stops === 0 ? "Direct" : `≤${t.max_stops} stop${t.max_stops > 1 ? "s" : ""}`} · ≤{t.max_layover_h}h layover
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">Night window</dt>
                      <dd className="inline-flex items-center gap-1">
                        {t.night_from ? (
                          <>
                            <Moon aria-hidden className="size-3.5" /> {t.night_from}–{t.night_to} {t.from_code} time
                          </>
                        ) : (
                          "Any time"
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">Price range ({t.currency})</dt>
                      <dd>
                        {money(t.min_price, t.currency)}–{money(t.max_price, t.currency)}
                      </dd>
                    </div>
                  </dl>
                  <p className="mt-3 text-sm text-muted">
                    Best so far <span className="font-semibold text-fg">{best !== null ? money(best) : "—"}</span> ·{" "}
                    {check ? `last check ${dateTime(check.at, user.timezone)}` : "not checked yet"}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-4">
                    <TripActions id={t.id} paused={t.status === "paused"} />
                    <span className="flex-1" />
                    <Link href="/fare-watch" className="inline-flex min-h-9 items-center self-center text-sm font-medium text-accent hover:underline">
                      Price history
                    </Link>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
