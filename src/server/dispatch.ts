import "server-only";
import { fareStats, periodLines, shortLines, type Period } from "./stats";
import { all, one, run, type DB } from "./db";
import { summaryOn, type UserRow } from "./auth/sessions";
import { alertEmail, emailBlocked, NEEDS_DOMAIN, sendEmail, summaryEmail, type Mail, type SendResult } from "./email";
import { escapeHtml, sendTelegram, type TgButton } from "./telegram";
import { approvalById, decisionUrl } from "./approvals";
import { AGENT_VAULT_APPROVALS, WHY_AGENT_VAULT } from "@/lib/setup-steps";

/**
 * Sends queued notifications.
 *  IMPORTANT → Telegram with sound + email, instantly.
 *  ROUTINE   → Telegram silently (disable_notification), and into the daily summary email if it is on.
 *  "Send everything instantly" → both channels, instantly, for every event.
 * Respects per-event, per-channel settings; retries failures with backoff; stays inside
 * free-tier limits (Resend 100 emails/day, ~2/s; Telegram ~30 msgs/s).
 */
const BACKOFF_MIN = [1, 5, 30, 120];
const EMAIL_DAILY_BUDGET = 90;

type Row = {
  id: string; user_id: string; channel: "telegram" | "email"; priority: "important" | "routine"; title: string; status: string;
  attempts: number; created_at: string; payload: string | null; mock: number;
};
type Payload = { kind: string; body: string; link: string | null; approvalId?: string | null; linkLabel?: string | null };

export type Senders = {
  telegram: (chatId: string, html: string, opts: { silent?: boolean; buttons?: TgButton[][] }) => Promise<{ ok: boolean; status: number; description?: string; retryAfter?: number }>;
  email: (m: Mail) => Promise<SendResult>;
  sleep: (ms: number) => Promise<void>;
};
export const realSenders: Senders = { telegram: sendTelegram, email: sendEmail, sleep: (ms) => new Promise((r) => setTimeout(r, ms)) };

function telegramHtml(r: Row, p: Payload, tz: string) {
  const when = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz }).format(new Date(r.created_at));
  return `<b>${escapeHtml(r.title)}</b>\n${escapeHtml(p.body)}${inAgentVault(p) ? `\n${WHY_AGENT_VAULT}` : ""}\n<i>${escapeHtml(when)}</i>`;
}

/** Agent Vault's own approvals (card, security code, new seller, sign-in code): Meno can only send the owner there. */
const inAgentVault = (p: Payload) => (p.kind === "approval_needed" || p.kind === "price_changed") && !p.approvalId;

function buttons(p: Payload, appUrl: string): TgButton[][] {
  const pause = { text: "⏸ Pause Meno", callback_data: "pause" };
  if (p.approvalId)
    return [
      [{ text: "✅ Approve once", callback_data: `ap:${p.approvalId}:y` }, { text: "✖ Decline", callback_data: `ap:${p.approvalId}:n` }],
      [{ text: "Open in Meno", url: `${appUrl}/approvals` }, pause],
    ];
  const rows: TgButton[][] = [];
  if (inAgentVault(p)) rows.push([{ text: "Open approval in Agent Vault", url: AGENT_VAULT_APPROVALS }]);
  if (p.linkLabel && p.link) {
    rows.push([{ text: p.linkLabel, url: p.link }]);
    rows.push([{ text: "Open in Meno", url: `${appUrl}/fare-watch` }, pause]);
    return rows;
  }
  rows.push([{ text: "Open in Meno", url: inAgentVault(p) ? `${appUrl}/approvals` : (p.link ?? `${appUrl}/activity`) }, pause]);
  return rows;
}

async function setStatus(db: DB, id: string, status: string, extra: { error?: string | null; attempts?: number; nextAt?: string | null } = {}) {
  await run(db, "UPDATE notifications SET status = ?, last_error = ?, attempts = COALESCE(?, attempts), next_attempt_at = ?, sent_at = CASE WHEN ? = 'sent' THEN ? ELSE sent_at END WHERE id = ?", [
    status,
    extra.error ?? null,
    extra.attempts ?? null,
    extra.nextAt ?? null,
    status,
    new Date().toISOString(),
    id,
  ]);
}

