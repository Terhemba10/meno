import { CheckCircle2, XCircle } from "lucide-react";
import { Card, CardHeader, PageIntro, SampleBadge, StatusBadge } from "@/components/ui";
import { FareChart } from "@/components/fare-chart";
import { fareHistory, latestFares, trips } from "@/lib/sample-data";
import { durationMins, money, timeOnly, dateOnly } from "@/lib/format";

export const metadata = { title: "Fare watch" };

export default function FareWatchPage() {
  return (
    <div className="space-y-6">
      <PageIntro right={<SampleBadge />}>
        The cheapest valid fare per check, by total price with bags and fees. The dashed lines are your budget.
      </PageIntro>

      {trips.map((t) => {
        const fares = [...(latestFares[t.id] ?? [])].sort((a, b) => a.baseUsd + a.bagsUsd + a.feesUsd - (b.baseUsd + b.bagsUsd + b.feesUsd));
        const cheapestValid = fares.find((f) => f.valid);
        return (
          <Card key={t.id}>
            <CardHeader
              title={`${t.from.code} → ${t.to.code} · ${t.name}`}
              sub={`Range ${money(t.minUsd)}–${money(t.maxUsd)} · night window ${t.nightFrom}–${t.nightTo} ${t.from.code} time`}
              action={<StatusBadge status={t.status} />}
            />
            <FareChart data={fareHistory[t.id] ?? []} min={t.minUsd} max={t.maxUsd} label={`Cheapest fare over time, ${t.from.code} to ${t.to.code}`} />

            {fares.length > 0 && (
              <div className="mt-6 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <caption className="mb-2 text-left text-sm text-muted">Fares from the last check, cheapest total first</caption>
                  <thead className="text-muted">
                    <tr className="border-b border-border">
                      <th className="py-2 pr-4 font-medium">Flight</th>
                      <th className="py-2 pr-4 font-medium">Departs ({t.from.code} time)</th>
                      <th className="py-2 pr-4 font-medium">Stops</th>
                      <th className="py-2 pr-4 text-right font-medium">Base</th>
                      <th className="py-2 pr-4 text-right font-medium">Bags + fees</th>
                      <th className="py-2 pr-4 text-right font-medium">Total</th>
                      <th className="py-2 font-medium">Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fares.map((f) => {
                      const total = f.baseUsd + f.bagsUsd + f.feesUsd;
                      const pick = f === cheapestValid;
                      return (
                        <tr key={f.id} className={`border-b border-border last:border-0 ${pick ? "bg-accent-soft" : ""}`}>
                          <td className="py-3 pr-4">
                            <span className="font-medium">{f.airline}</span> <span className="text-muted">{f.flight}</span>
                          </td>
                          <td className="py-3 pr-4">
                            {dateOnly(f.depart, t.from.tz)} {timeOnly(f.depart, t.from.tz)}
                          </td>
                          <td className="py-3 pr-4">{f.stops === 0 ? "Direct" : `${f.stops} · ${durationMins(f.layoverMins)}`}</td>
                          <td className="py-3 pr-4 text-right">{money(f.baseUsd)}</td>
                          <td className="py-3 pr-4 text-right">{money(f.bagsUsd + f.feesUsd)}</td>
                          <td className="py-3 pr-4 text-right font-semibold">{money(total)}</td>
                          <td className="py-3">
                            {f.valid ? (
                              <span className="inline-flex items-center gap-1 text-ok-fg">
                                <CheckCircle2 aria-hidden className="size-4" /> {pick ? "Cheapest valid" : "Valid"}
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
