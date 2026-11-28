import "server-only";
import { newId, type DB } from "../db";
import type { UserRow } from "../auth/sessions";
import { decrypt } from "../crypto";
import { liveAgentVault, recordedAgentVault, type AgentVault } from "./agentvault";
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

export function agentVaultFor(user: UserRow, mode: RunMode): AgentVault {
  if (mode === "live") {
    const token = decrypt(user.av_access_token_enc);
    if (token) return liveAgentVault(token);
  }
  return recordedAgentVault({
    limits: { perTransaction: user.av_limit_per_tx, confirmAbove: user.av_limit_confirm_above },
    ownerAnswer: "ignore",
  });
}

export async function startRun(
  db: DB,
  user: UserRow,
  opts: { trigger: RunContext["trigger"]; budgetMs?: number; llm?: Llm | null; av?: AgentVault; mode?: RunMode; tripIds?: string[]; rates?: Record<string, number>; fareOverride?: RunContext["fareOverride"] } = { trigger: "manual" },
) {
  const mode = opts.mode ?? modeFor(user);
  const rates = opts.rates ?? (await liveRates(db)).rates;
  const ctx: RunContext = {
    db,
    user,
    mode,
    av: opts.av ?? agentVaultFor(user, mode),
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
  };
  const result = await runAgent(ctx);
  // alerts go out right away (Telegram + email by priority); failures are retried later
  await (await import("../dispatch")).dispatch(db, { userId: user.id }).catch(() => {});
  return result;
}
