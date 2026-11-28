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
  // Phase 4: pick due trips (per user check interval, daily x402 cap, paused users skipped),
  // run the agent loop for a small batch, and return a summary.
  return NextResponse.json({ ok: true, ran: false, reason: "Agent loop not built yet." });
}

export function GET() {
  return NextResponse.json({ error: "method not allowed" }, { status: 405, headers: { Allow: "POST" } });
}
