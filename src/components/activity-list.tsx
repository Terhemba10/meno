import clsx from "clsx";
import { Ban, CheckCircle2, Clock, Coins, KeyRound, Plane, Search, XCircle, Info, LogIn, Pause, type LucideIcon } from "lucide-react";
import { dateTime, shortHash, celoscanTx } from "@/lib/format";
import { Badge } from "@/components/ui";

export type ActivityView = {
  id: string;
  at: string;
  kind: string;
  title: string;
  detail: string;
  tone: "watch" | "wait" | "ok" | "bad" | "idle";
  tx_hash: string | null;
  reference: string | null;
  sample: number;
};

const ICON: Record<string, LucideIcon> = {
  x402_payment: Coins,
  av_signin: KeyRound,
  approval_needed: Clock,
  blocked_by_limit: Ban,
  booking_confirmed: CheckCircle2,
  approval_denied: XCircle,
  cheapest_found: Search,
  fare_check_done: Search,
  trip_created: Plane,
  trip_updated: Plane,
  trip_deleted: Plane,
  account_new_signin: LogIn,
  meno_paused: Pause,
};

const dotCls = {
  watch: "bg-watch-bg text-watch-fg",
  wait: "bg-wait-bg text-wait-fg",
  ok: "bg-ok-bg text-ok-fg",
  bad: "bg-bad-bg text-bad-fg",
  idle: "bg-idle-bg text-idle-fg",
};

export function ActivityList({ items, timeZone = "UTC" }: { items: ActivityView[]; timeZone?: string }) {
  return (
    <ol className="space-y-1">
      {items.map((a) => {
        const Icon = ICON[a.kind] ?? Info;
        return (
          <li key={a.id} className="flex gap-3 rounded-lg p-2">
            <span className={clsx("mt-0.5 grid size-9 shrink-0 place-items-center rounded-full", dotCls[a.tone] ?? dotCls.idle)}>
              <Icon aria-hidden className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <p className={clsx("text-sm font-semibold", a.tone === "bad" && "text-bad-fg")}>{a.title}</p>
                <time className="text-sm text-muted" dateTime={a.at}>
                  {dateTime(a.at, timeZone)}
                </time>
                {a.sample ? <Badge tone="idle">Sample data</Badge> : null}
              </div>
              {a.detail && <p className="text-sm text-muted [overflow-wrap:anywhere]">{a.detail}</p>}
              {(a.tx_hash || a.reference) && (
                <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                  {a.tx_hash && !a.sample && (
                    <a className="inline-flex min-h-6 items-center font-mono text-accent hover:underline" href={celoscanTx(a.tx_hash)} target="_blank" rel="noreferrer">
                      Celoscan {shortHash(a.tx_hash, 8, 6)}
                    </a>
                  )}
                  {a.reference && <span className="font-mono">Ref {a.reference}</span>}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
