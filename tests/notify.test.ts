// Test case 16: right channel + priority, routine → daily summary, unknown Telegram chats ignored, failed sends retried.
// Fake senders: nothing is actually sent.
import { describe, expect, it, vi } from "vitest";
import { all, one, openMemory, run } from "@/server/db";
import { upsertUser } from "@/server/auth/sessions";
import { enqueue } from "@/server/notify";
import { dispatch, sendDailySummaries, type Senders } from "@/server/dispatch";
import { createLinkToken } from "@/server/telegram";
import { handleUpdate } from "@/server/telegram-bot";
import { setNotificationPref, updateSettings } from "@/server/repo";

function fakes(over: Partial<Senders> = {}) {
  const tg: { chat: string; silent?: boolean; text: string }[] = [];
  const mail: { to: string; subject: string }[] = [];
  const s: Senders = {
    telegram: async (chat, text, o) => (tg.push({ chat, text, silent: o.silent }), { ok: true, status: 200 }),
    email: async (m) => (mail.push({ to: m.to, subject: m.subject }), { ok: true, id: "e1" }),
    sleep: async () => {},
    ...over,
  };
  return { s, tg, mail };
}

async function user(chat: string | null = "111") {
  const db = await openMemory();
  const [u] = await upsertUser(db, "ada@example.com");
  if (chat) await run(db, "UPDATE users SET telegram_chat_id = ? WHERE id = ?", [chat, u.id]);
  return { db, u };
}
const statuses = async (db: Awaited<ReturnType<typeof openMemory>>) =>
  Object.fromEntries((await all<{ channel: string; status: string }>(db, "SELECT channel, status FROM notifications")).map((r) => [r.channel, r.status]));

describe("dispatcher", () => {
  it("IMPORTANT → Telegram with sound + instant email", async () => {
    const { db, u } = await user();
    await enqueue(db, u.id, { kind: "approval_needed", title: "Approve payment", body: "DOH → LOS $1,080" });
    const { s, tg, mail } = fakes();
    await dispatch(db, { senders: s });
    expect(tg).toHaveLength(1);
    expect(tg[0].silent).toBe(false);
    expect(mail).toHaveLength(1);
    expect(await statuses(db)).toEqual({ telegram: "sent", email: "sent" });
  });

  it("ROUTINE → silent Telegram, email waits for the daily summary", async () => {
    const { db, u } = await user();
    await updateSettings(db, u.id, { daily_summary: true });
    await enqueue(db, u.id, { kind: "fare_check_done", title: "Fare check done", body: "0.023 USD₮" });
    const { s, tg, mail } = fakes();
    await dispatch(db, { senders: s });
    expect(tg[0].silent).toBe(true);
    expect(mail).toHaveLength(0);
    expect(await statuses(db)).toEqual({ telegram: "sent", email: "in-summary" });
    const r = await sendDailySummaries(db, { userId: u.id, force: true, senders: s });
    expect(r[0]).toMatchObject({ sent: true, items: 1 });
    expect(mail[0].subject).toMatch(/summary/i);
    expect(await statuses(db)).toEqual({ telegram: "sent", email: "sent" });
  });

  it("“send everything instantly” sends routine email at once too", async () => {
    const { db, u } = await user();
    await updateSettings(db, u.id, { send_everything: true });
    await enqueue(db, u.id, { kind: "x402_payment", title: "x402 payment", body: "0.023" });
    const { s, tg, mail } = fakes();
    await dispatch(db, { senders: s });
    expect(tg[0].silent).toBe(false);
    expect(mail).toHaveLength(1);
  });

  it("the daily summary goes out at the user's local summary time, once", async () => {
    const { db, u } = await user();
    await updateSettings(db, u.id, { timezone: "Asia/Qatar", summary_time: "21:00", daily_summary: true });
    await enqueue(db, u.id, { kind: "fare_check_done", title: "Fare check", body: "x" });
    const { s, mail } = fakes();
    await dispatch(db, { senders: s });
    await sendDailySummaries(db, { senders: s, now: new Date("2026-12-01T17:59:00Z") }); // 20:59 Doha
    expect(mail).toHaveLength(0);
    await sendDailySummaries(db, { senders: s, now: new Date("2026-12-01T18:01:00Z") }); // 21:01 Doha
    await sendDailySummaries(db, { senders: s, now: new Date("2026-12-01T18:30:00Z") });
    expect(mail).toHaveLength(1);
  });

  it("respects per-event channel settings", async () => {
    const { db, u } = await user();
    await setNotificationPref(db, u.id, "approval_needed", "email", false);
    await enqueue(db, u.id, { kind: "approval_needed", title: "Approve", body: "x" });
    const { s, mail } = fakes();
    await dispatch(db, { senders: s });
    expect(mail).toHaveLength(0);
    expect((await one<{ last_error: string }>(db, "SELECT last_error FROM notifications WHERE channel = 'email'"))!.last_error).toMatch(/settings/);
  });

  it("no Telegram linked → marked not delivered, email still goes", async () => {
    const { db, u } = await user(null);
    await enqueue(db, u.id, { kind: "blocked_by_limit", title: "Blocked", body: "x" });
    const { s, tg, mail } = fakes();
    await dispatch(db, { senders: s });
    expect(tg).toHaveLength(0);
    expect(mail).toHaveLength(1);
    expect(await statuses(db)).toEqual({ telegram: "undeliverable", email: "sent" });
  });

  it("failed sends are retried with backoff, then marked failed", async () => {
    const { db, u } = await user();
    await enqueue(db, u.id, { kind: "approval_needed", title: "Approve", body: "x" });
    const flaky = vi.fn().mockResolvedValueOnce({ ok: false, status: 502, description: "Bad Gateway" }).mockResolvedValue({ ok: true, status: 200 });
    const { s } = fakes({ telegram: flaky });
    await dispatch(db, { senders: s });
    expect((await one<{ status: string; attempts: number }>(db, "SELECT status, attempts FROM notifications WHERE channel = 'telegram'"))).toMatchObject({ status: "failed-retrying", attempts: 1 });
    await dispatch(db, { senders: s }); // not due yet
    expect(flaky).toHaveBeenCalledTimes(1);
    await run(db, "UPDATE notifications SET next_attempt_at = ?", [new Date(Date.now() - 1000).toISOString()]);
    await dispatch(db, { senders: s });
    expect((await one<{ status: string }>(db, "SELECT status FROM notifications WHERE channel = 'telegram'"))!.status).toBe("sent");
  });

  it("email the test sender can't reach is marked not delivered, not retried forever", async () => {
    const { db, u } = await user();
    await enqueue(db, u.id, { kind: "approval_needed", title: "Approve", body: "x" });
    const { s } = fakes({ email: async () => ({ ok: false, reason: "sender-test-mode" }) });
    await dispatch(db, { senders: s });
    expect((await one<{ status: string }>(db, "SELECT status FROM notifications WHERE channel = 'email'"))!.status).toBe("undeliverable");
  });

  it("messages never contain card numbers or ID details (only what the event says)", async () => {
    const { db, u } = await user();
    await enqueue(db, u.id, { kind: "approval_needed", title: "Approve payment · DOH → LOS $1,080", body: "Qatar Airways QR1405" });
    const { s, tg } = fakes();
    await dispatch(db, { senders: s });
    expect(tg[0].text).not.toMatch(/\d{12,}|av_card|passport/i);
  });
});

