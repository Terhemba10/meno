import "server-only";
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { all, newId, nowIso, one, run, type DB } from "../db";
import { decrypt, encrypt } from "../crypto";
import type { UserRow } from "./sessions";

/**
 * Optional two-factor sign-in, per user:
 *   authenticator app (TOTP, RFC 6238) with 10 one-time backup codes, and/or a code by email.
 * Secrets are stored encrypted, codes only as hashes, nothing is ever logged. Every code works once.
 * Limits: 5 tries per sign-in, and 8 wrong tries per account lock the second step for 15 minutes.
 */
export const CHALLENGE_TTL_MS = 10 * 60_000;
export const MAX_TRIES = 5;
export const ACCOUNT_TRIES = 8;
export const LOCK_MS = 15 * 60_000;
export const EMAIL_SENDS = 3;
export const EMAIL_COOLDOWN_MS = 60_000;
const STEP_S = 30;

export type Factors = { totp: boolean; email: boolean };
export const factorsOf = (u: Pick<UserRow, "totp_on" | "email2fa_on">): Factors => ({ totp: !!u.totp_on, email: !!u.email2fa_on });
export const needsSecondFactor = (u: Pick<UserRow, "totp_on" | "email2fa_on">) => !!u.totp_on || !!u.email2fa_on;

/* ---------------- TOTP ---------------- */
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function toBase32(buf: Buffer) {
  let bits = "";
  for (const b of buf) bits += b.toString(2).padStart(8, "0");
  return (bits.match(/.{1,5}/g) ?? []).map((c) => B32[parseInt(c.padEnd(5, "0"), 2)]).join("");
}
export function fromBase32(s: string) {
  let bits = "";
  for (const c of s.replace(/=+$/, "").toUpperCase()) {
    const v = B32.indexOf(c);
    if (v < 0) throw new Error("bad base32");
    bits += v.toString(2).padStart(5, "0");
  }
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
}
export function totpAt(secretB32: string, step: number) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", fromBase32(secretB32)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
/** The time step the code belongs to (now ± 1 step for clock drift), or null. */
export function totpStep(secretB32: string, code: string, now = Date.now()): number | null {
  const cur = Math.floor(now / 1000 / STEP_S);
  for (const s of [cur, cur - 1, cur + 1]) if (same(totpAt(secretB32, s), code)) return s;
  return null;
}

/* ---------------- hashing ---------------- */
function mac(purpose: string, value: string) {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET missing");
  return createHmac("sha256", s).update(`2fa:${purpose}:${value}`).digest("hex");
}
const tokenHash = (t: string) => createHash("sha256").update(t).digest("hex");
const cleanBackup = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "");

/* ---------------- challenges ---------------- */
export type Challenge = {
  token_hash: string; user_id: string; purpose: "signin" | "manage"; next: string; how: string; is_new: number; expires_at: string; tries: number;
  email_hash: string | null; email_expires_at: string | null; email_sent_at: string | null; email_sends: number;
};

/** First factor passed: a short-lived ticket for the second step. It is not a session and opens nothing else. */
export async function createChallenge(db: DB, userId: string, c: { next: string; how: string; isNew: boolean }, now = Date.now()) {
  const token = randomBytes(32).toString("base64url");
  await run(db, "INSERT INTO login_challenges (token_hash, user_id, purpose, next, how, is_new, expires_at) VALUES (?, ?, 'signin', ?, ?, ?, ?)", [
    tokenHash(token), userId, c.next, c.how.slice(0, 200), c.isNew ? 1 : 0, new Date(now + CHALLENGE_TTL_MS).toISOString(),
  ]);
  return token;
}
export async function openChallenge(db: DB, token: string | undefined, now = Date.now()) {
  if (!token) return null;
  return one<Challenge>(db, "SELECT * FROM login_challenges WHERE token_hash = ? AND purpose = 'signin' AND expires_at > ? AND tries < ?", [tokenHash(token), new Date(now).toISOString(), MAX_TRIES]);
}
/** In Settings the user is already signed in: one ticket per user, renewed when it runs out. */
export async function manageChallenge(db: DB, userId: string, now = Date.now()): Promise<Challenge> {
  const key = `manage:${userId}`;
  const cur = await one<Challenge>(db, "SELECT * FROM login_challenges WHERE token_hash = ? AND expires_at > ?", [key, new Date(now).toISOString()]);
  if (cur) return cur;
  await run(db, "INSERT OR REPLACE INTO login_challenges (token_hash, user_id, purpose, next, how, is_new, expires_at) VALUES (?, ?, 'manage', '/settings', '', 0, ?)", [key, userId, new Date(now + CHALLENGE_TTL_MS).toISOString()]);
  return (await one<Challenge>(db, "SELECT * FROM login_challenges WHERE token_hash = ?", [key]))!;
}

