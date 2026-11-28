import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/server/auth/current";
import { db } from "@/server/db";
import { completeAuthorization, detect } from "@/server/agent/av-oauth";
import { logActivity } from "@/server/repo";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const base = process.env.APP_URL ?? "http://localhost:3000";
  const done = (q: string) => NextResponse.redirect(new URL(`/agentvault-connected?${q}`, base), { headers: { "Cache-Control": "no-store" } });
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/sign-in", base));
  const url = new URL(req.url);
  const err = url.searchParams.get("error");
  if (err) return done(`error=${encodeURIComponent(err)}`);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) return done("error=missing_code");
  try {
    const d = await db();
    await completeAuthorization(d, user, code, state);
    const fresh = await import("@/server/repo").then((m) => m.getUser(d, user.id));
    const s = await detect(d, fresh!);
    await logActivity(d, user.id, { kind: "av_signin", title: "Agent Vault connected", detail: s.accessChosen ? "Meno can now see placeholders for your card, logins and wallet." : "Next: choose what Meno may use in Agent Vault (Connected apps).", tone: "watch" });
    if (s.accessChosen) return done("ok=1");
    // straight to Agent Vault's "choose what Meno may use" page for THIS connection (not the dashboard home)
    if (s.accessUrl) return NextResponse.redirect(s.accessUrl, { headers: { "Cache-Control": "no-store" } });
    return done("ok=1&access=pending");
  } catch (e) {
    return done(`error=${encodeURIComponent((e as Error).message.slice(0, 160))}`);
  }
}
