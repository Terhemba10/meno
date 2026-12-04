import { after, NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";

/**
 * POST /api/cron/check-fares — called by an external scheduler (set up later).
 * Auth: header `x-cron-secret: <CRON_SECRET>`. Anything else gets 401.
 * SCHEDULER_ENABLED=1 turns it on. Free Kiwi.com checks run on each user's own interval. Paid x402 checks run
 * only inside that user's own "Automatic paid checks per day" (0 = never).
 */
export const maxDuration = 60; // well under Vercel's limit; each run handles a small batch of trips

function authorized(req: Request) {
  const want = process.env.CRON_SECRET;
  const got = req.headers.get("x-cron-secret");
  if (!want || want.length < 32 || !got) return false;
  // hash both sides so lengths always match for the constant-time compare
  const a = createHash("sha256").update(got).digest();
  const b = createHash("sha256").update(want).digest();
  return timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (process.env.SCHEDULER_ENABLED !== "1") {
    return NextResponse.json({ ok: true, ran: false, reason: "Scheduler is off." });
  }
  // the answer goes out at once (schedulers give up after 30 s); the checks run right after it
  after(async () => {
    const { db } = await import("@/server/db");
    const { startRun } = await import("@/server/agent/runner");
    const { kiwiPausedUntil, takeDue } = await import("@/server/agent/auto");
    const d = await db();
    const { dispatch, sendDailySummaries } = await import("@/server/dispatch");
    // first, so a long round of fare checks can never push the daily summary past the run's time limit
    await sendDailySummaries(d).catch(() => {});
    const started = Date.now();
    if (!(await kiwiPausedUntil(d)))
      while (Date.now() - started < 35_000) {
        const [due] = await takeDue(d, 1);
        if (!due) break;
        await startRun(d, due.user, { trigger: "cron", llm: null, tripIds: [due.tripId], budgetMs: 45_000 - (Date.now() - started) }).catch(() => {});
      }
    await dispatch(d, { limit: 40 }).catch(() => {});
  });
  return NextResponse.json({ ok: true, ran: true }, { status: 202 });
}

export function GET() {
  return NextResponse.json({ error: "method not allowed" }, { status: 405, headers: { Allow: "POST" } });
}
