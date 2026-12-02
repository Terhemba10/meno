import { CalendarCheck } from "lucide-react";
import { Badge, Card, EmptyState, PageIntro, StatusBadge } from "@/components/ui";
import { Tabs } from "@/components/tabs";
import { ApprovalTimer } from "@/components/approval-timer";
import { requireUser } from "@/server/auth/current";
import { db } from "@/server/db";
import { listBookings, type BookingRow } from "@/server/repo";
import { flightSearchLink, listCheckouts, safeLink } from "@/server/agent/checkout";
import { BookThis } from "./book-this";
import { dateTime, money } from "@/lib/format";

export const metadata = { title: "Bookings" };

const TABS: { key: BookingRow["status"]; label: string; empty: string }[] = [
  { key: "prepared", label: "Prepared", empty: "Nothing prepared. Meno prepares a booking when a fare fits your rules." },
  { key: "approval", label: "Waiting for approval", empty: "Nothing is waiting for you." },
  { key: "approved", label: "Approved", empty: "No approved bookings in progress." },
  { key: "booked", label: "Booked", empty: "No tickets booked yet." },
  { key: "blocked", label: "Blocked", empty: "Nothing blocked. Agent Vault blocks a payment that's over your limit." },
  { key: "denied", label: "Denied", empty: "You haven't denied anything." },
];

function BookingRowView({ b, tz }: { b: BookingRow; tz: string }) {
  return (
    <Card className={b.status === "blocked" ? "border-bad-dot/50" : undefined}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">
            {b.route} · {b.airline} {b.flight} {b.sample ? <Badge tone="idle">Sample data</Badge> : null}
          </p>
          <p className="text-sm text-muted">
            {b.depart && <>Departs {dateTime(b.depart, b.tz ?? "UTC")} local · </>}via {b.site ?? "—"} · paid with {b.card_label ?? "AV-CARD"} through Agent Vault
          </p>
        </div>
        <div className="text-right">
          <p className="text-lg font-semibold">{money(b.total_usd)}</p>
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
        {b.status === "approval" && b.approval_deadline && <ApprovalTimer deadline={b.approval_deadline} startedAt={b.prepared_at} />}
        <span className="text-muted">Prepared {dateTime(b.prepared_at, tz)}</span>
      </div>
    </Card>
  );
}

export const maxDuration = 60;

export default async function BookingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const d = await db();
  const all = await listBookings(d, user.id);
  const sp = await searchParams;
  const pre = typeof sp.book === "string" && typeof sp.usd === "string" ? { kind: "flight", url: safeLink(typeof sp.link === "string" ? sp.link : "") ?? (/^[A-Z]{3}$/.test(String(sp.from)) && /^[A-Z]{3}$/.test(String(sp.to)) && /^\d{4}-\d{2}-\d{2}$/.test(String(sp.day)) ? flightSearchLink(String(sp.from), String(sp.to), String(sp.day)) : ""), title: sp.book.slice(0, 80), usd: sp.usd } : undefined;
  const firstWithItems = TABS.find((t) => all.some((b) => b.status === t.key))?.key ?? "approval";
  return (
    <div>
      <PageIntro>Meno finds the deal and asks you. You book and pay on the site yourself.</PageIntro>
      <BookThis max={user.max_booking_usd ?? null} start={pre} rows={(await listCheckouts(d, user.id)).map((c) => ({ id: c.id, kind: c.kind, title: c.title, usd: c.expected_usd, stage: c.stage, url: c.url, detail: c.detail, reference: c.reference }))} />
      <Tabs
        label="Booking status"
        initial={all.some((b) => b.status === "approval") ? "approval" : firstWithItems}
        tabs={TABS.map((t) => {
          const list = all.filter((b) => b.status === t.key);
          return {
            key: t.key,
            label: t.label,
            count: list.length,
            content: list.length ? (
              <ul className="space-y-4">
                {list.map((b) => (
                  <li key={b.id}>
                    <BookingRowView b={b} tz={user.timezone} />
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
