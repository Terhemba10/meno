import { NextResponse } from "next/server";
import { publicInfo } from "@/lib/about";

/** Public facts only: no account data. */
export const GET = () => NextResponse.json(publicInfo(), { headers: { "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*" } });
