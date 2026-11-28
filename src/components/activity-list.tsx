import clsx from "clsx";
import { Ban, CheckCircle2, Clock, Coins, KeyRound, Search, XCircle, Info, type LucideIcon } from "lucide-react";
import type { ActivityItem } from "@/lib/sample-data";
import { dateTime, shortHash } from "@/lib/format";
import { Badge } from "@/components/ui";

const ICON: Partial<Record<ActivityItem["kind"], LucideIcon>> = {
  x402_payment: Coins,
  av_signin: KeyRound,
  approval_needed: Clock,
  blocked_by_limit: Ban,
  booking_confirmed: CheckCircle2,
  approval_denied: XCircle,
  cheapest_found: Search,
  fare_check_done: Search,
};

const dotCls = {
  watch: "bg-watch-bg text-watch-fg",
  wait: "bg-wait-bg text-wait-fg",
  ok: "bg-ok-bg text-ok-fg",
  bad: "bg-bad-bg text-bad-fg",
  idle: "bg-idle-bg text-idle-fg",
};

export function ActivityList({ items, sample = true }: { items: ActivityItem[]; sample?: boolean }) {
  return (
    <ol className="space-y-1">
      {items.map((a) => {
        const Icon = ICON[a.kind] ?? Info;
        return (
          <li key={a.id} className="flex gap-3 rounded-lg p-2">
            <span className={clsx("mt-0.5 grid size-9 shrink-0 place-items-center rounded-full", dotCls[a.tone])}>
              <Icon aria-hidden className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <p className={clsx("text-sm font-semibold", a.tone === "bad" && "text-bad-fg")}>{a.title}</p>
                <time className="text-sm text-muted" dateTime={a.at}>
                  {dateTime(a.at)} UTC
                </time>
              </div>
              <p className="text-sm text-muted">{a.detail}</p>
              {(a.txHash || a.reference) && (
                <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                  {a.txHash &&
                    (sample ? (
                      // sample hashes are fake: shown, never linked
                      <span className="font-mono text-muted" title="Sample hash — not a real transaction">
                        tx {shortHash(a.txHash, 8, 6)} <Badge tone="idle">sample, no link</Badge>
                      </span>
                    ) : (
                      <a className="font-mono text-accent hover:underline" href={`https://celoscan.io/tx/${a.txHash}`} target="_blank" rel="noreferrer">
                        Celoscan {shortHash(a.txHash, 8, 6)}
                      </a>
                    ))}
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
