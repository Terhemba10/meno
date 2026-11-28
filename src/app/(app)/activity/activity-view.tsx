"use client";

import { useState } from "react";
import { Mail, Search, Send } from "lucide-react";
import { Badge, EmptyState } from "@/components/ui";
import { Tabs } from "@/components/tabs";
import { ActivityList } from "@/components/activity-list";
import { inputCls } from "@/components/forms";
import type { ActivityItem, NotificationItem } from "@/lib/sample-data";
import { dateTime } from "@/lib/format";

const STATUS: Record<NotificationItem["status"], { tone: "ok" | "watch" | "wait" | "idle"; label: string }> = {
  sent: { tone: "ok", label: "Sent" },
  queued: { tone: "watch", label: "Queued" },
  "failed-retrying": { tone: "wait", label: "Failed, retrying" },
  "in-summary": { tone: "idle", label: "In daily summary" },
};

export function ActivityView({ items, notes, initialTab }: { items: ActivityItem[]; notes: NotificationItem[]; initialTab?: string }) {
  const [q, setQ] = useState("");
  const s = q.trim().toLowerCase();
  const filtered = s
    ? items.filter((a) => [a.txHash, a.reference, a.title, a.detail].some((v) => v?.toLowerCase().includes(s)))
    : items;

  return (
    <Tabs
      label="Activity"
      initial={initialTab === "notifications" ? "notifications" : "timeline"}
      tabs={[
        {
          key: "timeline",
          label: "Timeline",
          content: (
            <div className="space-y-4">
              <div className="relative max-w-md">
                <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                <label htmlFor="act-q" className="sr-only">
                  Search by tx hash or booking reference
                </label>
                <input id="act-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tx hash or booking reference" className={`${inputCls} pl-9`} />
              </div>
              {filtered.length ? (
                <ActivityList items={filtered} />
              ) : (
                <EmptyState icon={Search} title="Nothing matches" body={`No activity matches “${q}”. Try the first few characters of a tx hash, or a reference like BKG-…`} />
              )}
            </div>
          ),
        },
        {
          key: "notifications",
          label: "Notifications",
          count: notes.length,
          content: (
            <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
              {notes.map((n) => (
                <li key={n.id} className="flex flex-wrap items-center gap-3 p-4">
                  {n.channel === "telegram" ? <Send aria-hidden className="size-4 text-muted" /> : <Mail aria-hidden className="size-4 text-muted" />}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{n.title}</p>
                    <p className="text-sm text-muted">
                      {n.channel === "telegram" ? "Telegram" : "Email"} · {dateTime(n.at)} UTC
                    </p>
                  </div>
                  <Badge tone={n.priority === "important" ? "wait" : "idle"}>{n.priority === "important" ? "Important" : "Routine"}</Badge>
                  <Badge tone={STATUS[n.status].tone}>{STATUS[n.status].label}</Badge>
                </li>
              ))}
            </ul>
          ),
        },
      ]}
    />
  );
}
