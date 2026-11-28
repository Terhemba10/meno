import { CalendarCheck } from "lucide-react";
import { Card, EmptyState, PageIntro, SampleBadge, StatusBadge } from "@/components/ui";
import { Tabs } from "@/components/tabs";
import { ApprovalTimer } from "@/components/approval-timer";
import { bookings, type Booking, type BookingStatus } from "@/lib/sample-data";
import { dateTime, money } from "@/lib/format";

export const metadata = { title: "Bookings" };

const TABS: { key: BookingStatus; label: string; empty: string }[] = [
  { key: "prepared", label: "Prepared", empty: "Nothing prepared. Meno prepares a booking when a fare fits your rules." },
  { key: "approval", label: "Waiting approval", empty: "Nothing is waiting for you." },
  { key: "approved", label: "Approved", empty: "No approved bookings in progress." },
  { key: "booked", label: "Booked", empty: "No tickets booked yet." },
  { key: "blocked", label: "Blocked", empty: "Nothing blocked. Agent Vault blocks a payment that's over your limit." },
  { key: "denied", label: "Denied", empty: "You haven't denied anything." },
];

function BookingRow({ b }: { b: Booking }) {
  return (
    <Card className={b.status === "blocked" ? "border-bad-dot/50" : undefined}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">
            {b.route} · {b.airline} {b.flight}
          </p>
          <p className="text-sm text-muted">Departs {dateTime(b.depart, b.tz)} local · via {b.site} · paid with {b.card} through Agent Vault</p>
        </div>
        <div className="text-right">
          <p className="text-lg font-semibold">{money(b.totalUsd)}</p>
          <StatusBadge status={b.status} />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        {b.reference && (
          <span>
            Booking reference <span className="font-mono font-semibold">{b.reference}</span>
          </span>
        )}
        {b.reason && <span className={b.status === "blocked" ? "font-medium text-bad-fg" : "text-muted"}>{b.reason}</span>}
        {b.status === "approval" && b.approvalDeadline && <ApprovalTimer deadline={b.approvalDeadline} startedAt={b.preparedAt} sampleNow="2026-11-28T20:52:00Z" />}
        <span className="text-muted">Prepared {dateTime(b.preparedAt)} UTC</span>
      </div>
    </Card>
  );
}

export default function BookingsPage() {
  return (
    <div>
      <PageIntro right={<SampleBadge />}>Every booking Meno prepared and what happened to it. Only your approval in Agent Vault pays.</PageIntro>
      <Tabs
        label="Booking status"
        initial="approval"
        tabs={TABS.map((t) => {
          const list = bookings.filter((b) => b.status === t.key);
          return {
            key: t.key,
            label: t.label,
            count: list.length,
            content: list.length ? (
              <ul className="space-y-4">
                {list.map((b) => (
                  <li key={b.id}>
                    <BookingRow b={b} />
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon={CalendarCheck} title={t.label} body={t.empty} />
            ),
          };
        })}
      />
    </div>
  );
}