async function retry(db: DB, r: Row, error: string, afterSec?: number) {
  const attempts = r.attempts + 1;
  if (attempts > BACKOFF_MIN.length) return setStatus(db, r.id, "failed", { error, attempts });
  const next = new Date(Date.now() + (afterSec ? afterSec * 1000 : BACKOFF_MIN[attempts - 1] * 60_000)).toISOString();
  return setStatus(db, r.id, "failed-retrying", { error, attempts, nextAt: next });
}

export async function dispatch(db: DB, opts: { userId?: string; limit?: number; senders?: Senders } = {}) {
  const s = opts.senders ?? realSenders;
  const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const now = new Date().toISOString();
  const rows = await all<Row>(
    db,
    `SELECT * FROM notifications WHERE sample = 0 AND status IN ('queued', 'failed-retrying') AND (next_attempt_at IS NULL OR next_attempt_at <= ?)
     ${opts.userId ? "AND user_id = ?" : ""} ORDER BY created_at LIMIT ?`,
    opts.userId ? [now, opts.userId, opts.limit ?? 30] : [now, opts.limit ?? 30],
  );
  const users = new Map<string, UserRow | null>();
  const prefsCache = new Map<string, Record<string, { telegram: number; email: number }>>();
  const day = new Date();
  day.setUTCHours(0, 0, 0, 0);
  let emailsToday = (await one<{ n: number }>(db, "SELECT COUNT(*) AS n FROM notifications WHERE channel = 'email' AND status = 'sent' AND sent_at >= ?", [day.toISOString()]))?.n ?? 0;
  const result = { sent: 0, summary: 0, failed: 0, undeliverable: 0 };

  for (const r of rows) {
    if (!users.has(r.user_id)) users.set(r.user_id, await one<UserRow>(db, "SELECT * FROM users WHERE id = ?", [r.user_id]));
    const u = users.get(r.user_id);
    if (!u) continue;
    if (!prefsCache.has(u.id)) {
      const pr = await all<{ kind: string; telegram: number; email: number }>(db, "SELECT kind, telegram, email FROM notification_prefs WHERE user_id = ?", [u.id]);
      prefsCache.set(u.id, Object.fromEntries(pr.map((x) => [x.kind, x])));
    }
    // take it first: two runs at the same moment never send the same alert twice. After a crash it is free again in 2 minutes.
    const mine = await run(db, "UPDATE notifications SET next_attempt_at = ? WHERE id = ? AND status IN ('queued', 'failed-retrying') AND (next_attempt_at IS NULL OR next_attempt_at <= ?)", [new Date(Date.parse(now) + 120_000).toISOString(), r.id, now]);
    if (mine.changes !== 1) continue;
    const p: Payload = JSON.parse(r.payload ?? "{}");
    const pref = prefsCache.get(u.id)![p.kind];
    if (pref && !pref[r.channel]) {
      await setStatus(db, r.id, "undeliverable", { error: "Turned off in your settings" });
      result.undeliverable++;
      continue;
    }
    const instant = r.priority === "important" || !!u.send_everything;

    if (r.channel === "telegram") {
      if (!u.telegram_chat_id) {
        await setStatus(db, r.id, "undeliverable", { error: "Telegram isn't connected" });
        result.undeliverable++;
        continue;
      }
      const res = await s.telegram(u.telegram_chat_id, telegramHtml(r, p, u.timezone), { silent: !instant, buttons: buttons(p, appUrl) });
      if (res.ok) {
        await setStatus(db, r.id, "sent");
        result.sent++;
      } else if (res.status === 403 || res.status === 400) {
        await setStatus(db, r.id, "undeliverable", { error: res.status === 403 ? "The bot was blocked or the chat was removed" : (res.description ?? "Rejected by Telegram").slice(0, 120) });
        result.undeliverable++;
      } else {
        await retry(db, r, (res.description ?? `Telegram error ${res.status}`).slice(0, 120), res.retryAfter);
        result.failed++;
      }
      await s.sleep(40);
      continue;
    }

    // email
    if (emailBlocked(u.email)) {
      await setStatus(db, r.id, "undeliverable", { error: NEEDS_DOMAIN });
      result.undeliverable++;
      continue;
    }
    if (!instant && !summaryOn(u)) {
      await setStatus(db, r.id, "undeliverable", { error: "Daily summary is off" });
      result.undeliverable++;
      continue;
    }
    if (!instant) {
      await setStatus(db, r.id, "in-summary");
      result.summary++;
      continue;
    }
    if (emailsToday >= EMAIL_DAILY_BUDGET) {
      await retry(db, r, "Daily email limit reached; will retry", 3600);
      result.failed++;
      continue;
    }
    // signed links are made here, right before sending: they are never stored
    const ask = p.approvalId ? await approvalById(db, p.approvalId) : null;
    const open = ask?.status === "pending" && Date.parse(ask.expires_at) > Date.now() ? ask : null;
    const mail = alertEmail({ title: r.title, body: inAgentVault(p) ? `${p.body} ${WHY_AGENT_VAULT}` : p.body, link: inAgentVault(p) ? AGENT_VAULT_APPROVALS : p.approvalId && !open ? `${appUrl}/approvals` : p.link, linkLabel: p.linkLabel, decide: open ? { approve: decisionUrl(appUrl, open, "approve"), decline: decisionUrl(appUrl, open, "decline") } : undefined, at: r.created_at, timeZone: u.timezone, important: r.priority === "important" });
    const res = await s.email({ to: u.email, ...mail });
    if (res.ok) {
      await setStatus(db, r.id, "sent");
      emailsToday++;
      result.sent++;
    } else if (res.reason === "sender-test-mode" || res.reason === "not-configured") {
      await setStatus(db, r.id, "undeliverable", { error: res.reason === "sender-test-mode" ? NEEDS_DOMAIN : "Email isn't configured" });
      result.undeliverable++;
    } else {
      await retry(db, r, `Email ${res.reason}${res.detail ? ` ${res.detail}` : ""}`);
      result.failed++;
    }
    await s.sleep(550);
  }
  return result;
}

