import { NextResponse } from "next/server";
import { db } from "@/server/db";
import { handleFareCheck, livePorts, MAX_BODY, SELLER_PATH, sellerUrl } from "@/server/seller/seller";
import { ownerUpstream } from "@/server/seller/upstream";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, payment-signature, x-self-agent-address, x-self-agent-signature, x-self-agent-timestamp, x-self-agent-keytype, x-self-agent-key", "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE, Retry-After", "Cache-Control": "no-store" };

/** For agents: live fares for one route and date. Rules and examples: /agents */
export async function POST(req: Request) {
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return NextResponse.json({ error: "The body is too large." }, { status: 413, headers: CORS });
  try {
    const d = await db();
    // the RAW body: the Self signature covers its exact bytes. The public address is fixed, never taken from a header.
    const body = await req.text();
    const ip = req.headers.get("x-vercel-forwarded-for") ?? req.headers.get("x-real-ip") ?? "unknown";
    const a = await handleFareCheck(d, livePorts(ownerUpstream(d)), { headers: req.headers, url: sellerUrl(), body, ip });
    return NextResponse.json(a.body, { status: a.status, headers: { ...CORS, ...a.headers } });
  } catch {
    return NextResponse.json({ error: "Something went wrong. Nothing was charged unless your wallet shows it." }, { status: 500, headers: CORS });
  }
}
export function GET() {
  return NextResponse.json({ service: "Meno fare check", method: "POST", path: SELLER_PATH, price: "0.03 USD₮ on Celo", free: "5 checks a day per person with Self Agent ID", docs: "/agents" }, { headers: CORS });
}
export const OPTIONS = () => new NextResponse(null, { status: 204, headers: { ...CORS, "Access-Control-Allow-Methods": "GET, POST, OPTIONS" } });
