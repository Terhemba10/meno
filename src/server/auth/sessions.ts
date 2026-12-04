import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { newId, nowIso, one, run, type DB } from "../db";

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
  check_every_min: number;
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
  av_access_token_enc: string | null;
  av_refresh_token_enc: string | null;
  av_token_expires_at: string | null;
  av_wallet_handle: string | null;
  av_oauth_state: string | null;
  last_summary_date: string | null;
  self_agent_key_enc: string | null;
  self_agent_address: string | null;
  self_proof_expires_at: string | null;
  totp_secret_enc: string | null;
  totp_pending_enc: string | null;
  totp_on: number;
  totp_last_step: number;
  email2fa_on: number;
  twofa_fails: number;
  twofa_locked_until: string | null;
  ask_before_check: number;
  auto_checks_per_day: number;
  max_booking_usd: number | null;
  daily_summary: number | null;
  last_summary_tg_date: string | null;
};

/** The daily summary switch. Until someone chooses: on for the owner, off for everyone else. */
export const summaryOn = (u: Pick<UserRow, "email" | "daily_summary">) =>
  u.daily_summary === null || u.daily_summary === undefined ? !!process.env.OWNER_EMAIL && u.email === process.env.OWNER_EMAIL.trim().toLowerCase() : !!u.daily_summary;

/** Finds or creates the user for a verified email (or a Google account). Returns [user, isNew]. */
export async function upsertUser(db: DB, email: string, extra: { name?: string | null; googleSub?: string | null } = {}): Promise<[UserRow, boolean]> {
  const existing = await one<UserRow>(db, "SELECT * FROM users WHERE email = ?", [email]);
  if (existing) {
    if (extra.googleSub && !existing.google_sub) await run(db, "UPDATE users SET google_sub = ? WHERE id = ?", [extra.googleSub, existing.id]);
    if (extra.name && !existing.name) await run(db, "UPDATE users SET name = ? WHERE id = ?", [extra.name, existing.id]);
    return [(await one<UserRow>(db, "SELECT * FROM users WHERE id = ?", [existing.id]))!, false];
  }
  const id = newId("u_");
  // The owner's wallet address (public) can be pre-filled from env; other users paste theirs once.
  const ownerWallet =
    process.env.OWNER_EMAIL && process.env.OWNER_EMAIL.toLowerCase() === email ? (process.env.AGENT_VAULT_WALLET_ADDRESS ?? null) : null;
  await run(db, "INSERT INTO users (id, email, name, google_sub, created_at, wallet_address) VALUES (?, ?, ?, ?, ?, ?)", [
    id,
    email,
    extra.name ?? null,
    extra.googleSub ?? null,
    nowIso(),
    ownerWallet,
  ]);
  return [(await one<UserRow>(db, "SELECT * FROM users WHERE id = ?", [id]))!, true];
}

export async function createSession(db: DB, userId: string, userAgent?: string | null) {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_TTL_MS);
  await run(db, "INSERT INTO sessions (token_hash, user_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)", [
    hash(token),
    userId,
    nowIso(),
    expires.toISOString(),
    userAgent?.slice(0, 200) ?? null,
  ]);
  return { token, expires };
}

export async function userForToken(db: DB, token: string | undefined): Promise<UserRow | null> {
  if (!token) return null;
  return one<UserRow>(db, "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?", [hash(token), nowIso()]);
}

export async function deleteSession(db: DB, token: string | undefined) {
  if (token) await run(db, "DELETE FROM sessions WHERE token_hash = ?", [hash(token)]);
}

export { newId };
