import "server-only";
import { all, newId, nowIso, one, run, type DB } from "../db";
import type { UserRow } from "../auth/sessions";
import type { TripRow, BookingRow } from "../repo";
import { activityStmt, type ActivityInput } from "../repo";
import { noticeStmts, type Notice } from "../notify";
import { FLIGHTS_X402_PRICE } from "@/lib/celo";
import { celoscanTx, money } from "@/lib/format";
import type { EventKind } from "@/lib/events";
import { capAllows, convert, evaluateFare, fareTotal, namesMatch, pickCheapest, round2, type Fare, type FarePick, type Rates, type TripRules } from "./rules";
import { liveSearch, mockSearch, nextSearchDate, normalizeFares, type LiveOutcome } from "./fares";
import type { AgentVault, CatalogCard } from "./agentvault";
import { isBookingCom } from "./av-oauth";
import { feeNote, fareWarnings } from "./price";
import { overMaxBooking, returnAutoCheck, takeAutoCheck } from "../user-limits";
import { plainError } from "@/lib/plain-error";
import { checkSignIn, signInAllowed, type PreparedBooking } from "./signin";
import { askApproval, recentlyDeclined, returnApproval, takeApproval } from "../approvals";
import type { Llm, Msg, ToolSpec } from "./llm";

/**
 * Meno's agent loop. The LLM orchestrates by calling these tools; every tool enforces the rules
 * itself (pause, daily cap, cheapest-by-total, identity gate, one open booking per trip), so a
 * confused model can't skip a step or pay without Agent Vault's approval. If the LLM is missing or
 * fails, the same tools run in a fixed order (deterministic fallback).
 */

export type RunMode = "mock" | "live";
export type Step = { tool: string; args: Record<string, unknown>; ok: boolean; summary: string };
type TripState = { checkId?: string; date?: string; fares?: Fare[]; pick?: FarePick | null; identity?: { allowed: boolean; reason: string; verified: boolean }; bookingId?: string };

export type RunContext = {
  db: DB;
  user: UserRow;
  mode: RunMode;
  av: AgentVault;
  llm: Llm | null;
  rates: Rates;
  runId: string;
  trigger: "manual" | "cron" | "test";
  deadline: number;
  steps: Step[];
  trips: Map<string, TripState>;
  tripIds?: string[];
  appUrl: string;
  /** tests only: replaces the fare search */
  fareOverride?: (q: { origin: string; destination: string; date: string }) => import("./fares").FareResult;
  /** Re-process one already-paid live answer (no payment): replaces that check's rows, keeps its tx hash. */
  replay?: { tripId: string; date: string; body: unknown; txHash: string; amount: number; replacesCheckId: string };
};

const M = (ctx: RunContext) => (ctx.mode === "mock" ? "[MOCK] " : "");
const appLink = (ctx: RunContext, path: string) => `${ctx.appUrl.replace(/\/$/, "")}${path}`;

/** Writes one activity row and queues its notifications in a single transaction. */
/** A fare-data payment still open in Agent Vault (app_kv "x402:pending:<userId>"): collected before any new paid call. */
type OpenPayment = { tripId: string; date: string; key: string; wait: string | null; idempotencyKey: string | null; at: string; expiresAt: string | null; approvalId?: string | null; autoDay?: string | null };

async function record(ctx: RunContext, a: ActivityInput & { kind: EventKind }, notice?: Omit<Notice, "kind" | "mock">) {
  const act = activityStmt(ctx.user.id, { ...a, title: M(ctx) + a.title });
  const actId = (act as { args: unknown[] }).args[0] as string;
  const stmts = [act, ...(notice ? noticeStmts(ctx.user.id, { kind: a.kind, title: M(ctx) + notice.title, body: notice.body, link: notice.link, mock: ctx.mode === "mock" }, actId) : [])];
  await ctx.db.batch(stmts, "write");
  if (ctx.mode === "mock") await run(ctx.db, "UPDATE activity SET mock = 1 WHERE id = ?", [actId]);
}

export const tripRules = (t: TripRow): TripRules => ({
  minPrice: t.min_price,
  maxPrice: t.max_price,
  currency: t.currency,
  maxStops: t.max_stops,
  maxLayoverH: t.max_layover_h,
  allowOvernightChange: !!t.allow_overnight_change,
  nightFrom: t.night_from,
  nightTo: t.night_to,
  dateFrom: t.date_from,
  dateTo: t.date_to,
});

async function capSpend(ctx: RunContext) {
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  // real money only counts real checks; in MOCK mode the simulated checks count too, so the cap can be demonstrated
  const r = await one<{ s: number }>(ctx.db, `SELECT COALESCE(SUM(x402_amount), 0) AS s FROM fare_checks WHERE user_id = ? AND sample = 0 AND at >= ? ${ctx.mode === "live" ? "AND mock = 0" : ""}`, [
    ctx.user.id,
    start.toISOString(),
  ]);
  // a fresh check bought for another agent counts too (owner only)
  const sold = ctx.mode === "live" ? ((await one<{ s: number }>(ctx.db, "SELECT COALESCE(SUM(amount_usdt), 0) AS s FROM activity WHERE user_id = ? AND kind = 'agent_log' AND title LIKE 'Seller%' AND at >= ?", [ctx.user.id, start.toISOString()]))?.s ?? 0) : 0;
  return (r?.s ?? 0) + sold;
}

const getTrip = (ctx: RunContext, id: string) => one<TripRow>(ctx.db, "SELECT * FROM trips WHERE id = ? AND user_id = ? AND sample = 0", [id, ctx.user.id]);
const state = (ctx: RunContext, id: string) => {
  if (!ctx.trips.has(id)) ctx.trips.set(id, {});
  return ctx.trips.get(id)!;
};

/* ================================================================ tools ================================================================ */

type Handler = (ctx: RunContext, args: Record<string, unknown>) => Promise<Record<string, unknown>>;

