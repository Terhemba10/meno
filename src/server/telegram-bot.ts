import "server-only";
import { timingSafeEqual, createHash } from "node:crypto";
import { one, run, type DB } from "./db";
import { activityStmt } from "./repo";
import { noticeStmts } from "./notify";
import { decide, type Approval } from "./approvals";
import { redeemLinkToken, sendTelegram, tgCall } from "./telegram";

/** Webhook calls must carry X-Telegram-Bot-Api-Secret-Token (set with setWebhook). */
export function webhookAuthorized(header: string | null) {
  const want = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!want || !header) return false;
  const a = createHash("sha256").update(header).digest();
  const b = createHash("sha256").update(want).digest();
  return timingSafeEqual(a, b);
}

type Update = {
  message?: { chat: { id: number; type: string }; text?: string; from?: { first_name?: string } };
  callback_query?: { id: string; data?: string; from?: { id: number }; message?: { chat: { id: number } } };
};

const userByChat = (db: DB, chatId: string) => one<{ id: string; paused: number }>(db, "SELECT id, paused FROM users WHERE telegram_chat_id = ?", [chatId]);

async function setPaused(db: DB, userId: string, paused: boolean) {
  await db.batch(
    [
      { sql: "UPDATE users SET paused = ? WHERE id = ?", args: [paused ? 1 : 0, userId] },
      activityStmt(userId, { kind: paused ? "meno_paused" : "meno_resumed", title: paused ? "Meno paused (from Telegram)" : "Meno resumed (from Telegram)", tone: paused ? "idle" : "watch" }),
    ],
    "write",
  );
}

/**
 * Handles one update. Returns what it did (for tests). Unknown chats are ignored silently,
 * except a /start with a valid one-time token, which links that chat to the token's account.
 */
export async function handleUpdate(db: DB, u: Update, send: (chatId: string, html: string) => Promise<unknown> = sendTelegram, onApproved?: (a: Approval) => void): Promise<string> {
  if (u.callback_query) {
    const chat = u.callback_query.message?.chat.id;
    // private chats only: the person pressing must be the linked chat itself
    const owner = chat && u.callback_query.from?.id === chat ? await userByChat(db, String(chat)) : null;
    if (!owner) return "ignored-unknown-chat";
    if (u.callback_query.data === "pause") {
      await setPaused(db, owner.id, true);
      await tgCall("answerCallbackQuery", { callback_query_id: u.callback_query.id, text: "Meno is paused. Send /resume to start again." });
      return "paused";
    }
    const ap = /^ap:([\w-]{1,40}):([yn])$/.exec(u.callback_query.data ?? "");
    if (ap) {
      const r = await decide(db, owner.id, ap[1], ap[2] === "y" ? "approve" : "decline", "telegram");
      const text = { approved: "Approved once. Meno is doing it now.", declined: "Declined. Nothing will be paid.", expired: "This ran out. Meno will ask again.", already: "You already answered this.", unknown: "This question isn't for this chat." }[r.state];
      await tgCall("answerCallbackQuery", { callback_query_id: u.callback_query.id, text });
      if (r.state === "approved" || r.state === "declined") await send(String(chat), text);
      if (r.state === "approved") onApproved?.(r.approval);
      return `approval-${r.state}`;
    }
    return "ignored-callback";
  }
  const m = u.message;
  if (!m?.text || m.chat.type !== "private") return "ignored";
  const chatId = String(m.chat.id);
  const [cmd, arg] = m.text.trim().split(/\s+/, 2);

  if (cmd === "/start" && arg) {
    const userId = await redeemLinkToken(db, arg);
    if (!userId) {
      await send(chatId, "That link has expired or was already used. Open Meno → Get started → Connect Telegram to get a new one.");
      return "bad-token";
    }
    await db.batch(
      [
        { sql: "UPDATE users SET telegram_chat_id = NULL WHERE telegram_chat_id = ? AND id != ?", args: [chatId, userId] },
        { sql: "UPDATE users SET telegram_chat_id = ? WHERE id = ?", args: [chatId, userId] },
        activityStmt(userId, { kind: "account_telegram_connected", title: "Telegram connected", detail: "Alerts will arrive here instantly.", tone: "ok" }),
        ...noticeStmts(userId, { kind: "account_telegram_connected", title: "Telegram connected ✓", body: "You'll get Meno alerts here: important ones with sound, routine ones silently. Tap ⏸ Pause Meno on any alert to pause everything." }),
      ],
      "write",
    );
    return "linked";
  }

  const owner = await userByChat(db, chatId);
  if (!owner) return "ignored-unknown-chat"; // never reply to, or act for, chats that aren't linked

  if (cmd === "/pause") {
    await setPaused(db, owner.id, true);
    await send(chatId, "⏸ Meno is paused. No fare checks or payments until you send /resume.");
    return "paused";
  }
  if (cmd === "/resume") {
    await setPaused(db, owner.id, false);
    await send(chatId, "▶️ Meno resumed. Fare checks run on your schedule again.");
    return "resumed";
  }
  if (cmd === "/status") {
    const n = await one<{ trips: number; waiting: number }>(
      db,
      "SELECT (SELECT COUNT(*) FROM trips WHERE user_id = ? AND sample = 0 AND status != 'paused') AS trips, (SELECT COUNT(*) FROM bookings WHERE user_id = ? AND status = 'approval') AS waiting",
      [owner.id, owner.id],
    );
    await send(chatId, `${owner.paused ? "⏸ Paused" : "👀 Watching"} · ${n?.trips ?? 0} ${n?.trips === 1 ? "trip" : "trips"} · ${n?.waiting ?? 0} waiting for your approval.`);
    return "status";
  }
  await send(chatId, "Commands: /status, /pause, /resume. Alerts arrive here automatically.");
  return "help";
}

export async function unlinkTelegram(db: DB, userId: string) {
  await run(db, "UPDATE users SET telegram_chat_id = NULL WHERE id = ?", [userId]);
}