/** Local hour:minute and date for a user. */
function localNow(tz: string, d = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}` };
}

type Scope = { label: string; period: Period };

/** The summary's numbers: all trips, then each of the user's own trips. */
async function summaryScopes(db: DB, u: UserRow, now?: Date): Promise<Scope[]> {
  const st = await fareStats(db, u.id, now);
  const trips = await all<{ id: string; from_code: string; to_code: string }>(db, "SELECT id, from_code, to_code FROM trips WHERE user_id = ? AND sample = 0 ORDER BY date_from, id", [u.id]);
  const none = { checks: 0, kiwi: 0, buy: 0, auto: 0, manual: 0, alerts: 0, inBudget: 0 };
  return [
    { label: "All trips", period: st.total },
    ...trips.map((t) => ({ label: `${t.from_code} → ${t.to_code}`, period: st.trips[t.id] ?? { week: none, all: none, since: null } })),
  ];
}

const TG_TRIPS = 10;
function summaryTelegram(scopes: Scope[], u: UserRow, waiting: number, now: Date) {
  const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: u.timezone }).format(now);
  const shown = scopes.slice(0, TG_TRIPS + 1);
  const t = scopes[0].period.all;
  const blocks = shown.map((s, i) => {
    const lines = shortLines(s.period, u.timezone);
    if (!i && s.period.since) lines.push(`Checks: ${t.kiwi} free, ${t.buy} paid · ${t.auto} by timer, ${t.manual} Check fares now`);
    return `<b>${escapeHtml(s.label)}</b>\n${lines.map(escapeHtml).join("\n")}`;
  });
  if (scopes.length > shown.length) blocks.push(`…and ${scopes.length - shown.length} more in Meno`);
  if (waiting && !emailBlocked(u.email)) blocks.push(`${waiting} routine update${waiting === 1 ? " is" : "s are"} in your summary email.`);
  return `<b>Meno daily summary · ${escapeHtml(day)}</b>\n\n${blocks.join("\n\n")}`;
}

/**
 * The daily summary at each user's chosen local time, for everyone who has it switched on: one email
 * (waiting routine updates and the fare numbers) and one short Telegram message, even on a quiet day.
 * Each goes out once a day. `force` is the Settings button: the email only, now, without using up today's.
 */
export async function sendDailySummaries(db: DB, opts: { userId?: string; force?: boolean; senders?: Senders; now?: Date } = {}) {
  const s = opts.senders ?? realSenders;
  const appUrl = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const now = opts.now ?? new Date();
  const users = await all<UserRow>(db, `SELECT * FROM users ${opts.userId ? "WHERE id = ?" : ""}`, opts.userId ? [opts.userId] : []);
  const out: { user: string; sent: boolean; items: number; telegram?: boolean; reason?: string }[] = [];
  for (const u of users) {
    const { date, hm } = localNow(u.timezone, now);
    if (!opts.force && (!summaryOn(u) || hm < u.summary_time)) continue;
    const blocked = emailBlocked(u.email);
    if (blocked && opts.force) out.push({ user: u.id, sent: false, items: 0, reason: "blocked" });
    const emailDue = !blocked && (opts.force || u.last_summary_date !== date);
    const tgDue = !opts.force && !!u.telegram_chat_id && u.last_summary_tg_date !== date;
    if (!emailDue && !tgDue) continue;
    const items = await all<Row>(db, "SELECT * FROM notifications WHERE user_id = ? AND channel = 'email' AND status = 'in-summary' AND sample = 0 ORDER BY created_at", [u.id]);
    const scopes = await summaryScopes(db, u, now);
    const result: (typeof out)[number] = { user: u.id, sent: false, items: items.length };

    // today is taken before sending, so two runs at the same moment never send it twice
    const take = async (col: "last_summary_date" | "last_summary_tg_date") =>
      (await run(db, `UPDATE users SET ${col} = ? WHERE id = ? AND COALESCE(${col}, '') != ?`, [date, u.id, date])).changes === 1;
    const giveBack = (col: "last_summary_date" | "last_summary_tg_date") => run(db, `UPDATE users SET ${col} = ? WHERE id = ?`, [u[col], u.id]);

    if (tgDue && (await take("last_summary_tg_date"))) {
      const res = await s.telegram(u.telegram_chat_id!, summaryTelegram(scopes, u, items.length, now), { silent: true, buttons: [[{ text: "Open Fare watch", url: `${appUrl}/fare-watch` }]] });
      result.telegram = res.ok;
      // a blocked bot or a rejected message won't get better; anything else is tried again at the next run
      if (!res.ok && res.status !== 400 && res.status !== 403) await giveBack("last_summary_tg_date");
    }

    if (emailDue && (opts.force || (await take("last_summary_date")))) {
      const mail = summaryEmail({
        items: items.map((i) => ({ title: i.title, body: (JSON.parse(i.payload ?? "{}") as Payload).body ?? "", at: i.created_at })),
        timeZone: u.timezone,
        appUrl,
        stats: scopes.map((x) => ({ label: x.label, lines: periodLines(x.period, u.timezone) })),
      });
      const res = await s.email({ to: u.email, ...mail });
      if (res.ok) {
        if (items.length) await db.batch(items.map((i) => ({ sql: "UPDATE notifications SET status = 'sent', sent_at = ? WHERE id = ?", args: [new Date().toISOString(), i.id] })), "write");
        result.sent = true;
      } else {
        result.reason = res.reason;
        if (!opts.force && (res.reason === "network" || res.reason === "rejected")) await giveBack("last_summary_date");
      }
      await s.sleep(550);
    }
    out.push(result);
  }
  return out;
}