const tools: Record<string, { spec: ToolSpec; run: Handler }> = {
  get_active_trips: {
    spec: { name: "get_active_trips", description: "List the user's trips that Meno should check now (not paused).", parameters: { type: "object", properties: {} } },
    async run(ctx) {
      const rows = await all<TripRow>(ctx.db, "SELECT * FROM trips WHERE user_id = ? AND sample = 0 AND status != 'paused' ORDER BY COALESCE(last_checked_at, '') ASC", [ctx.user.id]);
      const list = ctx.tripIds ? rows.filter((t) => ctx.tripIds!.includes(t.id)) : rows;
      return {
        paused: !!ctx.user.paused,
        trips: list.map((t) => ({ trip_id: t.id, route: `${t.from_code} → ${t.to_code}`, dates: `${t.date_from}..${t.date_to}`, budget: `${t.min_price}-${t.max_price} ${t.currency}`, status: t.status })),
      };
    },
  },

  check_fares: {
    spec: {
      name: "check_fares",
      description: "Get live fares for one trip. Costs one x402 payment (0.023 USD₮) from the user's Agent Vault wallet; refuses when Meno is paused or the daily cap is reached.",
      parameters: { type: "object", properties: { trip_id: { type: "string" } }, required: ["trip_id"] },
    },
    async run(ctx, { trip_id }) {
      const t = await getTrip(ctx, String(trip_id));
      if (!t) return { error: "unknown trip" };
      if (ctx.user.paused) return { error: "Meno is paused. No checks or payments until the user resumes." };
      if (t.status === "paused") return { error: "This trip is paused." };
      const spent = await capSpend(ctx);
      if (!capAllows(spent, FLIGHTS_X402_PRICE, ctx.user.x402_daily_cap)) {
        const already = await one(ctx.db, "SELECT 1 AS x FROM activity WHERE user_id = ? AND kind = 'daily_cap_reached' AND at >= ?", [ctx.user.id, new Date().toISOString().slice(0, 10)]);
        if (!already)
          await record(
            ctx,
            { kind: "daily_cap_reached", title: "Daily x402 cap reached", detail: `Spent ${spent.toFixed(3)} of ${ctx.user.x402_daily_cap.toFixed(2)} USD₮ today. Paid checks pause until tomorrow.`, tone: "wait" },
            { title: "Daily x402 cap reached", body: `Meno spent ${spent.toFixed(3)} USD₮ on fare checks today (cap ${ctx.user.x402_daily_cap.toFixed(2)}). Paid checks pause until tomorrow. Raise the cap in Settings if you want more checks.`, link: appLink(ctx, "/settings") },
          );
        return { error: "Daily x402 cap reached. No more paid checks today." };
      }

      const recent = await all<{ search_date: string }>(ctx.db, "SELECT search_date FROM fare_checks WHERE trip_id = ? AND user_id = ? AND search_date IS NOT NULL ORDER BY at DESC LIMIT 30", [t.id, ctx.user.id]);
      let date = nextSearchDate(t.date_from, t.date_to, recent.map((r) => r.search_date).reverse());
      let q = { origin: t.from_code, destination: t.to_code, date, adults: t.adults, cabin: t.cabin, originTz: t.from_tz };

      let result;
      try {
        if (ctx.mode === "live" && ctx.replay?.tripId === t.id) {
          // re-reads an answer that was ALREADY PAID (its tx is on Celo), e.g. after a parser fix. Never calls pay_request.
          const rp = ctx.replay;
          date = rp.date;
          q = { ...q, date: rp.date };
          await ctx.db.batch(
            [
              { sql: "DELETE FROM fares WHERE check_id = ? AND user_id = ?", args: [rp.replacesCheckId, ctx.user.id] },
              { sql: "DELETE FROM fare_checks WHERE id = ? AND user_id = ? AND tx_hash = ?", args: [rp.replacesCheckId, ctx.user.id, rp.txHash] },
            ],
            "write",
          );
          const fares = normalizeFares(rp.body, q.originTz, rp.date);
          result = { fares, paid: { amount: rp.amount, token: "USDT", txHash: rp.txHash, confirmed: true }, mock: false, rawCount: fares.length, replayed: true };
        } else if (ctx.mode === "live") {
          const handle = ctx.user.av_wallet_handle ?? (await ctx.av.catalog()).wallets[0]?.card;
          if (!handle) return { error: "No Agent Vault wallet available to pay for fare data." };
          const pendKey = `x402:pending:${ctx.user.id}`;
          let approvalId: string | null = null;
          let autoDay: string | null = null;
          // nothing was paid: the user gets their approval (or automatic check) back
          const giveBack = async () => {
            if (approvalId) await returnApproval(ctx.db, approvalId);
            else if (autoDay) await returnAutoCheck(ctx.db, ctx.user.id, autoDay);
          };
          const budgetMs = Math.max(0, ctx.deadline - Date.now() - 8_000);
          const open = await one<{ value: string }>(ctx.db, "SELECT value FROM app_kv WHERE key = ?", [pendKey]);
          let out: LiveOutcome;
          if (open) {
            // a fare-data payment is still open in Agent Vault (waiting for the owner): collect it, never start a second one
            const p = JSON.parse(open.value) as OpenPayment;
            approvalId = p.approvalId ?? null;
            autoDay = p.autoDay ?? null;
            if (p.tripId !== t.id) return { error: "A fare-data payment for another trip is waiting for approval in Agent Vault. Meno collects it first." };
            date = p.date;
            q = { ...q, date: p.date };
            out = await liveSearch(ctx.av, handle, q, p.key, { budgetMs, resume: { wait: p.wait, resumeKey: p.idempotencyKey } });
          } else {
            // this user's own yes (one yes, one payment), or one of this user's own automatic checks. Nothing is shared.
            const ap = await takeApproval(ctx.db, ctx.user.id, "fare_check", t.id);
            if (ap) approvalId = ap.id;
            else {
              autoDay = await takeAutoCheck(ctx.db, ctx.user.id);
              if (!autoDay) {
                if (await recentlyDeclined(ctx.db, ctx.user.id, "fare_check", t.id)) return { error: "The owner declined this fare check. Nothing paid." };
                await askApproval(ctx.db, ctx.user.id, { kind: "fare_check", tripId: t.id, title: `Check fares ${t.from_code} → ${t.to_code}?`, body: `One live fare check for ${t.name || "your trip"} costs ${FLIGHTS_X402_PRICE} USD₮ from your Agent Vault wallet. Nothing is paid until you approve.` });
                return { error: "Waiting for the owner to approve this fare check. Nothing paid." };
              }
            }
            try {
              out = await liveSearch(ctx.av, handle, q, `${t.id}:${date}:${ctx.runId}`, { budgetMs });
            } catch (e) {
              // nothing was paid (no transaction): give the owner's approved call back
              if ((e as { unpaid?: boolean }).unpaid) await giveBack();
              throw e;
            }
          }
          await run(ctx.db, "INSERT INTO app_kv (key, value, updated_at) VALUES ('live:lastPayAnswer', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at", [
            JSON.stringify({ date, route: `${q.origin}-${q.destination}`, kind: out.kind, text: out.kind === "fares" ? out.result.rawText : out.rawText }).slice(0, 8_000),
            nowIso(),
          ]);
          const route = `${t.from_code} → ${t.to_code}`;
          if (out.kind === "pending") {
            const p: OpenPayment = { tripId: t.id, date, key: open ? (JSON.parse(open.value) as OpenPayment).key : `${t.id}:${date}:${ctx.runId}`, wait: out.pending.wait, idempotencyKey: out.pending.idempotencyKey, at: open ? (JSON.parse(open.value) as OpenPayment).at : nowIso(), expiresAt: out.pending.expiresAt, approvalId, autoDay };
            await run(ctx.db, "INSERT INTO app_kv (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at", [pendKey, JSON.stringify(p), nowIso()]);
            if (!open) {
              const who = out.pending.site ? ` to ${out.pending.site}` : "";
              await record(
                ctx,
                { kind: "approval_needed", title: `Approve the fare-data payment · ${route}`, detail: `Agent Vault is waiting for you to approve ${FLIGHTS_X402_PRICE} USD₮${who} for live fares on ${date}. Nothing is paid until you approve. Meno collects the fares on the next check.`, tone: "wait", tripId: t.id },
                { title: `Approve ${FLIGHTS_X402_PRICE} USD₮ for fare data`, body: `Agent Vault needs your OK for Meno's fare check ${route} (${date}): ${FLIGHTS_X402_PRICE} USD₮${who}. Approve it from Agent Vault's email or dashboard banner. Nothing is paid until you approve.`, link: "https://app.agentvault.io/dashboard" },
              );
            }
            return { pending: true, error: "The fare-data payment is waiting for the owner's approval in Agent Vault. Nothing paid yet; no second payment started." };
          }
          if (out.kind === "denied" || out.kind === "expired") {
            await run(ctx.db, "DELETE FROM app_kv WHERE key = ?", [pendKey]);
            await giveBack();
            await record(
              ctx,
              out.kind === "denied"
                ? { kind: "approval_denied", title: `Fare-data payment declined · ${route}`, detail: "You declined it in Agent Vault. Nothing was paid.", tone: "idle", tripId: t.id }
                : { kind: "agent_note", title: `Fare-data approval expired · ${route}`, detail: "The approval window in Agent Vault ran out. Nothing was paid.", tone: "idle", tripId: t.id },
              { title: out.kind === "denied" ? "Fare-data payment declined" : "Fare-data approval expired", body: `Nothing was paid for the fare check ${route}. Meno tries again on the next check.` },
            );
            return { error: out.kind === "denied" ? "The owner declined the fare-data payment. Nothing was paid." : "The approval expired. Nothing was paid." };
          }
          if (out.kind === "unknown") {
            // never retried with a new request: it could pay twice. Kept only if Agent Vault gave a key to re-check it.
            if (out.pending?.idempotencyKey) {
              const prev = open ? (JSON.parse(open.value) as OpenPayment) : null;
              const p: OpenPayment = { tripId: t.id, date, key: prev?.key ?? `${t.id}:${date}:${ctx.runId}`, wait: null, idempotencyKey: out.pending.idempotencyKey, at: prev?.at ?? nowIso(), expiresAt: null, approvalId, autoDay };
              await run(ctx.db, "INSERT INTO app_kv (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at", [pendKey, JSON.stringify(p), nowIso()]);
            } else await run(ctx.db, "DELETE FROM app_kv WHERE key = ?", [pendKey]);
            await record(
              ctx,
              { kind: "agent_note", title: `Payment outcome unknown · ${route}`, detail: `Agent Vault could not confirm whether the ${FLIGHTS_X402_PRICE} USD₮ fare-data payment went through (${out.message}). Check it in your Agent Vault wallet. Meno will not pay again with a new request.`, tone: "bad", tripId: t.id },
              { title: "Fare-data payment: outcome unknown", body: `Check the ${FLIGHTS_X402_PRICE} USD₮ payment for ${route} in your Agent Vault wallet. Meno will not pay again with a new request.`, link: "https://app.agentvault.io/dashboard" },
            );
            return { error: "Payment outcome unknown. Meno will not pay again with a new request." };
          }
          await run(ctx.db, "DELETE FROM app_kv WHERE key = ?", [pendKey]);
          result = out.result;
          await run(ctx.db, "INSERT INTO app_kv (key, value, updated_at) VALUES ('live:lastFareBody', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at", [
            // the whole answer (logos dropped) so a parser fix can re-read it without paying again
            JSON.stringify({ date, route: `${q.origin}-${q.destination}`, parsed: result.fares.length, raw: result.raw }, (k, v) => (k === "airline_logo" ? undefined : v)).slice(0, 400_000),
            nowIso(),
          ]);
        } else if (ctx.fareOverride) {
          result = ctx.fareOverride(q);
        } else {
          result = mockSearch(q, { min: convert(t.min_price, t.currency, "USD", ctx.rates), max: convert(t.max_price, t.currency, "USD", ctx.rates) });
        }
      } catch (e) {
        await record(ctx, { kind: "fare_check_done", title: `Fare check failed · ${t.from_code} → ${t.to_code}`, detail: plainError(e), tone: "bad", tripId: t.id });
        return { error: (e as Error).message };
      }

      const rules = tripRules(t);
      const checkId = newId("fc_");
      const stmts = [
        {
          sql: `INSERT INTO fare_checks (id, user_id, trip_id, at, status, x402_amount, x402_token, tx_hash, fares_count, mock, search_date, run_id)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [checkId, ctx.user.id, t.id, nowIso(), result.fares.length ? "ok" : "no-fares", result.paid.amount, result.paid.token, result.paid.txHash, result.fares.length, result.mock ? 1 : 0, date, ctx.runId],
        },
        ...result.fares.map((f) => {
          const v = evaluateFare(f, rules, ctx.rates);
          let usd = 0;
          try {
            usd = convert(fareTotal(f), f.currency, "USD", ctx.rates);
          } catch {
            /* rate missing: verdict already invalid */
          }
          return {
            sql: `INSERT INTO fares (id, user_id, check_id, trip_id, airline, flight, depart, arrive, stops, layover_mins, base, bags, fees, currency, total_usd, valid, reason, raw)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            args: [
              newId("f_"), ctx.user.id, checkId, t.id, f.airline, f.flight, f.departUtc, f.arriveLocal ?? null, f.stops, Math.max(0, ...f.layovers.map((l) => l.mins)),
              f.base, f.bags, f.fees + (f.seats ?? 0), f.currency, usd, v.valid ? 1 : 0, v.reasons.join("; ") || null, JSON.stringify({ id: f.id, departLocal: f.departLocal, layovers: f.layovers, durationMins: f.durationMins ?? null, bookingUrl: f.bookingUrl ?? null, bagsKnown: !!f.bagsKnown, seatsKnown: !!f.seatsKnown, warnings: fareWarnings(f) }),
            ],
          };
        }),
        { sql: "UPDATE trips SET last_checked_at = ? WHERE id = ? AND user_id = ?", args: [nowIso(), t.id, ctx.user.id] },
      ];
      await ctx.db.batch(stmts, "write");
      // only the OWNER's own live checks are resold; other users' checks never are
      if (ctx.mode === "live" && !result.mock && !result.replayed && result.fares.length && q.adults === 1 && q.cabin === "Economy" && ctx.user.email === process.env.OWNER_EMAIL?.trim().toLowerCase())
        await (await import("../seller/seller")).putCache(ctx.db, { from: q.origin, to: q.destination, date }, result.fares).catch(() => {});

      const tok = result.paid.token === "USDT" ? "USD₮" : result.paid.token;
      if (result.replayed) {
        // the payment is already in Activity (with its Celoscan link): no second payment entry or alert
      } else if (result.mock || result.paid.confirmed !== false) {
        const paidDetail = result.mock ? `MOCK: no payment made (a live check costs ${FLIGHTS_X402_PRICE} USD₮)` : `Paid ${result.paid.amount} ${tok} on Celo`;
        await record(
          ctx,
          { kind: "x402_payment", title: "x402 payment · fare check", detail: `${paidDetail} · live fares ${t.from_code} → ${t.to_code}, ${date}`, tone: "watch", txHash: result.paid.txHash, amountUsdt: result.paid.amount, tripId: t.id },
          { title: `x402 payment · ${result.paid.amount} ${tok}`, body: `${paidDetail} for fares ${t.from_code} → ${t.to_code} on ${date}.`, link: result.paid.txHash ? celoscanTx(result.paid.txHash) : appLink(ctx, "/wallet") },
        );
      } else {
        // fares came back but Agent Vault reported no transaction: never shown as paid
        await record(
          ctx,
          { kind: "x402_payment", title: "Fare data received · payment not confirmed", detail: `Agent Vault returned fares ${t.from_code} → ${t.to_code} (${date}) without a Celo transaction. Check your Agent Vault wallet.`, tone: "wait", tripId: t.id },
          { title: "Fare data received · payment not confirmed", body: `Agent Vault returned fares for ${t.from_code} → ${t.to_code} without a transaction hash. Check your Agent Vault wallet.`, link: appLink(ctx, "/wallet") },
        );
      }

      const st = state(ctx, t.id);
      st.checkId = checkId;
      st.date = date;
      st.fares = result.fares;
      return {
        check_id: checkId,
        date,
        fares: result.fares.map((f) => {
          const v = evaluateFare(f, rules, ctx.rates);
          return { fare_id: f.id, airline: f.airline, flight: f.flight, departs_local: f.departLocal, stops: f.stops, total: v.totalInTripCurrency, currency: rules.currency, valid: v.valid, problems: v.reasons };
        }),
      };
    },
  },

  evaluate_fare: {
    spec: {
      name: "evaluate_fare",
      description: "Explain whether one fare from the last check passes the trip's rules (dates, night window in the departure airport's local time, stops, layover, overnight airport change, currency).",
      parameters: { type: "object", properties: { trip_id: { type: "string" }, fare_id: { type: "string" } }, required: ["trip_id", "fare_id"] },
    },
    async run(ctx, { trip_id, fare_id }) {
      const t = await getTrip(ctx, String(trip_id));
      const f = state(ctx, String(trip_id)).fares?.find((x) => x.id === fare_id);
      if (!t || !f) return { error: "Run check_fares for this trip first." };
      const v = evaluateFare(f, tripRules(t), ctx.rates);
      return { valid: v.valid, total: v.totalInTripCurrency, currency: t.currency, problems: v.reasons };
    },
  },

  pick_cheapest: {
    spec: {
      name: "pick_cheapest",
      description: "Choose the cheapest VALID fare by total price (with bags and fees, converted with a live rate) and classify it: over-budget, great-deal or bookable. Never raises the budget.",
      parameters: { type: "object", properties: { trip_id: { type: "string" } }, required: ["trip_id"] },
    },
    async run(ctx, { trip_id }) {
      const t = await getTrip(ctx, String(trip_id));
      const st = state(ctx, String(trip_id));
      if (!t || !st.fares || !st.checkId) return { error: "Run check_fares for this trip first." };
      const rules = tripRules(t);
      const pick = pickCheapest(st.fares, rules, ctx.rates);
      st.pick = pick;
      const route = `${t.from_code} → ${t.to_code}`;
      if (!pick) {
        await record(ctx, { kind: "fare_check_done", title: `Fare check done · ${route}`, detail: `${st.fares.length} fares, none fit your rules. Meno keeps watching and won't change your budget.`, tone: "idle", tripId: t.id }, {
          title: `No fare fits yet · ${route}`,
          body: `${st.fares.length} fares found for ${st.date}, none fit your rules. Meno keeps watching.`,
          link: appLink(ctx, "/fare-watch"),
        });
        return { result: "no-valid-fare", message: "No fare passes the rules. Report it; never change the budget." };
      }
      const usd = convert(pick.total, t.currency, "USD", ctx.rates);
      await run(ctx.db, "UPDATE fare_checks SET cheapest_total_usd = ?, status = ? WHERE id = ? AND user_id = ?", [usd, pick.classification === "over-budget" ? "over-budget" : "ok", st.checkId, ctx.user.id]);
      const price = money(pick.total, t.currency);
      if (pick.classification === "over-budget") {
        await record(ctx, { kind: "fare_check_done", title: `Fare check done · ${route}`, detail: `Cheapest valid fare ${price} is over your max (${money(t.max_price, t.currency)}). Not booked: over budget.`, tone: "idle", tripId: t.id }, {
          title: `Over budget · ${route} ${price}`,
          body: `Cheapest valid fare is ${price}, above your max of ${money(t.max_price, t.currency)}. Meno didn't book it and keeps watching.`,
          link: appLink(ctx, "/fare-watch"),
        });
        return { result: "over-budget", total: pick.total, currency: t.currency };
      }
      // price drop after booking
      if (t.status === "booked") {
        const booked = await one<{ total_usd: number }>(ctx.db, "SELECT total_usd FROM bookings WHERE trip_id = ? AND user_id = ? AND status = 'booked' ORDER BY updated_at DESC LIMIT 1", [t.id, ctx.user.id]);
        if (booked && usd < booked.total_usd - 1)
          await record(ctx, { kind: "price_drop_after_booking", title: `Price drop · ${route}`, detail: `Now ${money(usd)} vs your ${money(booked.total_usd)} ticket.`, tone: "ok", tripId: t.id }, {
            title: `Price dropped · ${route}`,
            body: `The same trip now costs ${money(usd)}; you paid ${money(booked.total_usd)}. If your ticket allows free changes, it may be worth rebooking.`,
            link: appLink(ctx, "/bookings"),
          });
        return { result: "already-booked", total: pick.total };
      }
      const f = pick.fare;
      const deal = pick.classification === "great-deal" ? " · great deal" : "";
      await record(ctx, { kind: "cheapest_found", title: `Cheapest valid fare found${deal}`, detail: `${route} · ${f.airline} ${f.flight} · ${f.departLocal.replace("T", " ")} local · ${price} total ${!ctx.mode.startsWith("mock") && feeNote(f) ? `(${feeNote(f)!.toLowerCase()})` : "(incl. bags & fees)"}${fareWarnings(f).length ? ` · ${fareWarnings(f).join(" · ")}` : ""}`, tone: "watch", tripId: t.id }, {
        title: `Cheapest fare · ${route} ${price}${deal}`,
        body: `${f.airline} ${f.flight}, departs ${f.departLocal.replace("T", " ")} local, ${price} total.${ctx.mode === "live" && feeNote(f) ? ` ${feeNote(f)}.` : ""}${fareWarnings(f).length ? ` ${fareWarnings(f).join(". ")}.` : ""}`,
        link: appLink(ctx, "/fare-watch"),
      });
      return { result: pick.classification, fare_id: f.id, airline: f.airline, flight: f.flight, departs_local: f.departLocal, total: pick.total, currency: t.currency };
    },
  },

  verify_identity: {
    spec: {
      name: "verify_identity",
      description: "Check the owner's Self verification and that the passenger name matches the Self-verified name. Must pass before booking.",
      parameters: { type: "object", properties: { trip_id: { type: "string" } }, required: ["trip_id"] },
    },
    async run(ctx, { trip_id }) {
      const t = await getTrip(ctx, String(trip_id));
      if (!t) return { error: "unknown trip" };
      const u = ctx.user;
      let res: { allowed: boolean; reason: string; verified: boolean };
      if (u.self_verified && u.self_verified_name) {
        const passenger = t.passenger_name || u.self_verified_name;
        res = namesMatch(passenger, u.self_verified_name)
          ? { allowed: true, verified: true, reason: "Verified human owner; passenger name matches." }
          : { allowed: false, verified: true, reason: `Passenger name “${passenger}” doesn't match the Self-verified name.` };
      } else if (u.only_book_verified) res = { allowed: false, verified: false, reason: "Owner chose “Only book when I'm Self-verified” and isn't verified." };
      else res = { allowed: true, verified: false, reason: "Unverified owner (allowed by the owner's settings; verifying with Self is recommended)." };
      state(ctx, t.id).identity = res;
      if (!res.allowed)
        await record(ctx, { kind: "booking_stopped_identity", title: "Booking stopped: identity check", detail: res.reason, tone: "bad", tripId: t.id }, { title: "Booking stopped: identity check", body: res.reason, link: appLink(ctx, "/my-id") });
      return res;
    },
  },

  sign_in_and_prepare_booking: {
    spec: {
      name: "sign_in_and_prepare_booking",
      description: "Sign in to the booking site through Agent Vault (placeholder tokens only) and prepare the booking of the picked fare up to the payment step. Requires a bookable pick and a passed identity check.",
      parameters: { type: "object", properties: { trip_id: { type: "string" } }, required: ["trip_id"] },
    },
    async run(ctx, { trip_id }) {
      const t = await getTrip(ctx, String(trip_id));
      const st = state(ctx, String(trip_id));
      if (!t) return { error: "unknown trip" };
      if (!st.pick || st.pick.classification === "over-budget") return { error: "No bookable fare picked. Run pick_cheapest first." };
      const askUsd = convert(st.pick.total, t.currency, "USD", ctx.rates);
      if (overMaxBooking(ctx.user, askUsd)) {
        const text = `${t.from_code} → ${t.to_code} at ${money(askUsd)} is above your max booking price (${money(ctx.user.max_booking_usd!)}). Meno won't ask to book it.`;
        await record(ctx, { kind: "fare_check_done", title: "Above your max booking price", detail: text, tone: "idle", tripId: t.id }, { title: "Above your max booking price", body: text, link: appLink(ctx, "/settings") });
        return { skipped: true, reason: "Above the owner's max booking price. Stop here for this trip." };
      }
      if (ctx.mode === "live" && !signInAllowed()) {
        // real run, step by step: the booking.com sign-in waits for the owner's explicit go
        if (!st.identity?.allowed) return { error: "Run verify_identity first." };
        await ctx.db.execute(
          activityStmt(ctx.user.id, { kind: "agent_log", title: "Booking step waits for your go", detail: "Real Agent Vault sign-ins are switched off until you approve them. Nothing was filled.", tone: "idle", tripId: t.id }),
        );
        return { skipped: true, reason: "Real Agent Vault sign-in is switched off until the owner approves it. Stop here for this trip." };
      }
      if (!st.identity) return { error: "Run verify_identity first." };
      if (!st.identity.allowed) return { error: `Identity check failed: ${st.identity.reason}` };
      const open = await one<BookingRow>(ctx.db, "SELECT * FROM bookings WHERE trip_id = ? AND user_id = ? AND status IN ('prepared','approval','approved') ORDER BY prepared_at DESC LIMIT 1", [t.id, ctx.user.id]);
      if (open) {
        st.bookingId = open.id;
        return { booking_id: open.id, status: open.status, note: "A booking for this trip is already open." };
      }
      if (ctx.mode === "live") {
        // the sign-in is the owner's decision: one yes (Telegram, email or Approvals) starts it once
        if (await recentlyDeclined(ctx.db, ctx.user.id, "booking", t.id)) return { skipped: true, reason: "The owner declined this booking. Stop here for this trip." };
        const p = st.pick.fare;
        const c0 = (await ctx.av.catalog("https://www.booking.com")).cards[0];
        const prepared: PreparedBooking = {
          id: newId("b_"), tripId: t.id, route: `${t.from_code} → ${t.to_code}`, airline: p.airline, flight: p.flight, depart: p.departUtc, tz: t.from_tz,
          totalUsd: convert(st.pick.total, t.currency, "USD", ctx.rates), cardLabel: c0 ? cardLabel(c0) : null, mock: false,
        };
        await askApproval(ctx.db, ctx.user.id, { kind: "booking", tripId: t.id, title: `Start booking ${prepared.route} · ${money(prepared.totalUsd)}?`, body: `${p.airline} ${p.flight}, ${p.departLocal.replace("T", " ")} local. Approve lets Meno sign in to Booking.com through Agent Vault. No card is used.`, payload: prepared });
        return { skipped: true, reason: "Waiting for the owner to approve this booking step. Stop here for this trip." };
      }
      const cat = await ctx.av.catalog("https://www.booking.com");
      const login = cat.logins.find((l) => isBookingCom(l.website));
      if (!login) {
        await record(ctx, { kind: "error_signin_failed", title: "Sign-in failed: no Booking.com login", detail: "Save your Booking.com login in Agent Vault (Vault → Logins).", tone: "bad", tripId: t.id }, {
          title: "Sign-in failed: no Booking.com login",
          body: "Meno couldn't find a Booking.com login in your Agent Vault. Add it in Agent Vault → Vault → Logins.",
          link: appLink(ctx, "/get-started?step=login"),
        });
        return { error: "No Booking.com login in Agent Vault." };
      }
      let session: string;
      try {
        const r = await ctx.av.signIn({ site: "booking.com", loginUrl: "https://account.booking.com/sign-in", login });
        if (!r.ok) throw new Error(r.detail);
        session = r.session;
      } catch (e) {
        await record(ctx, { kind: "error_signin_failed", title: "Sign-in failed · Booking.com", detail: plainError(e), tone: "bad", tripId: t.id }, { title: "Sign-in failed · Booking.com", body: plainError(e), link: appLink(ctx, "/activity") });
        return { error: (e as Error).message };
      }
      await record(ctx, { kind: "av_signin", title: "Signed in to Booking.com through Agent Vault", detail: `Login “${login.label}” · Meno saw placeholder tokens only`, tone: "watch", tripId: t.id }, {
        title: "Signed in to Booking.com via Agent Vault",
        body: `Meno signed in with your saved login “${login.label}”. It only ever sees placeholder tokens.`,
        link: appLink(ctx, "/activity"),
      });
      const f = st.pick.fare;
      const id = newId("b_");
      const usd = convert(st.pick.total, t.currency, "USD", ctx.rates);
      const card = cat.cards[0];
      await run(
        ctx.db,
        `INSERT INTO bookings (id, user_id, trip_id, route, airline, flight, depart, tz, total_usd, status, site, card_label, reason, prepared_at, updated_at, mock, av_session)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'prepared', 'booking.com', ?, ?, ?, ?, ?, ?)`,
        [id, ctx.user.id, t.id, `${t.from_code} → ${t.to_code}`, f.airline, f.flight, f.departUtc, t.from_tz, usd, card ? cardLabel(card) : null, "Prepared up to the payment step (no fare hold offered)", nowIso(), nowIso(), ctx.mode === "mock" ? 1 : 0, session],
      );
      st.bookingId = id;
      return { booking_id: id, status: "prepared", total_usd: usd };
    },
  },

  request_checkout: {
    spec: {
      name: "request_checkout",
      description: "Ask Agent Vault to pay for a prepared booking with the user's card placeholder. Agent Vault enforces the user's limits: it may block it (over the limit), wait for the user's approval (enter CVV), or complete it. Meno never pays any other way.",
      parameters: { type: "object", properties: { booking_id: { type: "string" } }, required: ["booking_id"] },
    },
    async run(ctx, { booking_id }) {
      const b = await one<BookingRow & { av_session: string | null }>(ctx.db, "SELECT * FROM bookings WHERE id = ? AND user_id = ?", [String(booking_id), ctx.user.id]);
      if (!b) return { error: "unknown booking" };
      if (b.status !== "prepared") return { error: `Booking is ${b.status}, not prepared.` };
      if (overMaxBooking(ctx.user, b.total_usd)) return { error: "Above the owner's max booking price. Meno doesn't ask to pay it." };
      const cat = await ctx.av.catalog("https://www.booking.com");
      const card = cat.cards[0];
      if (!card) return { error: "No card in Agent Vault." };
      const outcome = await ctx.av.checkout({ session: b.av_session ?? "", amountUsd: b.total_usd, card, description: `${b.route} ${b.airline} ${b.flight}` }).catch((e: Error) => ({ kind: "error" as const, message: e.message }));
      return applyOutcome(ctx, b, outcome);
    },
  },

  notify: {
    spec: {
      name: "notify",
      description: "Send the user an extra message (Telegram + email) about something important you noticed. Routine steps are already notified automatically.",
      parameters: { type: "object", properties: { title: { type: "string" }, body: { type: "string" } }, required: ["title", "body"] },
    },
    async run(ctx, { title, body }) {
      await record(ctx, { kind: "agent_note", title: String(title).slice(0, 120), detail: String(body).slice(0, 400), tone: "wait" }, { title: String(title).slice(0, 120), body: String(body).slice(0, 600) });
      return { ok: true };
    },
  },

  log_activity: {
    spec: { name: "log_activity", description: "Add a note to the user's activity log.", parameters: { type: "object", properties: { title: { type: "string" }, detail: { type: "string" } }, required: ["title"] } },
    async run(ctx, { title, detail }) {
      await ctx.db.execute(activityStmt(ctx.user.id, { kind: "agent_log", title: M(ctx) + String(title).slice(0, 120), detail: String(detail ?? "").slice(0, 400), tone: "idle" }));
      return { ok: true };
    },
  },
};

