import "server-only";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { all, newId, one, run, type DB } from "../db";

/**
 * Email one-time codes. Rules (from the brief):
 * - 6 digits, valid 10 minutes, one-time use, only a HASH is stored
 * - max 5 wrong attempts per code, then it is burned
 * - max 3 code requests per 15 minutes per email, and a 60 s resend cooldown
 */
export const CODE_TTL_MS = 10 * 60_000;
export const MAX_ATTEMPTS = 5;
export const MAX_REQUESTS = 3;
export const REQUEST_WINDOW_MS = 15 * 60_000;
export const RESEND_COOLDOWN_MS = 60_000;

export const normalizeEmail = (e: string) => e.trim().toLowerCase();
export const isEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 254;

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET is missing or too short (set it in .env.local)");
  return s;
}
export function hashCode(email: string, code: string) {
  return createHmac("sha256", secret()).update(`${email}:${code}`).digest("hex");
}

type CodeRow = { id: string; code_hash: string; expires_at: string; attempts: number; used_at: string | null; created_at: string };

export type RequestResult =
  | { ok: true; code: string; expiresAt: string }
  | { ok: false; reason: "invalid-email" | "cooldown" | "rate-limited"; retryInSec?: number };

/** Creates a new code (the caller emails it, then forgets it). Older unused codes for the email stop working. */
export async function requestCode(db: DB, rawEmail: string, now = Date.now()): Promise<RequestResult> {
  const email = normalizeEmail(rawEmail);
  if (!isEmail(email)) return { ok: false, reason: "invalid-email" };

  const recent = await all<{ created_at: string }>(
    db,
    "SELECT created_at FROM email_codes WHERE email = ? AND created_at > ? ORDER BY created_at DESC",
    [email, new Date(now - REQUEST_WINDOW_MS).toISOString()],
  );
  if (recent.length) {
    const since = now - Date.parse(recent[0].created_at);
    if (since < RESEND_COOLDOWN_MS) return { ok: false, reason: "cooldown", retryInSec: Math.ceil((RESEND_COOLDOWN_MS - since) / 1000) };
  }
  if (recent.length >= MAX_REQUESTS) {
    const oldest = Date.parse(recent[recent.length - 1].created_at);
    return { ok: false, reason: "rate-limited", retryInSec: Math.ceil((oldest + REQUEST_WINDOW_MS - now) / 1000) };
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const created = new Date(now).toISOString();
  const expiresAt = new Date(now + CODE_TTL_MS).toISOString();
  await db.batch(
    [
      { sql: "UPDATE email_codes SET used_at = ? WHERE email = ? AND used_at IS NULL", args: [created, email] },
      { sql: "INSERT INTO email_codes (id, email, code_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?)", args: [newId("c_"), email, hashCode(email, code), created, expiresAt] },
    ],
    "write",
  );
  return { ok: true, code, expiresAt };
}

/** Deletes a code that could not be emailed: it can never be used, and it doesn't count toward the cooldown or limit. */
export async function cancelCode(db: DB, rawEmail: string) {
  await run(db, "DELETE FROM email_codes WHERE email = ? AND used_at IS NULL", [normalizeEmail(rawEmail)]);
}

export type VerifyResult =
  | { ok: true; email: string }
  | { ok: false; reason: "invalid" | "wrong" | "expired" | "too-many-attempts"; attemptsLeft?: number };

export async function verifyCode(db: DB, rawEmail: string, rawCode: string, now = Date.now()): Promise<VerifyResult> {
  const email = normalizeEmail(rawEmail);
  const code = rawCode.replace(/\D/g, "");
  if (!isEmail(email) || code.length !== 6) return { ok: false, reason: "invalid" };

  const row = await one<CodeRow>(
    db,
    "SELECT id, code_hash, expires_at, attempts, used_at, created_at FROM email_codes WHERE email = ? ORDER BY created_at DESC LIMIT 1",
    [email],
  );
  if (!row || row.used_at) return { ok: false, reason: "expired" };
  if (Date.parse(row.expires_at) <= now) return { ok: false, reason: "expired" };
  if (row.attempts >= MAX_ATTEMPTS) return { ok: false, reason: "too-many-attempts" };

  const a = Buffer.from(hashCode(email, code), "hex");
  const b = Buffer.from(row.code_hash, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    const attempts = row.attempts + 1;
    await run(db, "UPDATE email_codes SET attempts = ?, used_at = CASE WHEN ? >= ? THEN ? ELSE used_at END WHERE id = ?", [
      attempts,
      attempts,
      MAX_ATTEMPTS,
      new Date(now).toISOString(),
      row.id,
    ]);
    return attempts >= MAX_ATTEMPTS ? { ok: false, reason: "too-many-attempts" } : { ok: false, reason: "wrong", attemptsLeft: MAX_ATTEMPTS - attempts };
  }
  // one-time: burn it atomically (guards against two parallel submits)
  const res = await run(db, "UPDATE email_codes SET used_at = ? WHERE id = ? AND used_at IS NULL", [new Date(now).toISOString(), row.id]);
  if (res.changes !== 1) return { ok: false, reason: "expired" };
  return { ok: true, email };
}
