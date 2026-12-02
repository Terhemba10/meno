"use server";

import { after } from "next/server";
import { db } from "@/server/db";
import { approvalById, decide, linkValid } from "@/server/approvals";

export async function decideByLinkAction(link: { id: string; d: string; e: string; s: string }): Promise<string> {
  const { id, d, e, s } = { id: String(link.id), d: String(link.d), e: String(link.e), s: String(link.s) };
  if (!linkValid(id, d, e, s)) return "This link has run out.";
  const database = await db();
  const a = await approvalById(database, id);
  if (!a) return "This link has run out.";
  const r = await decide(database, a.user_id, id, d, "email");
  if (r.state === "approved") {
    after(async () => {
      const { carryOut } = await import("@/server/agent/carry-out");
      await carryOut(database, r.approval).catch(() => {});
    });
    return "Approved. Meno is doing it now. See Activity for the result.";
  }
  return r.state === "declined" ? "Declined. Nothing will be paid." : r.state === "expired" ? "This link has run out." : "This was already answered.";
}
