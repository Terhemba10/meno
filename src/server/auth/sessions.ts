import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { newId, nowIso, type DB } from "../db";

export const SESSION_COOKIE = "meno_session";
export const SESSION_TTL_MS = 30 * 24 * 3600_000;

const hash = (t: string) => createHash("sha256").update(t).digest("hex");

export type UserRow = {
  id: string;
  email: string;
  name: string | null;
  google_sub: string | null;
  created_at: string;
  timezone: string;
  theme: "light" | "dark" | "system";
  display_currency: string;
  paused: number;
  check_interval_h: number;
  x402_daily_cap: number;
  approval_timer_min: number;
  summary_time: string;
  send_everything: number;
  llm_provider: string;
  only_book_verified: number;
  self_verified: number;
  self_agent_id: string | null;
  self_verified_name: string | null;
  self_document: string | null;
  self_verified_at: string | null;
  telegram_chat_id: string | null;
  wallet_address: string | null;
  av_connected: number;
  av_card_label: string | null;
  av_login_label: string | null;
  av_limits_confirmed: number;
  av_limit_per_tx: number | null;
  av_limit_confirm_above: number | null;
  av_limit_daily: number | null;
  av_limit_weekly: number | null;
  av_limit_monthly: number | null;
  onboarding_skipped: string;
  av_x402_card_label: string | null;
  av_x402_per_payment: number | null;
  av_x402_daily: number | null;
  av_x402_weekly: number | null;
  av_x402_monthly: number | null;
};

/** Finds or creates the user for a verified email (or a Google account). Returns [user, isNew]. */
export function upsertUser(db: DB, email: string, extra: { name?: string | null; googleSub?: string | null } = {}): [UserRow, boolean] {
  let user = db.prepare("SELECT * FROM users WHERE email = ?").get(email) as UserRow | undefined;
  if (user) {
    if (extra.googleSub && !user.google_sub) db.prepare("UPDATE users SET google_sub = ? WHERE id = ?").run(extra.googleSub, user.id);
    if (extra.name && !user.name) db.prepare("UPDATE users SET name = ? WHERE id = ?").run(extra.name, user.id);
    return [db.prepare("SELECT * FROM users WHERE id = ?").get(user.id) as UserRow, false];
  }
  const id = newId("u_");
  // The owner's wallet address (public) is pre-filled from .env.local; other users paste theirs once.
  const ownerWallet =
    process.env.OWNER_EMAIL && process.env.OWNER_EMAIL.toLowerCase() === email ? process.env.AGENT_VAULT_WALLET_ADDRESS ?? null : null;
  db.prepare("INSERT INTO users (id, email, name, google_sub, created_at, wallet_address) VALUES (?, ?, ?, ?, ?, ?)").run(
    id,
    email,
    extra.name ?? null,
    extra.googleSub ?? null,
    nowIso(),
    ownerWallet,
  );
  user = db.prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow;
  return [user, true];
}

export function createSession(db: DB, userId: string, userAgent?: string | null) {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_TTL_MS);
  db.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)").run(
    hash(token),
    userId,
    nowIso(),
    expires.toISOString(),
    userAgent?.slice(0, 200) ?? null,
  );
  return { token, expires };
}

export function userForToken(db: DB, token: string | undefined): UserRow | null {
  if (!token) return null;
  const row = db
    .prepare("SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?")
    .get(hash(token), nowIso()) as UserRow | undefined;
  return row ?? null;
}

export function deleteSession(db: DB, token: string | undefined) {
  if (token) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hash(token));
}

export { newId };
