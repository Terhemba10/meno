import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth/current";
import { db } from "@/server/db";
import { detect } from "@/server/agent/av-oauth";

export const dynamic = "force-dynamic";

/** Read-only: what Meno can see in the user's Agent Vault (labels only). The wizard polls this. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const s = await detect(await db(), user);
  return NextResponse.json(s, { headers: { "Cache-Control": "no-store" } });
}
