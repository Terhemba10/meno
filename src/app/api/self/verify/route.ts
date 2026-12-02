import { NextResponse } from "next/server";
import { verifySignedRequest } from "@/server/self";

export const dynamic = "force-dynamic";

/**
 * Public: verifies a request signed with a Self Agent ID (x-self-agent-* headers) against the
 * on-chain Self registry. Meno uses it to prove its own signed requests; any agent can call it.
 */
export async function POST(req: Request) {
  const body = await req.text();
  try {
    const r = await verifySignedRequest(req.headers, "POST", req.url, body);
    return NextResponse.json(r, { status: r.valid ? 200 : 401, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ valid: false, error: "Couldn't check the signature just now" }, { status: 502 });
  }
}
