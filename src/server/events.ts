import "server-only";
import type { DB } from "./db";
import { activityStmt, type ActivityInput } from "./repo";
import { noticeStmts } from "./notify";
import { dispatch } from "./dispatch";
import type { EventKind } from "@/lib/events";

/** Logs an activity, queues its Telegram/email alerts (by the event's priority) and sends them now. */
export async function logAndNotify(db: DB, userId: string, a: ActivityInput & { kind: EventKind }, notice: { title: string; body: string; link?: string }) {
  const act = activityStmt(userId, a);
  const actId = (act as { args: unknown[] }).args[0] as string;
  await db.batch([act, ...noticeStmts(userId, { kind: a.kind, ...notice }, actId)], "write");
  await dispatch(db, { userId, limit: 10 }).catch(() => {});
}
