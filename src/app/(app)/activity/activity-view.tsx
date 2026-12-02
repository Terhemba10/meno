"use client";

import { useState } from "react";
import { Mail, Search, Send, Activity as ActivityIcon, Bell } from "lucide-react";
import { Badge, EmptyState } from "@/components/ui";
import { Tabs } from "@/components/tabs";
import { ActivityList, type ActivityView as Item } from "@/components/activity-list";
import { inputCls } from "@/components/forms";
import { dateTime } from "@/lib/format";

export type NoteView = {
  id: string;
  channel: "telegram" | "email";
  priority: "important" | "routine";
  title: string;
  status: "queued" | "sent" | "failed-retrying" | "failed" | "in-summary" | "undeliverable";
  created_at: string;
  sample: number;
  last_error?: string | null;
  mock?: number;
};

const STATUS: Record<NoteView["status"], { tone: "ok" | "watch" | "wait" | "idle" | "bad"; label: string }> = {
  sent: { tone: "ok", label: "Sent" },
  queued: { tone: "watch", label: "Queued" },
  "failed-retrying": { tone: "wait", label: "Failed, retrying" },
  failed: { tone: "bad", label: "Failed" },
  "in-summary": { tone: "idle", label: "In daily summary" },
  undeliverable: { tone: "idle", label: "Not delivered" },
};

export function ActivityView({ items, notes, initialTab, timeZone }: { items: Item[]; notes: NoteView[]; initialTab?: string; timeZone: string }) {
  const [q, setQ] = useState("");
  const s = q.trim().toLowerCase();
  const filtered = s ? items.filter((a) => [a.tx_hash, a.reference, a.title, a.detail].some((v) => v?.toLowerCase().includes(s))) : items;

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
              {items.length === 0 ? (
                <EmptyState icon={ActivityIcon} title="No activity yet" body="Every fare check, x402 payment, Agent Vault sign-in and approval will appear here." />
              ) : filtered.length ? (
                <ActivityList items={filtered} timeZone={timeZone} />
              ) : (
                <EmptyState icon={Search} title="Nothing matches" body={`No activity matches “${q}”. Try the first few characters of a tx hash, or a booking reference.`} />
              )}
            </div>
          ),
        },
        {
          key: "notifications",
          label: "Notifications",
          count: notes.length,
          content: notes.length ? (
            <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
              {notes.map((n) => (
                <li key={n.id} className="flex flex-wrap items-center gap-3 p-4">
                  {n.channel === "telegram" ? <Send aria-hidden className="size-4 shrink-0 text-muted" /> : <Mail aria-hidden className="size-4 shrink-0 text-muted" />}
                  <div className="min-w-[70%] flex-1 sm:min-w-0">
                    <p className="text-sm font-medium [overflow-wrap:anywhere]">{n.title}</p>
                    <p className="text-sm text-muted">
                      {n.channel === "telegram" ? "Telegram" : "Email"} · {dateTime(n.created_at, timeZone)}
                    </p>
                  </div>
                  {n.sample ? <Badge tone="idle">Sample data</Badge> : null}
                  <Badge tone={n.priority === "important" ? "wait" : "idle"}>{n.priority === "important" ? "Important" : "Routine"}</Badge>
                  {n.mock ? <Badge tone="wait">MOCK</Badge> : null}
                  <Badge tone={STATUS[n.status].tone}>{n.status === "undeliverable" && n.last_error ? n.last_error : STATUS[n.status].label}</Badge>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={Bell} title="No notifications yet" body="Every Telegram and email alert will be logged here." />
          ),
        },
      ]}
    />
  );
}
