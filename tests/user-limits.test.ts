import { afterEach, describe, expect, it } from "vitest";
import { all, one, openMemory, run } from "@/server/db";
import { upsertUser } from "@/server/auth/sessions";
import { updateSettings } from "@/server/repo";
import { overMaxBooking, returnAutoCheck, takeAutoCheck } from "@/server/user-limits";
import { emailBlocked, sendEmail } from "@/server/email";
import { dispatch, sendDailySummaries, type Senders } from "@/server/dispatch";
import { noticeStmts } from "@/server/notify";

async function two() {
  const db = await openMemory();
  const [a] = await upsertUser(db, "owner@example.com");
  const [b] = await upsertUser(db, "judge@example.com");
  return { db, a, b };
}

describe("every user's own limits", () => {
  it("starts at 0: no automatic payment for anyone", async () => {
    const { db, a, b } = await two();
    expect(await takeAutoCheck(db, a.id)).toBeNull();
    expect(await takeAutoCheck(db, b.id)).toBeNull();
  });
  it("one user's number never helps another", async () => {
    const { db, a, b } = await two();
    await updateSettings(db, a.id, { auto_checks_per_day: 2 });
    expect(await takeAutoCheck(db, b.id)).toBeNull();
    expect(await takeAutoCheck(db, a.id)).not.toBeNull();
  });
  it("never more than the daily number, even with many runs at once; a new day starts again", async () => {
    const { db, a } = await two();
    await updateSettings(db, a.id, { auto_checks_per_day: 3 });
    const got = await Promise.all(Array.from({ length: 10 }, () => takeAutoCheck(db, a.id, "2026-12-03")));
    expect(got.filter(Boolean)).toHaveLength(3);
    expect(await takeAutoCheck(db, a.id, "2026-12-04")).toBe("2026-12-04");
    await returnAutoCheck(db, a.id, "2026-12-03");
    expect(await takeAutoCheck(db, a.id, "2026-12-03")).not.toBeNull();
    await run(db, "UPDATE users SET auto_checks_per_day = 0 WHERE id = ?", [a.id]);
    expect(await takeAutoCheck(db, a.id, "2026-12-05")).toBeNull();
  });
  it("only accepts sensible numbers", async () => {
    const { db, a } = await two();
    for (const v of [-1, 11, 1.5, "x", "", null]) expect(await updateSettings(db, a.id, { auto_checks_per_day: v })).toEqual(["auto_checks_per_day"]);
    for (const v of [0, -5, "abc", 1e9]) expect(await updateSettings(db, a.id, { max_booking_usd: v })).toEqual(["max_booking_usd"]);
    expect(await updateSettings(db, a.id, { max_booking_usd: "" })).toEqual([]);
  });
  it("max booking price: above is refused, equal is fine, empty means no extra limit", () => {
    expect(overMaxBooking({ max_booking_usd: 900 }, 959)).toBe(true);
    expect(overMaxBooking({ max_booking_usd: 959 }, 959)).toBe(false);
    expect(overMaxBooking({ max_booking_usd: null }, 99_999)).toBe(false);
  });
});

describe("email while the test sender is used", () => {
  const old = { f: process.env.EMAIL_FROM, o: process.env.OWNER_EMAIL };
  afterEach(() => {
    for (const [k, v] of [["EMAIL_FROM", old.f], ["OWNER_EMAIL", old.o]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  });
  const test = () => {
    process.env.EMAIL_FROM = "Meno <onboarding@resend.dev>";
    process.env.OWNER_EMAIL = "owner@example.com";
  };
  it("only the owner's address is open; a verified domain opens it for everyone", async () => {
    test();
    expect(emailBlocked("Owner@example.com ")).toBe(false);
    expect(emailBlocked("judge@example.com")).toBe(true);
    expect(await sendEmail({ to: "judge@example.com", subject: "x", html: "", text: "" })).toEqual({ ok: false, reason: "sender-test-mode" });
    process.env.EMAIL_FROM = "Meno <alerts@meno.example>";
    expect(emailBlocked("judge@example.com")).toBe(false);
  });
  it("never says an email was sent to someone it can't reach", async () => {
    const { db, a, b } = await two();
    test();
    const sent: string[] = [];
    const s: Senders = { telegram: async () => ({ ok: true, status: 200 }), email: async (m) => (sent.push(m.to), { ok: true, id: "1" }), sleep: async () => {} };
    for (const u of [a, b]) await db.batch([...noticeStmts(u.id, { kind: "approval_needed", title: "T", body: "B" }), ...noticeStmts(u.id, { kind: "fare_check_done", title: "R", body: "B" })], "write");
    await dispatch(db, { senders: s });
    expect(sent).toEqual(["owner@example.com"]);
    const rows = await all<{ status: string; last_error: string }>(db, "SELECT status, last_error FROM notifications WHERE user_id = ? AND channel = 'email'", [b.id]);
    expect(rows).toHaveLength(2);
    for (const r of rows) expect(r).toEqual({ status: "undeliverable", last_error: "Email alerts need a verified domain. Use Telegram." });
    expect((await sendDailySummaries(db, { userId: b.id, force: true, senders: s }))[0].sent).toBe(false);
    expect(await one(db, "SELECT id FROM notifications WHERE user_id = ? AND channel = 'email' AND status = 'sent'", [b.id])).toBeNull();
  });
});
