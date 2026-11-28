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
 *  - LIVE_AGENTVAULT_FILLS=1  allows real fill_login / fill_checkout on real sites
 * With a switch off, the real client refuses the call; the app uses the recorded client instead.
 */

export type CatalogCard = { brand: string; last4: string; nickname?: string | null; number: string; cvv: string };
export type CatalogLogin = { label: string; website: string; tokens: { username?: string; email?: string; password: string; totp?: string } };
export type Catalog = { cards: CatalogCard[]; logins: CatalogLogin[]; wallets: { card: string; network: string; tokens: string[] }[]; walletNote?: string | null };

export type PayResult = { status: number; body: unknown; amount: number; token: string; txHash: string | null };
export type CheckoutOutcome =
  | { kind: "success"; reference: string | null }
  | { kind: "pending"; wait: string; reason: string; cvvEntry: boolean }
  | { kind: "refused"; code: string; message: string }
  | { kind: "denied" }
  | { kind: "timeout" }
  | { kind: "error"; message: string };

export interface AgentVault {
  readonly mode: "live" | "recorded";
  catalog(url?: string): Promise<Catalog>;
  payRequest(a: { url: string; method: "POST" | "GET"; body?: unknown; maxAmount: string; walletHandle: string; idempotencyKey: string }): Promise<PayResult>;
  signIn(a: { site: string; loginUrl: string; login: CatalogLogin }): Promise<{ session: string; ok: boolean; detail: string }>;
  checkout(a: { session: string; amountUsd: number; card: CatalogCard; description: string }): Promise<CheckoutOutcome>;
  pending(wait: string): Promise<CheckoutOutcome>;
  close(session: string): Promise<void>;
}

/* ------------------------------------------------------------------ live ------------------------------------------------------------------ */

const MCP_URL = "https://mcp.agentvault.io/mcp";

async function callTool(accessToken: string, name: string, args: Record<string, unknown>): Promise<{ text: string; json: unknown }> {
  const client = new Client({ name: "meno", version: "0.4.0" });
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), { requestInit: { headers: { Authorization: `Bearer ${accessToken}` } } });
  await client.connect(transport);
  try {
    const r = (await client.callTool({ name, arguments: args }, undefined, { timeout: 40_000 })) as { content?: { type: string; text?: string }[]; isError?: boolean };
    const text = (r.content ?? []).filter((c) => c.type === "text").map((c) => c.text).join("\n");
    // answers are "status=… line(s)" + a JSON object + sometimes more text after it
    const json: unknown = extractJson(text);
    if (r.isError) throw new Error(`${name}: ${text.slice(0, 400)}`);
    return { text, json };
  } finally {
    await client.close().catch(() => {});
  }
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
  const fillsAllowed = () => process.env.LIVE_AGENTVAULT_FILLS === "1";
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
      const r = await callTool(accessToken, "pay_request", { card: a.walletHandle, url: a.url, method: a.method, body: a.body, maxAmount: a.maxAmount });
      let text = r.text;
      let s = parseStatusLine(text);
      if (s.status === "pending" && s.wait) {
        // a wallet payment waiting for the owner's approval in Agent Vault (only if their card asks for it)
        text = (await callTool(accessToken, "get_pending_result", { wait: s.wait })).text;
        s = parseStatusLine(text);
      }
      if (s.status === "error" || /status=error/.test(text)) throw new Error(text.split("\n")[0].slice(0, 200));
      const j = (r.json ?? extractJson(text)) as { status?: number; body?: unknown; amount?: string | number; token?: string; txHash?: string; transaction?: string } | null;
      return {
        status: Number(j?.status ?? s.http ?? 200),
        body: j?.body ?? j,
        amount: Number(j?.amount ?? s.amount ?? s.paid ?? a.maxAmount),
        token: String(j?.token ?? s.token ?? "USDT"),
        txHash: (j?.txHash ?? j?.transaction ?? s.tx ?? s.txHash ?? s.transaction ?? null) as string | null,
      };
    },
    async signIn(a) {
      if (!fillsAllowed()) throw new Error("Real Agent Vault sign-ins are switched off (LIVE_AGENTVAULT_FILLS). Owner approval required.");
      // booking.com signs in in two steps (email, then password); selectors are confirmed on the first live run (Phase 7)
      const open = parseStatusLine((await callTool(accessToken, "open_page", { url: a.loginUrl })).text);
      const session = open.session ?? "";
      const user = a.login.tokens.email ?? a.login.tokens.username;
      await callTool(accessToken, "fill_login", { session, usernameSelector: "input[name=\"username\"], input[type=\"email\"]", usernameToken: user });
      await callTool(accessToken, "click", { session, selector: "button[type=\"submit\"]" });
      const r = await callTool(accessToken, "fill_login", { session, passwordSelector: "input[name=\"password\"], input[type=\"password\"]", passwordToken: a.login.tokens.password });
      await callTool(accessToken, "click", { session, selector: "button[type=\"submit\"]" });
      return { session, ok: !/status=error/.test(r.text), detail: r.text.split("\n")[0].slice(0, 200) };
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
    async signIn(a) {
      return { session: `mock_session_${a.site}`, ok: true, detail: "MOCK: signed in with placeholder tokens" };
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