export type SendCode = { ok: true; code: string } | { ok: false; reason: "cooldown" | "limit"; retryInSec: number };
/** Makes an email code for this challenge only (it can't be used as a sign-in code). The caller emails it. */
export async function newEmailCode(db: DB, c: Challenge, now = Date.now()): Promise<SendCode> {
  if (c.email_sent_at && now - Date.parse(c.email_sent_at) < EMAIL_COOLDOWN_MS) return { ok: false, reason: "cooldown", retryInSec: Math.ceil((EMAIL_COOLDOWN_MS - (now - Date.parse(c.email_sent_at))) / 1000) };
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const r = await run(
    db,
    "UPDATE login_challenges SET email_hash = ?, email_expires_at = ?, email_sent_at = ?, email_sends = email_sends + 1 WHERE token_hash = ? AND email_sends < ?",
    [mac(`email:${c.token_hash}`, code), new Date(now + CHALLENGE_TTL_MS).toISOString(), new Date(now).toISOString(), c.token_hash, EMAIL_SENDS],
  );
  return r.changes === 1 ? { ok: true, code } : { ok: false, reason: "limit", retryInSec: Math.max(1, Math.ceil((Date.parse(c.expires_at) - now) / 1000)) };
}
/** The email could not be sent: that code never existed. */
export const dropEmailCode = (db: DB, c: Challenge) => run(db, "UPDATE login_challenges SET email_hash = NULL, email_sent_at = NULL, email_sends = MAX(0, email_sends - 1) WHERE token_hash = ?", [c.token_hash]);

/* ---------------- checking a code ---------------- */
export type CheckResult = { ok: true; used: "totp" | "email" | "backup" } | { ok: false; reason: "wrong" | "locked" | "expired"; left?: number };

/** Every try is counted BEFORE the code is checked, so parallel guesses can't slip past the limits. */
export async function checkSecondFactor(db: DB, c: Challenge, raw: string, allow: { totp?: boolean; email?: boolean; backup?: boolean } = { totp: true, email: true, backup: true }, now = Date.now()): Promise<CheckResult> {
  const at = new Date(now).toISOString();
  const took = await run(db, "UPDATE login_challenges SET tries = tries + 1 WHERE token_hash = ? AND expires_at > ? AND tries < ?", [c.token_hash, at, MAX_TRIES]);
  if (took.changes !== 1) return { ok: false, reason: "expired" };
  const counted = await run(
    db,
    "UPDATE users SET twofa_fails = CASE WHEN twofa_locked_until IS NOT NULL THEN 1 ELSE twofa_fails + 1 END, twofa_locked_until = CASE WHEN twofa_locked_until IS NULL AND twofa_fails + 1 >= ? THEN ? ELSE NULL END WHERE id = ? AND (twofa_locked_until IS NULL OR twofa_locked_until <= ?)",
    [ACCOUNT_TRIES, new Date(now + LOCK_MS).toISOString(), c.user_id, at],
  );
  if (counted.changes !== 1) return { ok: false, reason: "locked" };

  const u = (await one<UserRow>(db, "SELECT * FROM users WHERE id = ?", [c.user_id]))!;
  const digits = raw.replace(/\s/g, "");
  let used: "totp" | "email" | "backup" | null = null;
  if (/^\d{6}$/.test(digits)) {
    const secret = allow.totp && u.totp_on ? decrypt(u.totp_secret_enc) : null;
    const step = secret ? totpStep(secret, digits, now) : null;
    if (step !== null) {
      // each time step works once, even for two requests at the same moment
      const burn = await run(db, "UPDATE users SET totp_last_step = ? WHERE id = ? AND totp_last_step < ?", [step, u.id, step]);
      if (burn.changes === 1) used = "totp";
    }
    if (!used && allow.email) {
      const burn = await run(db, "UPDATE login_challenges SET email_hash = NULL WHERE token_hash = ? AND email_hash = ? AND email_expires_at > ?", [c.token_hash, mac(`email:${c.token_hash}`, digits), at]);
      if (burn.changes === 1) used = "email";
    }
  } else if (allow.backup && u.totp_on) {
    const burn = await run(db, "UPDATE backup_codes SET used_at = ? WHERE user_id = ? AND code_hash = ? AND used_at IS NULL", [at, u.id, mac(`backup:${u.id}`, cleanBackup(raw))]);
    if (burn.changes === 1) used = "backup";
  }
  if (!used) return { ok: false, reason: "wrong", left: Math.max(0, MAX_TRIES - c.tries - 1) };
  await run(db, "UPDATE users SET twofa_fails = 0, twofa_locked_until = NULL WHERE id = ?", [u.id]);
  return { ok: true, used };
}

