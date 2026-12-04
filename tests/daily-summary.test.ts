// The daily summary: one email and one short Telegram message a day when switched on. Fake senders: nothing is sent.
import { afterEach, describe, expect, it, vi } from "vitest";
import { all, newId, one, openMemory, run } from "@/server/db";
import { summaryOn, upsertUser, type UserRow } from "@/server/auth/sessions";
import { enqueue } from "@/server/notify";
import { dispatch, sendDailySummaries, type Senders } from "@/server/dispatch";
import { updateSettings } from "@/server/repo";

const at = (hm: string, day = "05") => new Date(`2026-12-${day}T${hm}:00.000Z`);

function fakes(over: Partial<Senders> = {}) {
  const tg: { text: string; silent?: boolean }[] = [];
  const mail: { to: string; subject: string; text: string; html: string }[] = [];
  const s: Senders = {
    telegram: async (_c, text, o) => (tg.push({ text, silent: o.silent }), { ok: true, status: 200 }),
    email: async (m) => (mail.push(m), { ok: true, id: "e" }),
    sleep: async () => {},
    ...over,
  };
  return { s, tg, mail };
}

async function setup(email = "owner@example.com") {
  vi.stubEnv("OWNER_EMAIL", "owner@example.com");
  vi.stubEnv("EMAIL_FROM", "Meno <alerts@meno.example>");
  const db = await openMemory();
  const [u] = await upsertUser(db, email);
  await run(db, "UPDATE users SET telegram_chat_id = '111' WHERE id = ?", [u.id]);
  await updateSettings(db, u.id, { timezone: "Asia/Qatar", summary_time: "08:00" });
  for (const [id, to] of [["t1", "LOS"], ["t2", "LHR"]])
    await run(
      db,
      `INSERT INTO trips (id, user_id, name, from_code, from_city, from_tz, from_airports, to_code, to_city, to_airports, trip_type, date_from, date_to, min_price, max_price, sample, created_at, updated_at)
       VALUES (?, ?, 'Trip', 'DOH', 'Doha', 'Asia/Qatar', '[]', ?, 'City', '[]', 'one-way', '2026-12-18', '2026-12-22', 800, 1500, 0, ?, ?)`,
      [id, u.id, to, at("00:00", "01").toISOString(), at("00:00", "01").toISOString()],
    );
  await run(db, "INSERT INTO fare_checks (id, user_id, trip_id, at, status, mock, sample, source) VALUES (?, ?, 't1', ?, 'ok', 0, 0, 'kiwi')", [newId("fc_"), u.id, at("03:00", "04").toISOString()]);
  return { db, u };
}

afterEach(() => vi.unstubAllEnvs());

describe("daily summary", () => {
  it("is on for the owner and off for a new user until they choose", async () => {
    const { db, u } = await setup();
    const [other] = await upsertUser(db, "new@example.com");
    expect(summaryOn(u)).toBe(true);
    expect(summaryOn(other)).toBe(false);
    await updateSettings(db, u.id, { daily_summary: false });
    await updateSettings(db, other.id, { daily_summary: true });
    const rows = await all<UserRow>(db, "SELECT * FROM users ORDER BY email");
    expect(rows.map((r) => [r.email, summaryOn(r)])).toEqual([["new@example.com", true], ["owner@example.com", false]]);
  });

  it("goes out at 08:00 local with nothing waiting: one email and one short silent Telegram message", async () => {
    const { db } = await setup();
    const { s, tg, mail } = fakes();
    await sendDailySummaries(db, { senders: s, now: at("04:59") }); // 07:59 Doha
    expect(mail.length + tg.length).toBe(0);
    await sendDailySummaries(db, { senders: s, now: at("05:00") });
    await sendDailySummaries(db, { senders: s, now: at("06:00") });
    expect(mail).toHaveLength(1);
    expect(tg).toHaveLength(1);
    expect(mail[0].subject).toBe("Your Meno daily summary");
    expect(mail[0].text).toContain("No new updates waiting today.");
    for (const body of [mail[0].text, tg[0].text]) for (const part of ["All trips", "DOH → LOS", "DOH → LHR"]) expect(body).toContain(part);
    expect(tg[0].silent).toBe(true);
    expect(tg[0].text).toContain("7 days: 1 check, 0 alerts (0 in budget)");
    expect(tg[0].text).toContain("Since 4 Dec: 1 check");
    expect(tg[0].text).toContain("1 free, 0 paid");
    expect(tg[0].text).toContain("No saved checks yet");
    expect(tg[0].text.length).toBeLessThan(900);
    await sendDailySummaries(db, { senders: s, now: at("05:00", "06") });
    expect(mail).toHaveLength(2);
    expect(tg).toHaveLength(2);
  });

  it("sends nothing when switched off, and routine email is not left waiting", async () => {
    const { db, u } = await setup();
    await updateSettings(db, u.id, { daily_summary: false });
    await enqueue(db, u.id, { kind: "fare_check_done", title: "Fare check", body: "x" });
    const { s, tg, mail } = fakes();
    await dispatch(db, { senders: s });
    tg.length = 0;
    await sendDailySummaries(db, { senders: s, now: at("06:00") });
    expect(mail.length + tg.length).toBe(0);
    expect(await one(db, "SELECT status, last_error FROM notifications WHERE channel = 'email'")).toMatchObject({ status: "undeliverable", last_error: "Daily summary is off" });
  });

  it("retries only the channel that failed", async () => {
    const { db } = await setup();
    const email = vi.fn().mockResolvedValueOnce({ ok: false, reason: "network" }).mockResolvedValue({ ok: true, id: "e" });
    const { s, tg } = fakes({ email });
    await sendDailySummaries(db, { senders: s, now: at("05:00") });
    await sendDailySummaries(db, { senders: s, now: at("06:00") });
    await sendDailySummaries(db, { senders: s, now: at("07:00") });
    expect(email).toHaveBeenCalledTimes(2);
    expect(tg).toHaveLength(1);
  });

  it("two runs at the same moment send it once", async () => {
    const { db } = await setup();
    const { s, tg, mail } = fakes();
    await Promise.all([sendDailySummaries(db, { senders: s, now: at("05:00") }), sendDailySummaries(db, { senders: s, now: at("05:00") })]);
    expect(mail).toHaveLength(1);
    expect(tg).toHaveLength(1);
  });

  it("the Settings button sends the email now and leaves the 08:00 one in place", async () => {
    const { db, u } = await setup();
    const { s, tg, mail } = fakes();
    expect((await sendDailySummaries(db, { userId: u.id, force: true, senders: s, now: at("03:00") }))[0].sent).toBe(true);
    expect(tg).toHaveLength(0);
    await sendDailySummaries(db, { senders: s, now: at("05:00") });
    expect(mail).toHaveLength(2);
    expect(tg).toHaveLength(1);
  });

  it("someone whose email can't be reached still gets the Telegram message", async () => {
    const { db, u } = await setup("friend@example.com");
    vi.stubEnv("EMAIL_FROM", "onboarding@resend.dev");
    await updateSettings(db, u.id, { daily_summary: true });
    const { s, tg, mail } = fakes();
    await sendDailySummaries(db, { senders: s, now: at("05:00") });
    expect(mail).toHaveLength(0);
    expect(tg).toHaveLength(1);
    expect(tg[0].text).not.toContain("summary email");
  });
});
