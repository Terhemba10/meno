import { NextResponse } from "next/server";
import { searchAirports } from "@/server/airports";
import { getCurrentUser } from "@/server/auth/current";

export async function GET(req: Request) {
  if (!(await getCurrentUser())) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const q = new URL(req.url).searchParams.get("q") ?? "";
  return NextResponse.json({ results: searchAirports(q.slice(0, 60)) });
}
