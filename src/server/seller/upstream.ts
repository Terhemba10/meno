import "server-only";
import { airportByCode } from "../airports";
import { one, newId, nowIso, type DB } from "../db";
import type { UserRow } from "../auth/sessions";
import { accessToken } from "../agent/av-oauth";
import { liveAgentVault } from "../agent/agentvault";
import { liveSearch } from "../agent/fares";
import { capAllows } from "../agent/rules";
import { activityStmt } from "../repo";
import { FLIGHTS_X402_PRICE } from "@/lib/celo";
import type { Ports } from "./seller";

/**
 * One fresh upstream check for the seller, paid from the OWNER's Agent Vault wallet only. The caller already
 * reserved it inside the owner's daily upstream cap. The owner's daily x402 cap and Agent Vault's own limits
 * still apply. Returns null when nothing was bought.
 */
export function ownerUpstream(db: DB): Ports["upstream"] {
  return async (q) => {
    const email = process.env.OWNER_EMAIL?.trim().toLowerCase();
    if (!email || process.env.LIVE_X402 !== "1") return null;
    const u = await one<UserRow>(db, "SELECT * FROM users WHERE email = ?", [email]);
    if (!u || u.paused || !u.av_access_token_enc) return null;
    const day = nowIso().slice(0, 10);
    const spent = (await one<{ s: number }>(db, "SELECT (SELECT COALESCE(SUM(x402_amount), 0) FROM fare_checks WHERE user_id = ? AND mock = 0 AND at >= ?) + (SELECT COALESCE(SUM(amount_usdt), 0) FROM activity WHERE user_id = ? AND kind = 'agent_log' AND title LIKE 'Seller%' AND at >= ?) AS s", [u.id, day, u.id, day]))?.s ?? 0;
    if (!capAllows(spent, FLIGHTS_X402_PRICE, u.x402_daily_cap)) return null;
    // a payment of the owner that is still open in Agent Vault comes first
    if (await one(db, "SELECT key FROM app_kv WHERE key = ?", [`x402:pending:${u.id}`])) return null;
    const token = await accessToken(db, u);
    const from = airportByCode(q.from);
    if (!token || !from) return null;
    const av = liveAgentVault(token);
    const handle = u.av_wallet_handle ?? (await av.catalog()).wallets[0]?.card;
    if (!handle) return null;
    let out;
    try {
      out = await liveSearch(av, handle, { origin: q.from, destination: q.to, date: q.date, adults: 1, cabin: "Economy", originTz: from.tz }, newId("sell_"), { budgetMs: 20_000 });
    } catch (e) {
      // only the short code, never the full answer
      const m = String((e as Error).message ?? "");
      console.error("[seller] upstream refused:", /code=([\w-]+)/.exec(m)?.[1] ?? "", /answered \d+/.exec(m)?.[0] ?? "", /http=\d+/.exec(m)?.[0] ?? "", (e as { unpaid?: boolean }).unpaid ? "unpaid" : (e as Error).name);
      if ((e as { unpaid?: boolean }).unpaid) return null;
      throw e;
    }
    if (out.kind !== "fares") console.error("[seller] upstream:", out.kind, out.pending?.reason ?? "");
    if (out.kind === "denied" || out.kind === "expired") return null;
    if (out.kind !== "fares") throw new Error("not finished"); // may still be paid: the reserved place stays used
    const p = out.result.paid;
    await db.execute(activityStmt(u.id, { kind: "agent_log", title: "Seller bought a fresh fare check", detail: `${q.from} → ${q.to}, ${q.date}. Paid ${p.amount} USD₮ from your Agent Vault wallet, inside your daily seller cap.`, tone: "watch", txHash: p.txHash, amountUsdt: p.amount }));
    return out.result.fares;
  };
}
