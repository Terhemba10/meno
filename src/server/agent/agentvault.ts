import "server-only";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

/**
 * Agent Vault, via its hosted MCP server (https://mcp.agentvault.io/mcp), signed in as the
 * USER (their own OAuth token). Meno only ever receives placeholder tokens (av_card_…),
 * never card numbers, CVV or passwords.
 *
 * HARD SAFETY SWITCHES (both off by default, including in production):
 *  - LIVE_X402=1              allows a real paid pay_request (x402 on Celo)
 *  - LIVE_AGENTVAULT_SIGNIN=1 allows the real Booking.com sign-in (fill_login only)
 *  - LIVE_AGENTVAULT_FILLS=1  allows a real fill_checkout (card) on real sites
 * With a switch off, the real client refuses the call; the app uses the recorded client instead.
 */

export type CatalogCard = { brand: string; last4: string; nickname?: string | null; number: string; cvv: string };
export type CatalogLogin = { label: string; website: string; tokens: { username?: string; email?: string; password: string; totp?: string } };
export type Catalog = { cards: CatalogCard[]; logins: CatalogLogin[]; wallets: { card: string; network: string; tokens: string[] }[]; walletNote?: string | null };

/**
 * What a pay_request (or its pending follow-up) ended as. Only "paid" means money moved, and it always
 * carries the Celo transaction hash. "unpaid" = refused before any payment (e.g. 400, price_over_max).
 * "pending" = waiting (usually on the owner's approval in Agent Vault). "unknown" = Agent Vault could not
 * say (payment_outcome_unknown): never retried with a new key, it could pay twice.
 */
export type PayOutcome = "paid" | "unconfirmed" | "unpaid" | "pending" | "denied" | "expired" | "unknown";
export type PayPending = { wait: string | null; idempotencyKey: string | null; reason: string | null; site: string | null; expiresAt: string | null; waitingOnOwner: boolean };
export type PayResult = {
  outcome?: PayOutcome;
  status: number;
  body: unknown;
  amount: number;
  token: string;
  txHash: string | null;
  pending?: PayPending;
  message?: string;
  rawText?: string;
};
export type PayArgs = { url: string; method: "POST" | "GET"; body?: unknown; maxAmount: string; walletHandle: string; idempotencyKey: string; budgetMs?: number };
export type CheckoutOutcome =
  | { kind: "success"; reference: string | null }
  | { kind: "pending"; wait: string; reason: string; cvvEntry: boolean }
  | { kind: "refused"; code: string; message: string }
  | { kind: "denied" }
  | { kind: "timeout" }
  | { kind: "error"; message: string };

export type SignInStatus = { state: "waiting" | "signed-in" | "failed" | "expired"; detail: string };

export interface AgentVault {
  readonly mode: "live" | "recorded";
  catalog(url?: string): Promise<Catalog>;
  payRequest(a: PayArgs): Promise<PayResult>;
  /** Collects a payment that came back pending: get_pending_result(wait), or pay_request with Agent Vault's idempotency key if the wait is lost. Never starts a new payment. */
  payResume(a: PayArgs & { wait: string | null; resumeKey: string | null }): Promise<PayResult>;
  /** Fills the saved login. With `challenge`, the site asked for a code and the owner has the live page. */
  signIn(a: { site: string; loginUrl: string; login: CatalogLogin }): Promise<{ session: string; ok: boolean; detail: string; challenge?: { wait: string; expiresAt: string | null; url: string | null } }>;
  signInStatus(a: { session: string; wait: string }): Promise<SignInStatus>;
  checkout(a: { session: string; amountUsd: number; card: CatalogCard; description: string }): Promise<CheckoutOutcome>;
  pending(wait: string): Promise<CheckoutOutcome>;
  close(session: string): Promise<void>;
}

/* ------------------------------------------------------------------ live ------------------------------------------------------------------ */

const MCP_URL = "https://mcp.agentvault.io/mcp";

export async function callTool(accessToken: string, name: string, args: Record<string, unknown>, opts: { keepErrors?: boolean } = {}): Promise<{ text: string; json: unknown; isError?: boolean }> {
  const client = new Client({ name: "meno", version: "0.4.0" });
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), { requestInit: { headers: { Authorization: `Bearer ${accessToken}` } } });
  await client.connect(transport);
  try {
    const r = (await client.callTool({ name, arguments: args }, undefined, { timeout: 40_000 })) as { content?: { type: string; text?: string }[]; isError?: boolean };
    const text = (r.content ?? []).filter((c) => c.type === "text").map((c) => c.text).join("\n");
    // answers are "status=… line(s)" + a JSON object + sometimes more text after it
    const json: unknown = extractJson(text);
    if (r.isError && !opts.keepErrors) throw new Error(`${name}: ${text.slice(0, 400)}`);
    return { text, json, isError: !!r.isError };
  } finally {
    await client.close().catch(() => {});
  }
}

