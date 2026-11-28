import { NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { db } from "@/server/db";
import { dispatch, sendDailySummaries } from "@/server/dispatch";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(req: Request) {
  const want = process.env.CRON_SECRET, got = req.headers.get("x-cron-secret");
  if (!want || want.length < 32 || !got) return false;
  return timingSafeEqual(createHash("sha256").update(got).digest(), createHash("sha256").update(want).digest());
}

/** For the external scheduler (hourly): retries queued alerts and sends daily summaries that are due. No payments. */
export async function POST(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const d = await db();
  const sent = await dispatch(d, { limit: 40 });
  const summaries = await sendDailySummaries(d);
  return NextResponse.json({ ok: true, sent, summaries: summaries.filter((s) => s.sent).length });
}
