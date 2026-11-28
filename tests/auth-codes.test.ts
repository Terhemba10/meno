// Test case 14: email code — wrong, expired and reused codes are rejected; too many attempts blocked.
import { describe, expect, it } from "vitest";
import { openMemory } from "@/server/db";
import { CODE_TTL_MS, MAX_ATTEMPTS, RESEND_COOLDOWN_MS, REQUEST_WINDOW_MS, requestCode, verifyCode } from "@/server/auth/codes";
import { createSession, upsertUser, userForToken, deleteSession } from "@/server/auth/sessions";

const EMAIL = "ada@example.com";
const T0 = Date.parse("2026-12-01T10:00:00Z");

function freshCode(db = openMemory(), now = T0) {
  const r = requestCode(db, EMAIL, now);
  if (!r.ok) throw new Error("expected a code");
  return { db, code: r.code };
}
const wrongOf = (c: string) => String((Number(c) + 1) % 1_000_000).padStart(6, "0");

describe("email one-time codes", () => {
  it("accepts the right code once", () => {
    const { db, code } = freshCode();
    expect(verifyCode(db, EMAIL, code, T0 + 1000)).toEqual({ ok: true, email: EMAIL });
  });

  it("rejects a reused code", () => {
    const { db, code } = freshCode();
    expect(verifyCode(db, EMAIL, code, T0 + 1000).ok).toBe(true);
    expect(verifyCode(db, EMAIL, code, T0 + 2000)).toMatchObject({ ok: false, reason: "expired" });
  });

  it("rejects a wrong code and counts attempts", () => {
    const { db, code } = freshCode();
    expect(verifyCode(db, EMAIL, wrongOf(code), T0 + 1000)).toMatchObject({ ok: false, reason: "wrong", attemptsLeft: MAX_ATTEMPTS - 1 });
  });

  it("rejects an expired code (after 10 minutes)", () => {
    const { db, code } = freshCode();
    expect(verifyCode(db, EMAIL, code, T0 + CODE_TTL_MS + 1)).toMatchObject({ ok: false, reason: "expired" });
  });

  it("blocks after 5 wrong attempts, even with the right code afterwards", () => {
    const { db, code } = freshCode();
    for (let i = 1; i < MAX_ATTEMPTS; i++) expect(verifyCode(db, EMAIL, wrongOf(code), T0 + i).ok).toBe(false);
    expect(verifyCode(db, EMAIL, wrongOf(code), T0 + 10)).toMatchObject({ ok: false, reason: "too-many-attempts" });
    expect(verifyCode(db, EMAIL, code, T0 + 20).ok).toBe(false);
  });

  it("normalises the email (case, spaces)", () => {
    const { db, code } = freshCode();
    expect(verifyCode(db, "  ADA@Example.COM ", code, T0 + 1000).ok).toBe(true);
  });

  it("stores only a hash of the code", () => {
    const { db, code } = freshCode();
    const rows = db.prepare("SELECT * FROM email_codes").all() as Record<string, unknown>[];
    expect(JSON.stringify(rows)).not.toContain(code);
  });

  it("enforces the 60 s resend cooldown", () => {
    const db = openMemory();
    expect(requestCode(db, EMAIL, T0).ok).toBe(true);
    expect(requestCode(db, EMAIL, T0 + RESEND_COOLDOWN_MS - 1000)).toMatchObject({ ok: false, reason: "cooldown" });
  });

  it("allows max 3 code requests per 15 minutes", () => {
    const db = openMemory();
    expect(requestCode(db, EMAIL, T0).ok).toBe(true);
    expect(requestCode(db, EMAIL, T0 + 61_000).ok).toBe(true);
    expect(requestCode(db, EMAIL, T0 + 122_000).ok).toBe(true);
    expect(requestCode(db, EMAIL, T0 + 183_000)).toMatchObject({ ok: false, reason: "rate-limited" });
    expect(requestCode(db, EMAIL, T0 + REQUEST_WINDOW_MS + 1000).ok).toBe(true);
  });

  it("a new code makes the previous one stop working", () => {
    const db = openMemory();
    const a = requestCode(db, EMAIL, T0);
    const b = requestCode(db, EMAIL, T0 + 61_000);
    if (!a.ok || !b.ok) throw new Error("codes");
    if (a.code !== b.code) expect(verifyCode(db, EMAIL, a.code, T0 + 62_000).ok).toBe(false);
    expect(verifyCode(db, EMAIL, b.code, T0 + 63_000).ok).toBe(true);
  });

  it("rejects malformed input", () => {
    const db = openMemory();
    expect(requestCode(db, "not-an-email").ok).toBe(false);
    expect(verifyCode(db, EMAIL, "12ab", T0)).toMatchObject({ ok: false, reason: "invalid" });
  });
});

describe("sessions", () => {
  it("stores only a token hash and resolves the user; sign-out ends it", () => {
    const db = openMemory();
    const [u] = upsertUser(db, EMAIL);
    const { token } = createSession(db, u.id);
    expect(JSON.stringify(db.prepare("SELECT * FROM sessions").all())).not.toContain(token);
    expect(userForToken(db, token)?.id).toBe(u.id);
    expect(userForToken(db, token + "x")).toBeNull();
    deleteSession(db, token);
    expect(userForToken(db, token)).toBeNull();
  });
});