const cardLabel = (c: CatalogCard) => `${c.nickname ?? "AV-CARD"} · ${c.brand} ••••`;

/** Maps Agent Vault's checkout answer onto the booking, the trip and the user's alerts. */
export async function applyOutcome(ctx: RunContext, b: BookingRow, outcome: Awaited<ReturnType<AgentVault["checkout"]>>) {
  const route = b.route;
  const price = money(b.total_usd);
  const set = (fields: Record<string, unknown>) =>
    run(ctx.db, `UPDATE bookings SET ${Object.keys(fields).map((k) => `${k} = ?`).join(", ")}, updated_at = ? WHERE id = ? AND user_id = ?`, [...(Object.values(fields) as (string | number | null)[]), nowIso(), b.id, ctx.user.id]);
  const tripStatus = (s: string) => run(ctx.db, "UPDATE trips SET status = ? WHERE id = ? AND user_id = ?", [s, b.trip_id, ctx.user.id]);
  switch (outcome.kind) {
    case "refused": {
      const limit = ctx.user.av_limit_per_tx;
      const reason = `Blocked: over your limit${limit ? ` ($${limit} per transaction)` : ""}`;
      await set({ status: "blocked", reason });
      await tripStatus("blocked");
      await record(ctx, { kind: "blocked_by_limit", title: "Blocked: over your limit", detail: `${route} · ${price} is over your Agent Vault limit${limit ? ` ($${limit} per transaction)` : ""}. Nothing was paid.`, tone: "bad", tripId: b.trip_id, bookingId: b.id }, {
        title: `Blocked: over your limit · ${route} ${price}`,
        body: `Agent Vault blocked the payment for ${route} (${price}) because it's over your limit. Nothing was paid. Raise the limit in Agent Vault if you want Meno to book fares like this.`,
        link: appLink(ctx, "/bookings"),
      });
      return { result: "blocked", reason };
    }
    case "pending": {
      const deadline = new Date(Date.now() + ctx.user.approval_timer_min * 60_000).toISOString();
      await set({ status: "approval", av_wait: outcome.wait, approval_deadline: deadline, reason: "Waiting for you to confirm payment in Agent Vault (enter CVV)" });
      await tripStatus("approval");
      await record(ctx, { kind: "approval_needed", title: "Approval needed", detail: `${route} · ${b.airline} ${b.flight} · ${price}. Confirm payment in Agent Vault (enter CVV).`, tone: "wait", tripId: b.trip_id, bookingId: b.id }, {
        title: `Approve payment in Agent Vault · ${route} ${price}`,
        body: `Meno found ${route} with ${b.airline} ${b.flight} for ${price}, the cheapest that fits. Approve in Agent Vault and enter your CVV there; that's the payment. You have ${ctx.user.approval_timer_min} minutes before Meno re-checks the price.`,
        link: appLink(ctx, "/approvals"),
      });
      return { result: "waiting-for-approval", minutes: ctx.user.approval_timer_min };
    }
    case "success":
      await set({ status: "booked", reference: outcome.reference, reason: null });
      await tripStatus("booked");
      await record(ctx, { kind: "booking_confirmed", title: "Booking confirmed", detail: `${route} · ${b.airline} ${b.flight} · ${price}`, tone: "ok", reference: outcome.reference, tripId: b.trip_id, bookingId: b.id }, {
        title: `Booked · ${route} ${price}`,
        body: `Your ticket is booked: ${b.airline} ${b.flight}, ${price}.${outcome.reference ? ` Reference ${outcome.reference}.` : ""} Meno keeps watching for price drops.`,
        link: appLink(ctx, "/bookings"),
      });
      return { result: "booked", reference: outcome.reference };
    case "denied":
      await set({ status: "denied", reason: "You denied it in Agent Vault" });
      await tripStatus("watching");
      await record(ctx, { kind: "approval_denied", title: "Approval denied", detail: `${route} · ${price}. Meno stopped and booked nothing.`, tone: "idle", tripId: b.trip_id, bookingId: b.id }, {
        title: `Denied · ${route}`,
        body: `You denied ${route} (${price}) in Agent Vault. Nothing was booked. Meno keeps watching.`,
        link: appLink(ctx, "/bookings"),
      });
      return { result: "denied" };
    case "timeout":
      return { result: "still-waiting" };
    default:
      await record(ctx, { kind: "error_signin_failed", title: "Checkout error", detail: outcome.message, tone: "bad", tripId: b.trip_id, bookingId: b.id }, { title: "Checkout error", body: outcome.message, link: appLink(ctx, "/activity") });
      return { error: outcome.message };
  }
}

