import { NextResponse } from "next/server";
export const dynamic = "force-dynamic"; // never cache auth redirects
import { googleConfigured, startParams } from "@/server/auth/google";

export async function GET() {
  if (!googleConfigured()) return NextResponse.redirect(new URL("/sign-in?error=google-not-configured", process.env.APP_URL ?? "http://localhost:3000"));
  const { url, state, verifier } = startParams();
  const res = NextResponse.redirect(url);
  const opts = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/api/auth/google", maxAge: 600 };
  res.cookies.set("g_state", state, opts);
  res.cookies.set("g_verifier", verifier, opts);
  return res;
}
