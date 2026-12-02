import { describe, expect, it } from "vitest";
import { all, one, openMemory, type DB } from "@/server/db";
import { upsertUser, type UserRow } from "@/server/auth/sessions";
import {
  ACCOUNT_TRIES, LOCK_MS, MAX_TRIES, backupLeft, beginTotp, checkSecondFactor, closeChallenge, confirmTotp, createChallenge, fromBase32, manageChallenge,
  needsSecondFactor, newEmailCode, openChallenge, setEmailFactor, toBase32, totpAt, totpStep, turnOffTotp,
} from "@/server/auth/twofa";

const NOW = Date.parse("2026-12-03T10:00:00Z");
const step = (ms: number) => Math.floor(ms / 30_000);
const user = async (db: DB) => (await one<UserRow>(db, "SELECT * FROM users LIMIT 1"))!;
async function setup() {
  const db = await openMemory();
  await upsertUser(db, "a@example.com");
  const { secret } = await beginTotp(db, await user(db));
  const codes = (await confirmTotp(db, await user(db), totpAt(secret, step(NOW)), NOW))!;
  const ticket = async (now = NOW) => (await openChallenge(db, await createChallenge(db, (await user(db)).id, { next: "/", how: "Google", isNew: false }, now), now))!;
  return { db, secret, codes, ticket };
}

describe("two-factor sign-in", () => {
  it("matches the RFC 6238 test vectors", () => {
    const s = toBase32(Buffer.from("12345678901234567890"));
    expect(fromBase32(s).toString()).toBe("12345678901234567890");
    expect(totpAt(s, step(59_000))).toBe("287082");
    expect(totpAt(s, step(1111111109_000))).toBe("081804");
    expect(totpStep(s, totpAt(s, step(NOW) - 1), NOW)).toBe(step(NOW) - 1);
    expect(totpStep(s, totpAt(s, step(NOW) - 2), NOW)).toBeNull();
  });

  it("is off until a real code confirms it; the key is stored encrypted and codes only as hashes", async () => {
    const db = await openMemory();
    await upsertUser(db, "a@example.com");
    const { secret } = await beginTotp(db, await user(db));
    expect(needsSecondFactor(await user(db))).toBe(false);
    expect(await confirmTotp(db, await user(db), "12345", NOW)).toBeNull();
    const codes = (await confirmTotp(db, await user(db), totpAt(secret, step(NOW)), NOW))!;
    expect(codes).toHaveLength(10);
    const raw = JSON.stringify([await user(db), await all(db, "SELECT * FROM backup_codes")]);
    expect(raw).not.toContain(secret);
    for (const c of codes) expect(raw).not.toContain(c.replace("-", ""));
  });

  it("a code works once, even for two requests at the same moment", async () => {
    const { db, secret, ticket } = await setup();
    const t = NOW + 60_000;
    const code = totpAt(secret, step(t));
    const c = await ticket(t);
    const r = await Promise.all([checkSecondFactor(db, c, code, undefined, t), checkSecondFactor(db, c, code, undefined, t)]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(await closeChallenge(db, c)).toBe(true);
    expect(await closeChallenge(db, c)).toBe(false); // only one caller may start the session
  });

  it("the setup code can't be reused to sign in", async () => {
    const { db, secret, ticket } = await setup();
    expect((await checkSecondFactor(db, await ticket(), totpAt(secret, step(NOW)), undefined, NOW)).ok).toBe(false);
  });

  it("each backup code works once, in any writing", async () => {
    const { db, codes, ticket } = await setup();
    expect(await checkSecondFactor(db, await ticket(), codes[0].toLowerCase().replace("-", " "), undefined, NOW)).toMatchObject({ ok: true, used: "backup" });
    expect((await checkSecondFactor(db, await ticket(), codes[0], undefined, NOW)).ok).toBe(false);
    expect(await backupLeft(db, (await user(db)).id)).toBe(9);
  });

  it(`stops after ${MAX_TRIES} tries per sign-in`, async () => {
    const { db, secret, ticket } = await setup();
    const c = await ticket();
    for (let i = 0; i < MAX_TRIES; i++) expect((await checkSecondFactor(db, c, "000000", undefined, NOW)).ok).toBe(false);
    const later = NOW + 60_000;
    expect(await checkSecondFactor(db, c, totpAt(secret, step(later)), undefined, later)).toMatchObject({ ok: false, reason: "expired" });
  });

  it("locks the account's second step after many wrong codes over several sign-ins, then opens again", async () => {
    const { db, secret, ticket } = await setup();
    for (let i = 0; i < ACCOUNT_TRIES; i++) await checkSecondFactor(db, await ticket(), "000000", undefined, NOW);
    const t = NOW + 60_000;
    expect(await checkSecondFactor(db, await ticket(t), totpAt(secret, step(t)), undefined, t)).toMatchObject({ ok: false, reason: "locked" });
    const after = NOW + LOCK_MS + 60_000;
    expect((await checkSecondFactor(db, await ticket(after), totpAt(secret, step(after)), undefined, after)).ok).toBe(true);
  });

  it("parallel guesses can't beat the limit", async () => {
    const { db, ticket } = await setup();
    const c = await ticket();
    const r = await Promise.all(Array.from({ length: 12 }, (_, i) => checkSecondFactor(db, c, String(100000 + i), undefined, NOW)));
    expect(r.filter((x) => !x.ok && x.reason === "wrong").length).toBeLessThanOrEqual(MAX_TRIES);
  });

  it("an email code belongs to one ticket, works once and expires", async () => {
    const { db, ticket } = await setup();
    await setEmailFactor(db, (await user(db)).id, true);
    const a = await ticket(), b = await ticket();
    const sent = await newEmailCode(db, a, NOW);
    if (!sent.ok) throw new Error("no code");
    expect((await newEmailCode(db, (await one<typeof a>(db, "SELECT * FROM login_challenges WHERE token_hash = ?", [a.token_hash]))!, NOW + 1000)).ok).toBe(false); // cooldown
    expect((await checkSecondFactor(db, b, sent.code, undefined, NOW)).ok).toBe(false);
    expect((await checkSecondFactor(db, a, sent.code, undefined, NOW + 11 * 60_000)).ok).toBe(false);
    expect((await checkSecondFactor(db, a, sent.code, undefined, NOW)).ok).toBe(true);
    expect((await checkSecondFactor(db, a, sent.code, undefined, NOW)).ok).toBe(false);
  });

  it("turning email codes on needs the emailed code, not an authenticator code", async () => {
    const { db, secret } = await setup();
    const t = NOW + 60_000;
    const c = await manageChallenge(db, (await user(db)).id, t);
    expect((await checkSecondFactor(db, c, totpAt(secret, step(t)), { email: true }, t)).ok).toBe(false);
  });

  it("turning the app off removes the key and the backup codes", async () => {
    const { db } = await setup();
    const id = (await user(db)).id;
    await turnOffTotp(db, id);
    expect(needsSecondFactor(await user(db))).toBe(false);
    expect((await user(db)).totp_secret_enc).toBeNull();
    expect(await backupLeft(db, id)).toBe(0);
  });

  it("a Settings ticket can't be used to sign in", async () => {
    const { db } = await setup();
    const id = (await user(db)).id;
    await manageChallenge(db, id, NOW);
    expect(await openChallenge(db, `manage:${id}`, NOW)).toBeNull();
  });
});
