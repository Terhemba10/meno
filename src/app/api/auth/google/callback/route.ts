import { NextResponse, type NextRequest } from "next/server";
export const dynamic = "force-dynamic"; // never cache auth redirects
import { exchange, googleConfigured } from "@/server/auth/google";
import { db } from "@/server/db";
import { upsertUser } from "@/server/auth/sessions";
import { startSession } from "@/server/auth/current";
import { logAndNotify } from "@/server/events";
import { describeAgent } from "@/server/ua";

export async function GET(req: NextRequest) {
  const base = process.env.APP_URL ?? "http://localhost:3000";
  const fail = (e: string) => NextResponse.redirect(new URL(`/sign-in?error=${e}`, base));
  if (!googleConfigured()) return fail("google-not-configured");

  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const saved = req.cookies.get("g_state")?.value;
  const verifier = req.cookies.get("g_verifier")?.value;
  if (!code || !state || !saved || state !== saved || !verifier) return fail("google-failed");

  const g = await exchange(code, verifier).catch(() => null);
  if (!g) return fail("google-failed");

  const [user, isNew] = await upsertUser((await db()), g.email, { name: g.name, googleSub: g.sub });
  if (user.google_sub && user.google_sub !== g.sub) return fail("google-failed");
  const ua = req.headers.get("user-agent");
  await startSession(user.id, ua);
  const how = `Google${ua ? ` · ${describeAgent(ua)}` : ""}`;
  await logAndNotify(
    await db(),
    user.id,
    { kind: "account_new_signin", title: isNew ? "Account created" : "New sign-in", detail: `Signed in with ${how}`, tone: "idle" },
    { title: isNew ? "Welcome to Meno" : "New sign-in to Meno", body: `Someone signed in to your Meno account with ${how}. If this wasn't you, sign out everywhere and contact us.`, link: `${base}/activity` },
  );
  const res = NextResponse.redirect(new URL(isNew ? "/get-started" : "/", base));
  res.cookies.delete({ name: "g_state", path: "/api/auth/google" });
  res.cookies.delete({ name: "g_verifier", path: "/api/auth/google" });
  return res;
}
