import Link from "next/link";
import { Moon, Pause, Pencil, Plane, Plus, Trash2 } from "lucide-react";
import { Card, EmptyState, LinkButton, PageIntro, SampleBadge, StatusBadge } from "@/components/ui";
import { toCurrency, trips } from "@/lib/sample-data";
import { dateTime, money } from "@/lib/format";

export const metadata = { title: "Trips" };

export default function TripsPage() {
  return (
    <div>
      <PageIntro
        right={
          <div className="flex items-center gap-2">
            <SampleBadge />
            <LinkButton href="/trips/new">
              <Plus aria-hidden className="size-4" /> New trip
            </LinkButton>
          </div>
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
          {trips.map((t) => (
            <li key={t.id}>
              <Card className="h-full">
                <div className="flex flex-wrap items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-lg font-semibold">
                      {t.from.city} ({t.from.code}) → {t.to.city} ({t.to.code})
                    </p>
                    <p className="text-sm text-muted">
                      {t.name} · {t.persona}
                    </p>
                  </div>
                  <StatusBadge status={t.status} />
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-muted">Dates</dt>
                    <dd>
                      {t.dateFrom.slice(5)} to {t.dateTo.slice(5)}
                      {t.tripType === "round" && t.returnFrom && <> · back {t.returnFrom.slice(5)}</>}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">Travellers</dt>
                    <dd>
                      {t.adults} adult · {t.cabin}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">Rules</dt>
                    <dd>
                      ≤{t.maxStops} stop · ≤{t.maxLayoverH}h layover
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">Night window</dt>
                    <dd className="inline-flex items-center gap-1">
                      <Moon aria-hidden className="size-3.5" /> {t.nightFrom}–{t.nightTo} {t.from.code} time
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">Price range</dt>
                    <dd>
                      {money(t.minUsd)}–{money(t.maxUsd)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">Best so far</dt>
                    <dd className="font-semibold">
                      {t.bestUsd !== null ? (
                        <>
                          {money(t.bestUsd)}
                          {t.currency !== "USD" && <span className="font-normal text-muted"> · {money(toCurrency(t.bestUsd, t.currency), t.currency)}</span>}
                        </>
                      ) : (
                        "—"
                      )}
                    </dd>
                  </div>
                </dl>
                <p className="mt-3 text-sm text-muted">Last check {dateTime(t.lastCheck)} UTC</p>

                <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-4">
                  <LinkButton href="/trips/new" variant="secondary">
                    <Pencil aria-hidden className="size-4" /> Edit
                  </LinkButton>
                  <button type="button" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-medium hover:bg-surface-2">
                    <Pause aria-hidden className="size-4" /> {t.status === "paused" ? "Resume" : "Pause"}
                  </button>
                  <button type="button" className="inline-flex min-h-10 items-center gap-2 rounded-lg px-4 text-sm font-medium text-bad-fg hover:bg-bad-bg">
                    <Trash2 aria-hidden className="size-4" /> Delete
                  </button>
                  <span className="flex-1" />
                  <Link href="/fare-watch" className="self-center text-sm font-medium text-accent hover:underline">
                    Price history
                  </Link>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
