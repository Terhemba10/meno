import "server-only";
import { EVENTS, type EventKind } from "@/lib/events";
import { newId, nowIso, type DB } from "./db";
import { hideHandles } from "./repo";
import type { InStatement } from "@libsql/client";

/**
 * Notification queue. Every completed activity is queued here with its priority; the dispatcher
 * (Phase 5) sends Telegram/email and retries failures. Messages never contain card numbers,
 * passwords, keys or ID details.
 */
export type Notice = { kind: EventKind; title: string; body: string; link?: string; mock?: boolean; approvalId?: string; linkLabel?: string; priority?: "important" | "routine" };

export const priorityOf = (kind: EventKind) => EVENTS.find((e) => e.kind === kind)?.priority ?? "important";

export function noticeStmts(userId: string, n: Notice, activityId: string | null = null): InStatement[] {
  const p = n.priority ?? priorityOf(n.kind);
  const at = nowIso();
  const row = (channel: "telegram" | "email") => ({
    sql: `INSERT INTO notifications (id, user_id, activity_id, channel, priority, title, status, created_at, mock, payload)
          VALUES (?, ?, ?, ?, ?, ?, 'queued', ?, ?, ?)`,
    args: [newId("n_"), userId, activityId, channel, p, n.title, at, n.mock ? 1 : 0, JSON.stringify({ kind: n.kind, body: hideHandles(n.body), link: n.link ?? null, approvalId: n.approvalId ?? null, linkLabel: n.linkLabel ?? null })],
  });
  return [row("telegram"), row("email")];
}

export async function enqueue(db: DB, userId: string, n: Notice, activityId: string | null = null) {
  await db.batch(noticeStmts(userId, n, activityId), "write");
}
