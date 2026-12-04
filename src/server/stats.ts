import { all, type DB } from "./db";

/**
 * Counts from saved records only: real fare checks and the fare alerts that reached the user.
 * Sample and practice (mock) records are never counted, and nothing is estimated.
 */
export type Counts = { checks: number; kiwi: number; buy: number; auto: number; manual: number; alerts: number; inBudget: number };
export type Period = { week: Counts; all: Counts; since: string | null };
export type Stats = { total: Period; trips: Record<string, Period> };

const zero = (): Counts => ({ checks: 0, kiwi: 0, buy: 0, auto: 0, manual: 0, alerts: 0, inBudget: 0 });
const blank = (): Period => ({ week: zero(), all: zero(), since: null });

export async function fareStats(db: DB, userId: string, now = new Date()): Promise<Stats> {
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const checks = await all<{ trip_id: string; at: string; source: string | null; trigger: string | null }>(
    db,
    `SELECT c.trip_id, c.at, c.source, r.trigger FROM fare_checks c
     JOIN trips t ON t.id = c.trip_id AND t.sample = 0
     LEFT JOIN agent_runs r ON r.id = c.run_id AND r.user_id = c.user_id
     WHERE c.user_id = ? AND c.sample = 0 AND c.mock = 0 ORDER BY c.at`,
    [userId],
  );
  // One alert is counted once, however many channels carried it, and only if at least one delivered it.
  // The fare alerts: a cheapest fare (Meno only writes that one when it is within the budget), a price drop
  // after booking, and a finished check where nothing fitted or the cheapest was over the maximum.
  const alerts = await all<{ trip_id: string; at: string; kind: string }>(
    db,
    `SELECT a.trip_id, a.at, a.kind FROM activity a
     JOIN trips t ON t.id = a.trip_id AND t.sample = 0
     WHERE a.user_id = ? AND a.sample = 0 AND a.mock = 0
       AND (a.kind IN ('cheapest_found', 'price_drop_after_booking') OR (a.kind = 'fare_check_done' AND a.title LIKE 'Fare check done%'))
       AND EXISTS (SELECT 1 FROM notifications n WHERE n.activity_id = a.id AND n.user_id = a.user_id AND n.status = 'sent' AND n.sample = 0 AND n.mock = 0)
     ORDER BY a.at`,
    [userId],
  );
  const out: Stats = { total: blank(), trips: {} };
  const periods = (tripId: string) => [out.total, (out.trips[tripId] ??= blank())];
  const add = (tripId: string, at: string, f: (c: Counts) => void) => {
    for (const p of periods(tripId)) {
      f(p.all);
      if (at >= weekAgo) f(p.week);
    }
  };
  for (const c of checks) {
    // "since" is the first saved check (they come oldest first)
    for (const p of periods(c.trip_id)) p.since ??= c.at;
    add(c.trip_id, c.at, (n) => {
      n.checks++;
      if (c.source === "kiwi") n.kiwi++;
      else n.buy++;
      if (c.trigger === "cron") n.auto++;
      else n.manual++;
    });
  }
  for (const a of alerts)
    add(a.trip_id, a.at, (n) => {
      n.alerts++;
      if (a.kind !== "fare_check_done") n.inBudget++;
    });
  return out;
}

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
export const countsLine = (c: Counts) =>
  `${many(c.checks, "fare check")} (${c.kiwi} Kiwi free, ${c.buy} Buy x402 paid; ${c.auto} automatic timer, ${c.manual} Check fares now) · ${many(c.alerts, "fare alert")} sent, ${c.inBudget} within budget`;
export const sinceText = (p: Period, timeZone: string) =>
  p.since ? `since ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone }).format(new Date(p.since))}` : "no saved checks yet";
/** The two lines for one trip, or for all trips. */
export const periodLines = (p: Period, timeZone: string) => [`Last 7 days: ${countsLine(p.week)}`, `All time (${sinceText(p, timeZone)}): ${countsLine(p.all)}`];

/** The same counts, short enough for a chat message. */
export const shortCounts = (c: Counts) => `${many(c.checks, "check")}, ${many(c.alerts, "alert")} (${c.inBudget} in budget)`;
export const shortLines = (p: Period, timeZone: string) =>
  p.since ? [`7 days: ${shortCounts(p.week)}`, `${sinceText(p, timeZone).replace(/^s/, "S").replace(/ \d{4}$/, "")}: ${shortCounts(p.all)}`] : ["No saved checks yet"];
