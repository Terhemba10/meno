"use client";

import { useEffect, useState } from "react";
import { Timer } from "lucide-react";

/**
 * Countdown to the approval deadline. When it runs out Meno re-checks the price before
 * completing (Phase 4). `now` is pinned for sample data so the demo state is stable.
 */
export function ApprovalTimer({ deadline, startedAt, sampleNow }: { deadline: string; startedAt: string; sampleNow?: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const base = sampleNow ? new Date(sampleNow).getTime() : Date.now();
    const t0 = Date.now();
    const tick = () => setNow(base + (Date.now() - t0));
    tick();
    const h = setInterval(tick, 1000);
    return () => clearInterval(h);
  }, [sampleNow]);

  const end = new Date(deadline).getTime();
  const total = end - new Date(startedAt).getTime();
  const left = now === null ? total : Math.max(0, end - now);
  const mm = Math.floor(left / 60000);
  const ss = Math.floor((left % 60000) / 1000);
  return (
    <p className="inline-flex items-center gap-1.5 text-sm text-wait-fg" aria-live="off">
      <Timer aria-hidden className="size-4" />
      {left > 0 ? (
        <span>
          <span className="font-mono font-semibold">
            {mm}:{String(ss).padStart(2, "0")}
          </span>{" "}
          left, then Meno re-checks the price
        </span>
      ) : (
        <span>Time&apos;s up. Re-checking the price before completing.</span>
      )}
    </p>
  );
}
