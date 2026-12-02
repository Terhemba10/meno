import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth/current";
import { db } from "@/server/db";
import { pollRegistration } from "@/server/self";
import { logAndNotify } from "@/server/events";

export const dynamic = "force-dynamic";

/** Polled by the My ID page while the Self QR code is shown. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const d = await db();
  try {
    const r = await pollRegistration(d, user);
    if (r.stage === "completed" && r.verified && !user.self_verified)
      await logAndNotify(d, user.id, { kind: "account_self_verified", title: "Self ID verified", detail: "Verified human owner ✓. Meno now signs its requests with your Self Agent ID.", tone: "ok" }, {
        title: "Self ID verified ✓",
        body: "You're now a verified human owner. Meno signs its requests with your Self Agent ID and checks the passenger name before booking.",
        link: `${process.env.APP_URL ?? ""}/my-id`,
      });
    return NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ stage: "error", verified: false, message: "Self didn't answer. Meno keeps trying." }, { status: 502 });
  }
}