/* ========================================================== approval timer ========================================================== */

/** Resolves bookings waiting for approval; after the timer, re-checks the price once and alerts if it changed. */
export async function resolveApprovals(ctx: RunContext) {
  // a Booking.com code the owner typed while no Meno page was open: finish that sign-in now
  if (ctx.mode === "live") await checkSignIn(ctx.db, ctx.user.id, ctx.av).catch(() => {});
  const waiting = await all<BookingRow & { av_wait: string | null; rechecked_at: string | null }>(ctx.db, "SELECT * FROM bookings WHERE user_id = ? AND status = 'approval' AND sample = 0", [ctx.user.id]);
  for (const b of waiting) {
    if (Date.now() > ctx.deadline) break;
    const o = b.av_wait ? await ctx.av.pending(b.av_wait).catch(() => ({ kind: "timeout" as const })) : { kind: "timeout" as const };
    if (o.kind !== "timeout") {
      await applyOutcome(ctx, b, o);
      continue;
    }
    if (!b.approval_deadline || Date.parse(b.approval_deadline) > Date.now() || b.rechecked_at) continue;
    // timer expired: re-check the price once (a paid check, so the cap applies)
    await run(ctx.db, "UPDATE bookings SET rechecked_at = ? WHERE id = ? AND user_id = ?", [nowIso(), b.id, ctx.user.id]);
    const r = await tools.check_fares.run(ctx, { trip_id: b.trip_id });
    if (r.error) continue;
    const st = state(ctx, b.trip_id);
    const same = st.fares?.find((f) => `${f.airline} ${f.flight}` === `${b.airline} ${b.flight}`);
    const nowUsd = same ? convert(fareTotal(same), same.currency, "USD", ctx.rates) : null;
    if (nowUsd === null || Math.abs(nowUsd - b.total_usd) > Math.max(1, b.total_usd * 0.01)) {
      const msg = nowUsd === null ? `${b.airline} ${b.flight} is no longer offered.` : `${b.airline} ${b.flight} is now ${money(nowUsd)} (was ${money(b.total_usd)}).`;
      if (nowUsd !== null) await run(ctx.db, "UPDATE bookings SET total_usd = ? WHERE id = ? AND user_id = ?", [nowUsd, b.id, ctx.user.id]);
      if (overMaxBooking(ctx.user, nowUsd ?? b.total_usd)) {
        const text = `${msg} That is above your max booking price (${money(ctx.user.max_booking_usd!)}). Deny it in Agent Vault.`;
        await record(ctx, { kind: "agent_note", title: `Too expensive now · ${b.route}`, detail: text, tone: "bad", tripId: b.trip_id, bookingId: b.id }, { title: `Too expensive now · ${b.route}`, body: text, link: appLink(ctx, "/approvals") });
        continue;
      }
      await record(ctx, { kind: "price_changed", title: `Price changed before booking · ${b.route}`, detail: msg, tone: "wait", tripId: b.trip_id, bookingId: b.id }, {
        title: `Price changed · ${b.route}`,
        body: `${msg} Check before you approve in Agent Vault.`,
        link: appLink(ctx, "/approvals"),
      });
    } else if (!overMaxBooking(ctx.user, b.total_usd)) {
      await record(ctx, { kind: "price_recheck", title: `Price re-checked · ${b.route}`, detail: `Still ${money(b.total_usd)} after ${ctx.user.approval_timer_min} min. Still waiting for your approval.`, tone: "wait", tripId: b.trip_id, bookingId: b.id }, {
        title: `Still ${money(b.total_usd)} · ${b.route}`,
        body: `The price hasn't changed. Approve in Agent Vault when you're ready.`,
        link: appLink(ctx, "/approvals"),
      });
    }
  }
}