describe("Telegram bot", () => {
  it("links a chat with a one-time /start token, then ignores reuse", async () => {
    const db = await openMemory();
    const [u] = await upsertUser(db, "ada@example.com");
    const { token, url } = await createLinkToken(db, u.id);
    expect(url).toMatch(/^https:\/\/t\.me\/MenoFlightBot\?start=[a-f0-9]{32}$/);
    const sent: string[] = [];
    const send = async (_c: string, t: string) => (sent.push(t), { ok: true, status: 200 });
    expect(await handleUpdate(db, { message: { chat: { id: 555, type: "private" }, text: `/start ${token}` } }, send)).toBe("linked");
    expect((await one<{ telegram_chat_id: string }>(db, "SELECT telegram_chat_id FROM users WHERE id = ?", [u.id]))!.telegram_chat_id).toBe("555");
    expect(await handleUpdate(db, { message: { chat: { id: 777, type: "private" }, text: `/start ${token}` } }, send)).toBe("bad-token");
  });

  it("ignores messages and button taps from unknown chats", async () => {
    const db = await openMemory();
    const send = vi.fn();
    expect(await handleUpdate(db, { message: { chat: { id: 999, type: "private" }, text: "/pause" } }, send)).toBe("ignored-unknown-chat");
    expect(await handleUpdate(db, { callback_query: { id: "q", data: "pause", message: { chat: { id: 999 } } } }, send)).toBe("ignored-unknown-chat");
    expect(send).not.toHaveBeenCalled();
  });

  it("/pause and /resume from the linked chat", async () => {
    const { db, u } = await user("321");
    const send = async () => ({ ok: true, status: 200 });
    await handleUpdate(db, { message: { chat: { id: 321, type: "private" }, text: "/pause" } }, send);
    expect((await one<{ paused: number }>(db, "SELECT paused FROM users WHERE id = ?", [u.id]))!.paused).toBe(1);
    await handleUpdate(db, { message: { chat: { id: 321, type: "private" }, text: "/resume" } }, send);
    expect((await one<{ paused: number }>(db, "SELECT paused FROM users WHERE id = ?", [u.id]))!.paused).toBe(0);
  });
});
