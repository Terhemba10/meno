import "server-only";
import { newId, type DB } from "../db";
import { activityStmt } from "../repo";
import { accessToken } from "./av-oauth";
import type { UserRow } from "../auth/sessions";
import { liveAgentVault, recordedAgentVault, type AgentVault } from "./agentvault";
import { buyFlightsOn, kiwiSearch } from "./kiwi";
import { one } from "../db";
import { kiwiFine, kiwiLimited, kiwiPausedUntil, takeKiwi } from "./auto";
import { liveRates } from "./fx";
import { llmFor, type Llm } from "./llm";
import { runAgent, type RunContext, type RunMode } from "./engine";

/**
 * Picks the mode for a run. LIVE only when the owner has switched on real x402 payments
 * (LIVE_X402=1) AND this user has connected Agent Vault. Otherwise MOCK: recorded fares and a
 * recorded Agent Vault that applies the user's own limits. Nothing is paid in MOCK.
 */
export function modeFor(user: UserRow): RunMode {
  return process.env.LIVE_X402 === "1" && !!user.av_access_token_enc ? "live" : "mock";
}

/** Agent Vault access tokens last ~5 minutes: live runs always use a freshly refreshed one. */
export async function agentVaultFor(db: DB, user: UserRow, mode: RunMode): Promise<AgentVault | null> {
  if (mode === "live") {
    const token = await accessToken(db, user);
    return token ? liveAgentVault(token) : null;
  }
  return recordedAgentVault({
    limits: { perTransaction: user.av_limit_per_tx, confirmAbove: user.av_limit_confirm_above },
    ownerAnswer: "ignore",
  });
}

export async function startRun(
  db: DB,
  user: UserRow,
  opts: { trigger: RunContext["trigger"]; budgetMs?: number; llm?: Llm | null; av?: AgentVault; mode?: RunMode; tripIds?: string[]; rates?: Record<string, number>; fareOverride?: RunContext["fareOverride"]; free?: RunContext["free"]; replay?: RunContext["replay"] } = { trigger: "manual" },
) {
  let mode = opts.mode ?? modeFor(user);
  // Kiwi.com is free and used only while Buy's paid search is off
  const free: RunContext["free"] = opts.free ?? (opts.mode || opts.replay || opts.av ? undefined : async (q) => {
    if (await buyFlightsOn()) return null;
    if (await kiwiPausedUntil(db)) throw Object.assign(new Error("Kiwi.com asked Meno to slow down. Meno tries again later."), { quiet: true });
    if (!(await takeKiwi(db, user.id))) throw Object.assign(new Error("You used all 60 free checks for today."), { quiet: true });
    let slow = false;
    const fares = await kiwiSearch(q, fetch, async () => {
      slow = true;
      await kiwiLimited(db);
    });
    if (!slow) await kiwiFine(db);
    return fares;
  });
  let freeOnly = false;
  let av = opts.av ?? (await agentVaultFor(db, user, mode));
  // a free check needs no Agent Vault sign-in (and this stand-in can't pay for anything)
  // people without Agent Vault get the same real, free fares (never a practice run) while Buy is off
  if (mode === "mock" && free && process.env.LIVE_X402 === "1" && !(await buyFlightsOn())) {
    mode = "live";
    freeOnly = true;
  }
  if (!av && free && !(await buyFlightsOn()) && !(await one(db, "SELECT key FROM app_kv WHERE key = ?", [`x402:pending:${user.id}`])))
{
    av = recordedAgentVault({ limits: { perTransaction: null, confirmAbove: null }, ownerAnswer: "ignore" });
    freeOnly = true;
  }
  if (!av) {
    // never fall back to MOCK silently in live mode: tell the owner, pay nothing
    const summary = "Agent Vault sign-in expired. Reconnect Agent Vault in Get started. Nothing was paid.";
    await db.batch([activityStmt(user.id, { kind: "agent_log", title: "Agent Vault needs reconnecting", detail: summary, tone: "bad" })], "write");
    return { summary, steps: [], usedLlm: false };
  }
  const rates = opts.rates ?? (await liveRates(db)).rates;
  const ctx: RunContext = {
    db,
    user,
    mode,
    av,
    llm: opts.llm === undefined ? llmFor(user.llm_provider) : opts.llm,
    rates,
    runId: newId("run_"),
    trigger: opts.trigger,
    deadline: Date.now() + (opts.budgetMs ?? 45_000),
    steps: [],
    trips: new Map(),
    tripIds: opts.tripIds,
    appUrl: process.env.APP_URL ?? "http://localhost:3000",
    fareOverride: opts.fareOverride,
    free,
    freeOnly,
    replay: opts.replay,
  };
  const result = await runAgent(ctx);
  // alerts go out right away (Telegram + email by priority); failures are retried later
  await (await import("../dispatch")).dispatch(db, { userId: user.id }).catch(() => {});
  return result;
}