/* ============================================================ orchestration ============================================================ */

const SYSTEM = `You are Meno, a flight-booking agent working for one user. Goal: for each active trip, get live fares, pick the cheapest valid fare by total price, and if it is bookable, check identity, prepare the booking through Agent Vault and request checkout so the user can approve payment.
Rules: call get_active_trips first. For each trip in order: check_fares → pick_cheapest. Only if pick_cheapest returns "bookable" or "great-deal": verify_identity → (if allowed) sign_in_and_prepare_booking → request_checkout. Never retry a paid check for the same trip in one run. Never try to change budgets or rules. If a tool returns an error, move on to the next trip. When every trip is handled, reply with a one-sentence summary and no tool call.`;

async function exec(ctx: RunContext, name: string, args: Record<string, unknown>) {
  const tool = tools[name];
  let result: Record<string, unknown>;
  if (!tool) result = { error: `unknown tool ${name}` };
  else if (Date.now() > ctx.deadline) result = { error: "time budget used up for this run" };
  else
    try {
      result = await tool.run(ctx, args);
    } catch (e) {
      result = { error: (e as Error).message };
    }
  ctx.steps.push({ tool: name, args, ok: !result.error, summary: JSON.stringify(result).slice(0, 300) });
  return result;
}

async function llmRun(ctx: RunContext): Promise<string> {
  const specs = Object.values(tools).map((t) => t.spec);
  const messages: Msg[] = [{ role: "user", text: `Run now (trigger: ${ctx.trigger}). Today is ${new Date().toISOString().slice(0, 10)}.` }];
  const paidPerTrip = new Set<string>();
  for (let turn = 0; turn < 24; turn++) {
    if (Date.now() > ctx.deadline) break;
    const reply = await ctx.llm!.chat(SYSTEM, messages, specs);
    if (!reply.toolCalls.length) return reply.text || "Done.";
    messages.push({ role: "assistant", text: reply.text, toolCalls: reply.toolCalls, raw: reply.raw });
    const results = [];
    for (const c of reply.toolCalls) {
      // guard: at most one paid check per trip per run, whatever the model asks
      if (c.name === "check_fares") {
        const id = String(c.args.trip_id);
        if (paidPerTrip.has(id)) {
          results.push({ id: c.id, name: c.name, result: { error: "Already checked this trip in this run." } });
          continue;
        }
        paidPerTrip.add(id);
      }
      results.push({ id: c.id, name: c.name, result: await exec(ctx, c.name, c.args) });
    }
    messages.push({ role: "tool", results });
  }
  return "Stopped: step or time limit reached.";
}

