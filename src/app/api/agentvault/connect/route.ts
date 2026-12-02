import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth/current";
import { db } from "@/server/db";
import { authorizeUrl } from "@/server/agent/av-oauth";

export const dynamic = "force-dynamic";

/** Starts "Connect Agent Vault" for the signed-in user (opened in a popup by the wizard). */
export async function GET() {
  const base = process.env.APP_URL ?? "http://localhost:3000";
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/sign-in", base));
  try {
    return NextResponse.redirect(await authorizeUrl(await db(), user.id), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.redirect(new URL(`/agentvault-connected?error=failed`, base));
  }
}