const TX_RE = /^0x[0-9a-fA-F]{64}$/;
const FLIGHT_PRICE_FALLBACK = 0.023;
type Obj = Record<string, unknown>;
const pick = (...v: unknown[]) => v.find((x) => x !== undefined && x !== null && x !== "") as unknown;
const strOrNull = (v: unknown) => (v === undefined || v === null || v === "" ? null : String(v));

/**
 * Reads one pay_request / get_pending_result answer. The first line is always the status line
 * ("status=… wait=… code=…"). Money only counts as paid with an explicit Celo transaction hash.
 */
export function parsePayAnswer(text: string, json?: unknown): PayResult {
  const first = text.split("\n")[0] ?? "";
  const s = parseStatusLine(first);
  const j = ((json ?? extractJson(text)) ?? {}) as Obj;
  const rawText = text.slice(0, 4000);
  const code = String(pick(s.code, j.code, "") ?? "");
  const base = { status: 0, body: null, amount: 0, token: "USDT", txHash: null, rawText };
  const idem = strOrNull(pick(s.idempotency_key, s.idempotencyKey, j.idempotency_key, j.idempotencyKey, text.match(/idempotency[_-]?key["=:\s]+"?([\w:.-]+)/i)?.[1]));
  if (s.status === "pending")
    return {
      ...base,
      outcome: "pending",
      pending: {
        wait: strOrNull(pick(s.wait, j.wait)),
        idempotencyKey: idem,
        reason: strOrNull(pick(s.reason, j.reason)),
        site: strOrNull(pick(s.site, j.site)),
        expiresAt: strOrNull(pick(s.expires_at, j.expires_at)),
        waitingOnOwner: s.waiting_on_owner === "true" || j.waiting_on_owner === true,
      },
    };
  if (/outcome_unknown/i.test(code) || /payment_outcome_unknown|write_outcome_unknown/.test(text))
    return { ...base, outcome: "unknown", message: first.slice(0, 200), pending: { wait: null, idempotencyKey: idem, reason: code, site: null, expiresAt: null, waitingOnOwner: false } };
  if (/denied|declined|rejected/i.test(code)) return { ...base, outcome: "denied", message: first.slice(0, 200) };
  if (/expired|timeout|timed_out/i.test(code)) return { ...base, outcome: "expired", message: first.slice(0, 200) };
  if (s.status === "error") return { ...base, outcome: "unpaid", status: Number(pick(s.http, j.status, 0)) || 0, message: first.slice(0, 200) };
  const status = Number(pick(j.status, s.http, s.status_code, 200)) || 200;
  const tx = [j.txHash, j.tx_hash, j.transaction, j.tx, s.tx, s.txHash, s.tx_hash, s.transaction].map((v) => (typeof v === "string" ? v : "")).find((v) => TX_RE.test(v)) ?? null;
  const reported = Number(pick(j.amount, j.paid, s.amount, s.paid));
  const body = j.body !== undefined ? j.body : Object.keys(j).length ? j : null;
  const token = String(pick(j.token, s.token, "USDT"));
  if (tx) return { outcome: "paid", status, body, amount: Number.isFinite(reported) && reported > 0 ? reported : FLIGHT_PRICE_FALLBACK, token, txHash: tx, rawText };
  if (status >= 400) return { ...base, outcome: "unpaid", status, body, message: first.slice(0, 200) };
  // an answer with no transaction hash: never shown as paid
  return { outcome: "unconfirmed", status, body, amount: 0, token, txHash: null, rawText };
}

/** Parses Agent Vault's "key=value key=value" status lines (e.g. "status=pending waiting_on_owner=true wait=w_… reason=over_threshold"). */
const safeJson = (s: string) => {
  try {
    return JSON.parse(s) as unknown;
  } catch {
    return null;
  }
};

/**
 * Finds the first complete top-level JSON object or array in a tool answer, ignoring the status line
 * before it and any text after it (strings and escapes are respected when matching braces).
 */
export function extractJson(text: string): unknown {
  for (let start = text.search(/[{[]/); start !== -1 && start < text.length; ) {
    const open = text[start];
    const close = open === "{" ? "}" : "]";
    let depth = 0;
    let inStr = false;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inStr) {
        if (ch === "\\") i++;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === open) depth++;
      else if (ch === close && --depth === 0) {
        const parsed = safeJson(text.slice(start, i + 1));
        if (parsed !== null) return parsed;
        break;
      }
    }
    const next = text.slice(start + 1).search(/[{[]/);
    start = next === -1 ? -1 : start + 1 + next;
  }
  return null;
}

export function parseStatusLine(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of text.matchAll(/(\w+)=("[^"]*"|\S+)/g)) out[m[1]] = m[2].replace(/^"|"$/g, "");
  return out;
}

export function liveAgentVault(accessToken: string): AgentVault {
  /** proof of a signed-in page: Booking.com shows the profile menu and no sign-in button */
  const signedIn = async (session: string) => {
    await callTool(accessToken, "open_page", { session, url: "https://www.booking.com/" }, { keepErrors: true });
    for (let i = 0; i < 3; i++) {
      const c = (await callTool(accessToken, "count", { session, selector: "[data-testid='header-profile']" }, { keepErrors: true })).json as { visible?: number } | null;
      if (c?.visible) return true;
      await new Promise((r) => setTimeout(r, 2_000));
    }
    return false;
  };
  const fillsAllowed = () => process.env.LIVE_AGENTVAULT_FILLS === "1";
  const keepPending = (res: PayResult, prev: { wait: string | null; resumeKey: string | null }): PayResult =>
    res.outcome === "pending" ? { ...res, pending: { ...res.pending!, wait: res.pending!.wait ?? prev.wait, idempotencyKey: res.pending!.idempotencyKey ?? prev.resumeKey } } : res;
  /** Keeps collecting a pending payment with get_pending_result (each call waits up to ~25 s) while the time budget allows. */
  const settle = async (first: PayResult, budgetMs: number): Promise<PayResult> => {
    let res = first;
    const until = Date.now() + budgetMs;
    while (res.outcome === "pending" && res.pending?.wait && until - Date.now() > 27_000) {
      let next: PayResult;
      try {
        const r = await callTool(accessToken, "get_pending_result", { wait: res.pending.wait }, { keepErrors: true });
        next = parsePayAnswer(r.text, r.json);
      } catch {
        break; // keep the pending answer (wait id + key) so the next run collects it
      }
      res = keepPending(next, { wait: res.pending.wait, resumeKey: res.pending.idempotencyKey });
    }
    return res;
  };
  const toOutcome = (text: string): CheckoutOutcome => {
    const s = parseStatusLine(text);
    if (s.status === "pending") return { kind: "pending", wait: s.wait, reason: s.reason ?? "over_threshold", cvvEntry: s.reason === "cvv_entry" };
    if (/approval_denied/.test(text)) return { kind: "denied" };
    if (/approval_timeout|approval_expired/.test(text)) return { kind: "timeout" };
    if (/limit|Refused|merchant_blocked|scope_denied/i.test(text)) return { kind: "refused", code: s.code ?? "limit", message: text.slice(0, 200) };
    if (s.outcome === "success" || /success/.test(text)) return { kind: "success", reference: s.reference ?? null };
    return { kind: "error", message: text.slice(0, 200) };
  };
  return {
    mode: "live",
    async catalog(url) {
      const r = await callTool(accessToken, "get_token_catalog", url ? { url } : {});
      // e.g. "status=error code=access_not_chosen … https://app.agentvault.io/dashboard/connected-apps?connection=…"
      if (!r.json && /status=error/.test(r.text)) throw new Error(r.text.slice(0, 400));
      return (r.json ?? { cards: [], logins: [], wallets: [] }) as Catalog;
    },
    async payRequest(a) {
      if (process.env.LIVE_X402 !== "1") throw new Error("Real x402 payments are switched off (LIVE_X402). Owner approval required.");
      // schema (tools/list): card, url, method, body (object or string), contentType, maxAmount, token?, idempotencyKey (only to re-check an earlier payment)
      const r = await callTool(accessToken, "pay_request", { card: a.walletHandle, url: a.url, method: a.method, body: a.body, maxAmount: a.maxAmount }, { keepErrors: true });
      return settle(parsePayAnswer(r.text, r.json), a.budgetMs ?? 30_000);
    },
    async payResume(a) {
      if (process.env.LIVE_X402 !== "1") throw new Error("Real x402 payments are switched off (LIVE_X402). Owner approval required.");
      if (a.wait) {
        const r = await callTool(accessToken, "get_pending_result", { wait: a.wait }, { keepErrors: true });
        const res = parsePayAnswer(r.text, r.json);
        // a lost wait is an error answer: fall through to the idempotency re-check (Agent Vault's documented way to collect it)
        if (res.outcome !== "unpaid") return res.outcome === "pending" ? settle(keepPending(res, a), a.budgetMs ?? 30_000) : res;
      }
      if (a.resumeKey) {
        const r = await callTool(accessToken, "pay_request", { card: a.walletHandle, url: a.url, method: a.method, body: a.body, maxAmount: a.maxAmount, idempotencyKey: a.resumeKey }, { keepErrors: true });
        return settle(keepPending(parsePayAnswer(r.text, r.json), a), a.budgetMs ?? 30_000);
      }
      return { outcome: "unknown", status: 0, body: null, amount: 0, token: "USDT", txHash: null, message: "Agent Vault no longer knows this wait and gave no idempotency key. Check the payment in Agent Vault." };
    },
    async signIn(a) {
      if (process.env.LIVE_AGENTVAULT_SIGNIN !== "1") throw new Error("Real Agent Vault sign-ins are switched off (LIVE_AGENTVAULT_SIGNIN). Owner approval required.");
      const open = await callTool(accessToken, "open_page", { url: a.loginUrl }, { keepErrors: true });
      const session = parseStatusLine(open.text.split("\n")[0]).session ?? (open.json as { session?: string } | null)?.session ?? "";
      if (!session) throw new Error("Agent Vault could not open Booking.com. Try again in a minute.");
      const bad = (detail: string) => ({ session, ok: false, detail });
      const user = a.login.tokens.email ?? a.login.tokens.username;
      await callTool(accessToken, "wait_for_selector", { session, selector: "#username", state: "visible", timeout: 10_000 }, { keepErrors: true });
      const filled = await callTool(accessToken, "fill_login", { session, usernameSelector: "#username", usernameToken: user }, { keepErrors: true });
      if (!/status=ok/.test(filled.text)) return bad("Agent Vault couldn't fill the Booking.com email box. Try again in a minute.");
      // Enter in the email box, never a "submit" button: the same selector pays on other pages
      await callTool(accessToken, "press", { session, selector: "#username", key: "Enter" }, { keepErrors: true });
      for (let i = 0; i < 5; i++) {
        await new Promise((r) => setTimeout(r, 3_000));
        const c = (await callTool(accessToken, "detect_challenge", { session }, { keepErrors: true })).json as { detected?: boolean } | null;
        if (c?.detected) {
          const h = await callTool(accessToken, "request_challenge_handoff", { session }, { keepErrors: true });
          const s = parseStatusLine(h.text.split("\n")[0]);
          // Agent Vault's own scan may need a moment longer than ours: ask again
          if (s.status === "pending" && s.wait)
            return { session, ok: false, detail: "", challenge: { wait: s.wait, expiresAt: h.text.match(/expires at (\d{4}-[\dT:.-]+Z)/)?.[1] ?? null, url: h.text.match(/https:\/\/app\.agentvault\.io\/[^\s"')]+/)?.[0] ?? null } };
          continue;
        }
        const pw = (await callTool(accessToken, "count", { session, selector: "input[type=password]:not(#hidden-password)" }, { keepErrors: true })).json as { visible?: number } | null;
        if (pw?.visible) {
          await callTool(accessToken, "fill_login", { session, passwordSelector: "input[type=password]:not(#hidden-password)", passwordToken: a.login.tokens.password }, { keepErrors: true });
          await callTool(accessToken, "press", { session, selector: "input[type=password]:not(#hidden-password)", key: "Enter" }, { keepErrors: true });
        }
      }
      return (await signedIn(session)) ? { session, ok: true, detail: "" } : bad("Booking.com did not sign in. Try again in a few minutes.");
    },
    async signInStatus({ session, wait }) {
      const r = await callTool(accessToken, "get_pending_result", { wait }, { keepErrors: true });
      const s = parseStatusLine(r.text.split("\n")[0]);
      const outcome = (r.json as { outcome?: string } | null)?.outcome ?? s.outcome;
      if (s.status === "pending") return { state: "waiting", detail: "" };
      if (/in time|timeout|expired/i.test(r.text)) return { state: "expired", detail: "" };
      if (outcome === "solved" || outcome === "completed") return (await signedIn(session)) ? { state: "signed-in", detail: "" } : { state: "failed", detail: "The code was entered, but Booking.com is not signed in." };
      return { state: "failed", detail: "The Booking.com code step didn't finish in Agent Vault. Try again." };
    },
    async checkout(a) {
      if (!fillsAllowed()) throw new Error("Real Agent Vault card fills are switched off (LIVE_AGENTVAULT_FILLS). Owner approval required.");
      // fields: [{ selector, value: <token> }]; Agent Vault checks the total it reads off the page against the limits
      const r = await callTool(accessToken, "fill_checkout", {
        session: a.session,
        amount: a.amountUsd,
        currency: "USD",
        fields: [
          { selector: "input[autocomplete=\"cc-number\"]", value: a.card.number },
          { selector: "input[autocomplete=\"cc-csc\"]", value: a.card.cvv },
        ],
      });
      return toOutcome(r.text);
    },
    async pending(wait) {
      return toOutcome((await callTool(accessToken, "get_pending_result", { wait })).text);
    },
    async close(session) {
      await callTool(accessToken, "close_session", { session }).catch(() => {});
    },
  };
}

/* ---------------------------------------------------------------- recorded ---------------------------------------------------------------- */

export type RecordedScript = {
  /** what the owner does in Agent Vault when asked: "approve" | "deny" | "ignore" */
  ownerAnswer?: "approve" | "deny" | "ignore";
  /** the owner's limits as set in Agent Vault (Meno can't read them; the recorded client applies them like Agent Vault does) */
  limits: { perTransaction: number | null; confirmAbove: number | null };
  hasLogin?: boolean;
  hasCard?: boolean;
  fareBody?: unknown;
};

/**
 * MOCK / RECORDED Agent Vault: behaves like Agent Vault's documented responses so the whole loop
 * can be exercised with no real payment or fill. Everything it produces is labelled MOCK.
 */
export function recordedAgentVault(s: RecordedScript): AgentVault {
  const waits = new Map<string, number>();
  return {
    mode: "recorded",
    async catalog() {
      return {
        cards: s.hasCard === false ? [] : [{ brand: "Visa", last4: "••••", nickname: "AV-CARD-2", number: "av_card_2_number_mock", cvv: "av_card_2_cvv_mock" }],
        logins: s.hasLogin === false ? [] : [{ label: "booking", website: "booking.com", tokens: { email: "av_login_booking_email_mock", password: "av_login_booking_password_mock" } }],
        wallets: [{ card: "av_wallet_mock", network: "celo", tokens: ["USDT", "USDC", "USAT"] }],
      };
    },
    async payRequest(a) {
      return { status: 200, body: s.fareBody ?? null, amount: Number(a.maxAmount), token: "USDT", txHash: null };
    },
    async payResume() {
      return { outcome: "unknown", status: 0, body: null, amount: 0, token: "USDT", txHash: null, message: "MOCK: nothing to collect" };
    },
    async signIn(a) {
      return { session: `mock_session_${a.site}`, ok: true, detail: "MOCK: signed in with placeholder tokens" };
    },
    async signInStatus() {
      return { state: "failed", detail: "MOCK: nothing to wait for" };
    },
    async checkout(a) {
      const { perTransaction, confirmAbove } = s.limits;
      if (perTransaction !== null && a.amountUsd > perTransaction)
        return { kind: "refused", code: "limit_reached", message: `Refused: $${a.amountUsd} is over your per-transaction limit ($${perTransaction})` };
      if (confirmAbove !== null && a.amountUsd > confirmAbove) {
        const wait = `w_mock_${waits.size + 1}`;
        waits.set(wait, a.amountUsd);
        return { kind: "pending", wait, reason: "over_threshold", cvvEntry: true };
      }
      return { kind: "success", reference: "MOCK-REF" };
    },
    async pending() {
      if (s.ownerAnswer === "approve") return { kind: "success", reference: `MOCK-${Math.random().toString(36).slice(2, 8).toUpperCase()}` };
      if (s.ownerAnswer === "deny") return { kind: "denied" };
      return { kind: "timeout" };
    },
    async close() {},
  };
}
