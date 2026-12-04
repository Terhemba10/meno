// Checks and alerts are counted from saved records only. Nothing is sent or paid here.
import { describe, expect, it } from "vitest";
import { newId, openMemory, run, type DB } from "@/server/db";
import { upsertUser } from "@/server/auth/sessions";
import { enqueue } from "@/server/notify";
import { sendDailySummaries, type Senders } from "@/server/dispatch";
import { countsLine, fareStats, periodLines } from "@/server/stats";

const NOW = new Date("2026-12-20T12:00:00.000Z");
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();

async function trip(db: DB, userId: string, id: string, sample = 0) {
  await run(
    db,
    `INSERT INTO trips (id, user_id, name, from_code, from_city, from_tz, from_airports, to_code, to_city, to_airports, trip_type, date_from, date_to, min_price, max_price, sample, created_at, updated_at)
     VALUES (?, ?, 'Home', 'DOH', 'Doha', 'Asia/Qatar', '[]', 'LOS', 'Lagos', '[]', 'one-way', '2026-12-18', '2026-12-22', 800, 1500, ?, ?, ?)`,
    [id, userId, sample, ago(20), ago(20)],
  );
}
async function check(db: DB, userId: string, tripId: string, days: number, o: { source?: string | null; trigger?: string; mock?: number; sample?: number } = {}) {
  const runId = newId("run_");
  await run(db, "INSERT INTO agent_runs (id, user_id, trigger, mode, started_at) VALUES (?, ?, ?, 'live', ?)", [runId, userId, o.trigger ?? "cron", ago(days)]);
  await run(db, "INSERT INTO fare_checks (id, user_id, trip_id, at, status, mock, sample, run_id, source) VALUES (?, ?, ?, ?, 'ok', ?, ?, ?, ?)", [newId("fc_"), userId, tripId, ago(days), o.mock ?? 0, o.sample ?? 0, runId, o.source === undefined ? "kiwi" : o.source]);
}
async function alert(db: DB, userId: string, tripId: string, days: number, kind: string, title: string, statuses: string[], mock = 0) {
  const id = newId("a_");
  await run(db, "INSERT INTO activity (id, user_id, at, kind, title, trip_id, mock) VALUES (?, ?, ?, ?, ?, ?, ?)", [id, userId, ago(days), kind, title, tripId, mock]);
  for (const [i, s] of statuses.entries())
    await run(db, "INSERT INTO notifications (id, user_id, activity_id, channel, priority, title, status, created_at, mock) VALUES (?, ?, ?, ?, 'routine', ?, ?, ?, ?)", [newId("n_"), userId, id, i ? "email" : "telegram", title, s, ago(days), mock]);
}

async function seeded() {
  const db = await openMemory();
  const [u] = await upsertUser(db, "ada@example.com");
  const [other] = await upsertUser(db, "bo@example.com");
  await trip(db, u.id, "t1");
  await trip(db, u.id, "t2");
  await trip(db, u.id, "ts", 1);
  await trip(db, other.id, "to");
  await check(db, u.id, "t1", 10, { source: null, trigger: "manual" });
  await check(db, u.id, "t1", 2);
  await check(db, u.id, "t1", 1, { trigger: "manual" });
  await check(db, u.id, "t2", 1);
  // never counted: practice, sample, a sample trip, someone else's
  await check(db, u.id, "t1", 1, { mock: 1 });
  await check(db, u.id, "t1", 1, { sample: 1 });
  await check(db, u.id, "ts", 1);
  await check(db, other.id, "to", 1);
  await alert(db, u.id, "t1", 10, "cheapest_found", "Cheapest valid fare found", ["sent", "sent"]);
  await alert(db, u.id, "t1", 2, "fare_check_done", "Fare check done · DOH → LOS", ["sent", "in-summary"]);
  await alert(db, u.id, "t2", 1, "cheapest_found", "Cheapest valid fare found · great deal", ["undeliverable", "sent"]);
  // never counted: not delivered, practice, not a fare alert, no message at all, someone else's
  await alert(db, u.id, "t2", 1, "cheapest_found", "Cheapest valid fare found", ["failed", "undeliverable"]);
  await alert(db, u.id, "t2", 1, "cheapest_found", "Cheapest valid fare found", ["sent"], 1);
  await alert(db, u.id, "t2", 1, "x402_payment", "x402 payment · fare check", ["sent"]);
  await alert(db, u.id, "t2", 1, "fare_check_done", "Fare check failed · DOH → LOS", ["sent"]);
  await alert(db, u.id, "t2", 1, "fare_check_done", "Free fare check · DOH → LOS", []);
  await alert(db, other.id, "to", 1, "cheapest_found", "Cheapest valid fare found", ["sent"]);
  return { db, u };
}

describe("fare stats", () => {
  it("counts saved real checks and delivered fare alerts, for 7 days and all time", async () => {
    const { db, u } = await seeded();
    const s = await fareStats(db, u.id, NOW);
    expect(s.total.all).toEqual({ checks: 4, kiwi: 3, buy: 1, auto: 2, manual: 2, alerts: 3, inBudget: 2 });
    expect(s.total.week).toEqual({ checks: 3, kiwi: 3, buy: 0, auto: 2, manual: 1, alerts: 2, inBudget: 1 });
    expect(s.total.since).toBe(ago(10));
    expect(s.trips.t1.all).toEqual({ checks: 3, kiwi: 2, buy: 1, auto: 1, manual: 2, alerts: 2, inBudget: 1 });
    expect(s.trips.t2.week).toEqual({ checks: 1, kiwi: 1, buy: 0, auto: 1, manual: 0, alerts: 1, inBudget: 1 });
    expect(s.trips.t2.since).toBe(ago(1));
    expect(s.trips.ts).toBeUndefined();
  });
  it("reads plainly and says since when", async () => {
    const { db, u } = await seeded();
    const s = await fareStats(db, u.id, NOW);
    expect(periodLines(s.total, "UTC")[1]).toContain("All time (since 10 Dec 2026): 4 fare checks (3 Kiwi free, 1 Buy x402 paid; 2 automatic timer, 2 Check fares now)");
    expect(countsLine(s.trips.t2.all)).toContain("1 fare check (");
    expect(countsLine(s.trips.t2.all)).toContain("1 fare alert sent, 1 within budget");
  });
  it("is empty for a new account", async () => {
    const db = await openMemory();
    const [u] = await upsertUser(db, "new@example.com");
    const s = await fareStats(db, u.id, NOW);
    expect(s.total.since).toBeNull();
    expect(periodLines(s.total, "UTC")[1]).toContain("no saved checks yet");
  });
  it("is part of the daily summary email", async () => {
    const { db, u } = await seeded();
    await enqueue(db, u.id, { kind: "fare_check_done", title: "Note", body: "x" });
    await run(db, "UPDATE notifications SET status = 'in-summary' WHERE user_id = ? AND channel = 'email' AND title = 'Note'", [u.id]);
    let text = "";
    let html = "";
    const senders: Senders = { telegram: async () => ({ ok: true, status: 200 }), email: async (m) => ((text = m.text), (html = m.html), { ok: true, id: "e" }), sleep: async () => {} };
    await sendDailySummaries(db, { userId: u.id, force: true, senders, now: NOW });
    for (const body of [text, html]) {
      expect(body).toContain("Checks and alerts");
      expect(body).toContain("All trips");
      expect(body).toContain("DOH → LOS");
      expect(body).toContain("since 10 Dec 2026");
    }
  });
});