async function fixedRun(ctx: RunContext, onlyUnhandled = false): Promise<string> {
  const { trips } = (await exec(ctx, "get_active_trips", {})) as { trips?: { trip_id: string }[] };
  let n = 0;
  for (const { trip_id } of trips ?? []) {
    if (onlyUnhandled && ctx.trips.get(trip_id)?.checkId) continue;
    if (Date.now() > ctx.deadline) break;
    const c = await exec(ctx, "check_fares", { trip_id });
    if (c.error) continue;
    n++;
    const p = await exec(ctx, "pick_cheapest", { trip_id });
    if (p.result !== "bookable" && p.result !== "great-deal") continue;
    const id = await exec(ctx, "verify_identity", { trip_id });
    if (!id.allowed) continue;
    const s = await exec(ctx, "sign_in_and_prepare_booking", { trip_id });
    if (s.booking_id && s.status === "prepared") await exec(ctx, "request_checkout", { booking_id: s.booking_id });
  }
  return `Checked ${n} trip${n === 1 ? "" : "s"}.`;
}

/** One agent run for one user. Always ends with approvals resolved and the run recorded. */
export async function runAgent(ctx: RunContext): Promise<{ summary: string; steps: Step[]; usedLlm: boolean }> {
  await run(ctx.db, "INSERT INTO agent_runs (id, user_id, trigger, mode, started_at) VALUES (?, ?, ?, ?, ?)", [ctx.runId, ctx.user.id, ctx.trigger, ctx.mode, nowIso()]);
  let summary = "";
  let usedLlm = false;
  try {
    if (ctx.user.paused) summary = "Meno is paused.";
    else {
      if (ctx.llm) {
        try {
          summary = await llmRun(ctx);
          usedLlm = true;
        } catch (e) {
          ctx.steps.push({ tool: "llm", args: {}, ok: false, summary: `LLM unavailable (${(e as Error).message}); running the fixed steps` });
        }
      }
      // the fixed steps cover anything the model didn't handle (or everything, if it failed)
      const rest = await fixedRun(ctx, usedLlm);
      if (!usedLlm) summary = rest;
      await resolveApprovals(ctx);
    }
    await run(ctx.db, "UPDATE agent_runs SET finished_at = ?, status = 'done', summary = ?, steps = ? WHERE id = ?", [nowIso(), summary, JSON.stringify(ctx.steps), ctx.runId]);
  } catch (e) {
    summary = `The check stopped early. ${plainError(e)}`;
    await run(ctx.db, "UPDATE agent_runs SET finished_at = ?, status = 'failed', summary = ?, steps = ? WHERE id = ?", [nowIso(), summary, JSON.stringify(ctx.steps), ctx.runId]);
  }
  return { summary, steps: ctx.steps, usedLlm };
}

export const TOOL_NAMES = Object.keys(tools);
export { round2 };
