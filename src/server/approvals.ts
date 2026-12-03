import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { all, newId, nowIso, one, run, type DB } from "./db";
import { activityStmt } from "./repo";
import { noticeStmts } from "./notify";

/**
 * Approve / Decline for ONE action (a paid fare check, one "Book this" deal, or one payment to Nigeria).
 * Works from Telegram (only the linked chat), from email (signed links, 30 minutes, one use) and in the app.
 * An approval is used up by the one run it was given for. Agent Vault's own approvals (new seller, card,
 * security code) can't be given here: those always happen in Agent Vault.
 */
export const APPROVAL_TTL_MS = 30 * 60_000;
export type ApprovalKind = "fare_check" | "booking" | "checkout" | "payout";
export type Approval = {
  id: string; user_id: string; kind: ApprovalKind; trip_id: string; title: string; body: string; payload: string | null;
  status: "pending" | "approved" | "declined" | "used"; created_at: string; expires_at: string; decided_at: string | null; via: string | null;
};
export type Decision = "approve" | "decline";

/* ---------------- signed email links ---------------- */
function sign(id: string, d: Decision, exp: number) {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET missing");
  return createHmac("sha256", s).update(`approval:${id}:${d}:${exp}`).digest("base64url");
}
export function decisionUrl(base: string, a: Pick<Approval, "id" | "expires_at">, d: Decision) {
  const exp = Date.parse(a.expires_at);
  return `${base}/decide?id=${a.id}&d=${d}&e=${exp}&s=${sign(a.id, d, exp)}`;
}
export function linkValid(id: string, d: string, e: string, s: string, now = Date.now()): d is Decision {
  if ((d !== "approve" && d !== "decline") || !/^\d{13}$/.test(e) || Number(e) <= now) return false;
  const want = Buffer.from(sign(id, d, Number(e)));
  const got = Buffer.from(s);
  return want.length === got.length && timingSafeEqual(want, got);
}

/* ---------------- asking ---------------- */
/** Asks once: an open question for the same trip and action is not asked again. */
export async function askApproval(db: DB, userId: string, a: { kind: ApprovalKind; tripId: string; title: string; body: string; payload?: unknown }, now = Date.now()): Promise<Approval> {
  const open = await one<Approval>(db, "SELECT * FROM action_approvals WHERE user_id = ? AND kind = ? AND trip_id = ? AND status = 'pending' AND expires_at > ?", [userId, a.kind, a.tripId, new Date(now).toISOString()]);
  if (open) return open;
  const id = newId("ap_");
  const at = new Date(now).toISOString();
  const act = activityStmt(userId, { kind: "approval_needed", title: a.title, detail: a.body, tone: "wait", tripId: a.tripId, at });
  await db.batch(
    [
      { sql: "INSERT INTO action_approvals (id, user_id, kind, trip_id, title, body, payload, status, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)", args: [id, userId, a.kind, a.tripId, a.title, a.body, a.payload === undefined ? null : JSON.stringify(a.payload), at, new Date(now + APPROVAL_TTL_MS).toISOString()] },
      act,
      ...noticeStmts(userId, { kind: "approval_needed", title: a.title, body: a.body, approvalId: id }, (act as { args: unknown[] }).args[0] as string),
    ],
    "write",
  );
  return (await one<Approval>(db, "SELECT * FROM action_approvals WHERE id = ?", [id]))!;
}
export const openApprovals = (db: DB, userId: string) => all<Approval>(db, "SELECT * FROM action_approvals WHERE user_id = ? AND status = 'pending' AND expires_at > ? ORDER BY created_at DESC", [userId, nowIso()]);
export const approvalById = (db: DB, id: string) => one<Approval>(db, "SELECT * FROM action_approvals WHERE id = ?", [id]);
/** A "no" counts for the same time as a "yes", so Meno doesn't ask again straight away. */
export async function recentlyDeclined(db: DB, userId: string, kind: ApprovalKind, tripId: string, now = Date.now()) {
  return !!(await one(db, "SELECT id FROM action_approvals WHERE user_id = ? AND kind = ? AND trip_id = ? AND status = 'declined' AND decided_at > ?", [userId, kind, tripId, new Date(now - APPROVAL_TTL_MS).toISOString()]));
}

/* ---------------- deciding and using ---------------- */
export type DecideResult = { state: "approved" | "declined"; approval: Approval } | { state: "expired" | "already" | "unknown" };
/** The first answer counts. `userId` is the account that is answering (the linked chat, the session, or the link's owner). */
export async function decide(db: DB, userId: string, id: string, d: Decision, via: "telegram" | "email" | "app", now = Date.now()): Promise<DecideResult> {
  const a = await one<Approval>(db, "SELECT * FROM action_approvals WHERE id = ? AND user_id = ?", [id, userId]);
  if (!a) return { state: "unknown" };
  const at = new Date(now).toISOString();
  const status = d === "approve" ? "approved" : "declined";
  const r = await run(db, "UPDATE action_approvals SET status = ?, decided_at = ?, via = ? WHERE id = ? AND user_id = ? AND status = 'pending' AND expires_at > ?", [status, at, via, id, userId, at]);
  if (r.changes !== 1) return { state: a.status === "pending" ? "expired" : "already" };
  if (a.kind === "checkout" && status === "declined") await run(db, "UPDATE checkouts SET stage = 'declined', detail = 'You declined it.', updated_at = ? WHERE id = ? AND user_id = ? AND stage = 'asked'", [at, a.trip_id, userId]);
  if (a.kind === "payout" && status === "declined") await run(db, "UPDATE payouts SET stage = 'declined', detail = 'You declined it.', v = v + 1, updated_at = ? WHERE id = ? AND user_id = ? AND stage = 'asked'", [at, a.trip_id, userId]);
  const where = { telegram: "Telegram", email: "email", app: "Meno" }[via];
  await db.execute(activityStmt(userId, { kind: d === "approve" ? "approval_received" : "approval_denied", title: `${d === "approve" ? "Approved" : "Declined"} in ${where}`, detail: a.title, tone: d === "approve" ? "ok" : "idle", tripId: a.trip_id, at }));
  return { state: status, approval: { ...a, status } };
}

/** Uses an approval up. True for exactly one caller, only before it runs out. */
export async function takeApproval(db: DB, userId: string, kind: ApprovalKind, tripId: string, now = Date.now()) {
  const at = new Date(now).toISOString();
  const a = await one<Approval>(db, "SELECT * FROM action_approvals WHERE user_id = ? AND kind = ? AND trip_id = ? AND status = 'approved' AND expires_at > ? ORDER BY created_at LIMIT 1", [userId, kind, tripId, at]);
  if (!a) return null;
  return (await run(db, "UPDATE action_approvals SET status = 'used' WHERE id = ? AND status = 'approved'", [a.id])).changes === 1 ? a : null;
}
/** Nothing was paid: the same approval may be used again until it runs out. */
export const returnApproval = (db: DB, id: string) => run(db, "UPDATE action_approvals SET status = 'approved' WHERE id = ? AND status = 'used'", [id]);
