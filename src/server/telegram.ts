import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { one, run, type DB } from "./db";

/**
 * Telegram (@MenoFlightBot) via the Bot API. The token stays server-side and is never logged.
 * A chat is linked to a Meno account only through a one-time /start token, so messages from
 * unknown chats are ignored and alerts only ever go to a chat its owner linked.
 */
export const BOT_USERNAME = process.env.TELEGRAM_BOT_USERNAME || "MenoFlightBot";
const api = (method: string) => `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`;

export type TgButton = { text: string; url?: string; callback_data?: string };

export async function tgCall(method: string, body: Record<string, unknown>): Promise<{ ok: boolean; status: number; description?: string; retryAfter?: number; result?: unknown }> {
  if (!process.env.TELEGRAM_BOT_TOKEN) return { ok: false, status: 0, description: "Telegram isn't configured" };
  try {
    const res = await fetch(api(method), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
    const j = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string; parameters?: { retry_after?: number }; result?: unknown };
    return { ok: !!j.ok, status: res.status, description: j.description, retryAfter: j.parameters?.retry_after, result: j.result };
  } catch (e) {
    return { ok: false, status: 0, description: (e as Error).message };
  }
}

export const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function sendTelegram(chatId: string, html: string, opts: { silent?: boolean; buttons?: TgButton[][] } = {}) {
  return tgCall("sendMessage", {
    chat_id: chatId,
    text: html,
    parse_mode: "HTML",
    disable_notification: !!opts.silent,
    link_preview_options: { is_disabled: true },
    ...(opts.buttons ? { reply_markup: { inline_keyboard: opts.buttons } } : {}),
  });
}

/* ---------- one-time link tokens ---------- */
const hash = (t: string) => createHash("sha256").update(t).digest("hex");

export async function createLinkToken(db: DB, userId: string) {
  const token = randomBytes(16).toString("hex"); // Telegram start params allow [A-Za-z0-9_-], ≤64 chars
  const now = new Date();
  await run(db, "INSERT INTO telegram_links (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)", [
    hash(token),
    userId,
    now.toISOString(),
    new Date(now.getTime() + 30 * 60_000).toISOString(),
  ]);
  return { token, url: `https://t.me/${BOT_USERNAME}?start=${token}` };
}

/** Consumes a link token (one-time, 30 min). Returns the user id, or null. */
export async function redeemLinkToken(db: DB, token: string): Promise<string | null> {
  if (!/^[a-f0-9]{32}$/.test(token)) return null;
  const row = await one<{ user_id: string; expires_at: string; used_at: string | null }>(db, "SELECT user_id, expires_at, used_at FROM telegram_links WHERE token_hash = ?", [hash(token)]);
  if (!row || row.used_at || Date.parse(row.expires_at) < Date.now()) return null;
  const r = await run(db, "UPDATE telegram_links SET used_at = ? WHERE token_hash = ? AND used_at IS NULL", [new Date().toISOString(), hash(token)]);
  return r.changes === 1 ? row.user_id : null;
}
