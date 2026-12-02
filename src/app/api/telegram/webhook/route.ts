import { NextResponse, after } from "next/server";
import { db } from "@/server/db";
import { handleUpdate, webhookAuthorized } from "@/server/telegram-bot";
import { dispatch } from "@/server/dispatch";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // an approved action runs after the answer to Telegram

/** Telegram → Meno. Only accepted with the secret header; always answers 200 so Telegram doesn't retry. */
export async function POST(req: Request) {
  if (!webhookAuthorized(req.headers.get("x-telegram-bot-api-secret-token"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const d = await db();
  try {
    const what = await handleUpdate(d, await req.json(), undefined, (a) =>
      after(async () => {
        const { carryOut } = await import("@/server/agent/carry-out");
        await carryOut(d, a).catch(() => {});
      }),
    );
    if (what === "linked") await dispatch(d, { limit: 5 });
  } catch {
    /* swallow: Telegram must get a 200 */
  }
  return NextResponse.json({ ok: true });
}
