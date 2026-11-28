import "server-only";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { newId, type DB } from "../db";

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
export function requestCode(db: DB, rawEmail: string, now = Date.now()): RequestResult {
  const email = normalizeEmail(rawEmail);
  if (!isEmail(email)) return { ok: false, reason: "invalid-email" };

  const recent = db
    .prepare("SELECT created_at FROM email_codes WHERE email = ? AND created_at > ? ORDER BY created_at DESC")
    .all(email, new Date(now - REQUEST_WINDOW_MS).toISOString()) as { created_at: string }[];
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
  db.prepare("UPDATE email_codes SET used_at = ? WHERE email = ? AND used_at IS NULL").run(created, email);
  db.prepare("INSERT INTO email_codes (id, email, code_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?)").run(
    newId("c_"),
    email,
    hashCode(email, code),
    created,
    expiresAt,
  );
  return { ok: true, code, expiresAt };
}

/** Deletes a code that could not be emailed: it can never be used, and it doesn't count toward the cooldown or limit. */
export function cancelCode(db: DB, rawEmail: string) {
  db.prepare("DELETE FROM email_codes WHERE email = ? AND used_at IS NULL").run(normalizeEmail(rawEmail));
}

export type VerifyResult =
  | { ok: true; email: string }
  | { ok: false; reason: "invalid" | "wrong" | "expired" | "too-many-attempts"; attemptsLeft?: number };

export function verifyCode(db: DB, rawEmail: string, rawCode: string, now = Date.now()): VerifyResult {
  const email = normalizeEmail(rawEmail);
  const code = rawCode.replace(/\D/g, "");
  if (!isEmail(email) || code.length !== 6) return { ok: false, reason: "invalid" };

  const row = db
    .prepare("SELECT id, code_hash, expires_at, attempts, used_at, created_at FROM email_codes WHERE email = ? ORDER BY created_at DESC LIMIT 1")
    .get(email) as CodeRow | undefined;
  if (!row || row.used_at) return { ok: false, reason: "expired" };
  if (Date.parse(row.expires_at) <= now) return { ok: false, reason: "expired" };
  if (row.attempts >= MAX_ATTEMPTS) return { ok: false, reason: "too-many-attempts" };

  const a = Buffer.from(hashCode(email, code), "hex");
  const b = Buffer.from(row.code_hash, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    const attempts = row.attempts + 1;
    db.prepare("UPDATE email_codes SET attempts = ?, used_at = CASE WHEN ? >= ? THEN ? ELSE used_at END WHERE id = ?").run(
      attempts,
      attempts,
      MAX_ATTEMPTS,
      new Date(now).toISOString(),
      row.id,
    );
    return attempts >= MAX_ATTEMPTS ? { ok: false, reason: "too-many-attempts" } : { ok: false, reason: "wrong", attemptsLeft: MAX_ATTEMPTS - attempts };
  }
  // one-time: burn it atomically (guards against two parallel submits)
  const res = db.prepare("UPDATE email_codes SET used_at = ? WHERE id = ? AND used_at IS NULL").run(new Date(now).toISOString(), row.id);
  if (res.changes !== 1) return { ok: false, reason: "expired" };
  return { ok: true, email };
}