/** Uses the ticket up. Only the caller that deletes it may start the session. */
export async function closeChallenge(db: DB, c: Challenge) {
  return (await run(db, "DELETE FROM login_challenges WHERE token_hash = ?", [c.token_hash])).changes === 1;
}

/* ---------------- turning it on and off ---------------- */
export async function beginTotp(db: DB, u: UserRow) {
  const secret = toBase32(randomBytes(20));
  await run(db, "UPDATE users SET totp_pending_enc = ? WHERE id = ?", [encrypt(secret), u.id]);
  return { secret, uri: `otpauth://totp/Meno:${encodeURIComponent(u.email)}?secret=${secret}&issuer=Meno&algorithm=SHA1&digits=6&period=30` };
}
export async function newBackupCodes(db: DB, userId: string): Promise<string[]> {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L
  const codes = Array.from({ length: 10 }, () => Array.from({ length: 10 }, () => chars[randomInt(chars.length)]).join(""));
  await db.batch(
    [
      { sql: "DELETE FROM backup_codes WHERE user_id = ?", args: [userId] },
      ...codes.map((c) => ({ sql: "INSERT INTO backup_codes (id, user_id, code_hash) VALUES (?, ?, ?)", args: [newId("bc_"), userId, mac(`backup:${userId}`, c)] })),
    ],
    "write",
  );
  return codes.map((c) => `${c.slice(0, 5)}-${c.slice(5)}`);
}
/** The first code from the app proves the setup worked; only then is it switched on. */
export async function confirmTotp(db: DB, u: UserRow, code: string, now = Date.now()): Promise<string[] | null> {
  const row = await one<UserRow>(db, "SELECT * FROM users WHERE id = ?", [u.id]);
  const secret = decrypt(row?.totp_pending_enc);
  const step = secret ? totpStep(secret, code.replace(/\s/g, ""), now) : null;
  if (!secret || step === null) return null;
  const on = await run(db, "UPDATE users SET totp_secret_enc = totp_pending_enc, totp_pending_enc = NULL, totp_on = 1, totp_last_step = ? WHERE id = ? AND totp_pending_enc = ?", [step, u.id, row!.totp_pending_enc]);
  return on.changes === 1 ? newBackupCodes(db, u.id) : null;
}
export async function turnOffTotp(db: DB, userId: string) {
  await db.batch(
    [
      { sql: "UPDATE users SET totp_on = 0, totp_secret_enc = NULL, totp_pending_enc = NULL WHERE id = ?", args: [userId] },
      { sql: "DELETE FROM backup_codes WHERE user_id = ?", args: [userId] },
    ],
    "write",
  );
}
export const setEmailFactor = (db: DB, userId: string, on: boolean) => run(db, "UPDATE users SET email2fa_on = ? WHERE id = ?", [on ? 1 : 0, userId]);
export const backupLeft = async (db: DB, userId: string) => (await all(db, "SELECT id FROM backup_codes WHERE user_id = ? AND used_at IS NULL", [userId])).length;
export const purgeChallenges = (db: DB) => run(db, "DELETE FROM login_challenges WHERE expires_at < ?", [nowIso()]);
