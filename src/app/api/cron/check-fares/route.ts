import { NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";

/**
 * POST /api/cron/check-fares — called by an external scheduler (set up later).
 * Auth: header `x-cron-secret: <CRON_SECRET>`. Anything else gets 401.
 * The scheduler is OFF: until SCHEDULER_ENABLED=1 (Phase 4, with the owner's OK for paid
 * x402 calls), this route does no work and makes no payment.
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
    return NextResponse.json({ ok: true, ran: false, reason: "Scheduler is off. Live fare checks are coming soon." });
  }
  // due users: not paused, with at least one active trip not checked within their interval; a small batch per call
  const { db, all } = await import("@/server/db");
  const { startRun } = await import("@/server/agent/runner");
  const d = await db();
  const users = await all<import("@/server/auth/sessions").UserRow>(
    d,
    `SELECT u.* FROM users u WHERE u.paused = 0 AND EXISTS (
       SELECT 1 FROM trips t WHERE t.user_id = u.id AND t.sample = 0 AND t.status != 'paused'
       AND (t.last_checked_at IS NULL OR t.last_checked_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-' || u.check_interval_h || ' hours')))
     ORDER BY u.id LIMIT 5`,
  );
  const started = Date.now();
  const results: { user: string; summary: string }[] = [];
  for (const u of users) {
    if (Date.now() - started > 40_000) break;
    const r = await startRun(d, u, { trigger: "cron", budgetMs: Math.max(5_000, 45_000 - (Date.now() - started)) });
    results.push({ user: u.id.slice(0, 6), summary: r.summary });
  }
  await (await import("@/server/dispatch")).dispatch(d, { limit: 40 }).catch(() => {});
  return NextResponse.json({ ok: true, ran: true, users: results.length, results });
}

export function GET() {
  return NextResponse.json({ error: "method not allowed" }, { status: 405, headers: { Allow: "POST" } });
}
