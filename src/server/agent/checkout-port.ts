import "server-only";
import type { DB } from "../db";
import type { UserRow } from "../auth/sessions";
import { accessToken, isBookingCom } from "./av-oauth";
import { callTool, extractJson, liveAgentVault, parseStatusLine } from "./agentvault";
import { FINAL_BUTTONS, checkoutAllowed, type CheckoutPort, type FieldKey, type FillOut } from "./checkout";

/** Reads a fill answer (or its pending follow-up). Anything unclear is an error, never a success. */
export function parseFill(text: string): FillOut | { kind: "waiting" } {
  const s = parseStatusLine(text.split("\n")[0] ?? "");
  const code = s.code ?? "";
  if (s.status === "pending") return s.wait ? { kind: "pending", wait: s.wait, reason: s.reason ?? "" } : { kind: "waiting" };
  if (/denied|declined/.test(code)) return { kind: "denied" };
  if (/timeout|expired/.test(code)) return { kind: "timeout" };
  if (/limit_reached|limit|card_paused|merchant_blocked/.test(code)) return { kind: "refused", code };
  if (s.status === "ok") {
    const j = extractJson(text) as { total?: unknown; orderTotal?: unknown } | null;
    const n = Number(s.total ?? j?.orderTotal ?? j?.total ?? NaN);
    return { kind: "ok", total: Number.isFinite(n) ? n : null };
  }
  return { kind: "error", message: code || "fill failed" };
}

/** Matches exactly this US dollar amount: $38 matches "US$38" and "$38.00", never "$138", "$38.50" or "€38". */
export function totalPattern(usd: number) {
  const [w, c] = usd.toFixed(2).split(".");
  const whole = w.replace(/(\d)(?=(\d{3})+$)/g, "$1,?");
  return "(^|[^A-Z])(US\\s*)?\\$\\s*" + whole + (c === "00" ? "(\\.00)?" : "\\." + c) + "(?![0-9]|[.,][0-9])";
}

/** The live port. Every call checks the switch; the only buttons it can press are on a fixed list. */
export function livePort(token: string): CheckoutPort {
  const av = liveAgentVault(token);
  const t = (name: string, args: Record<string, unknown>) => callTool(token, name, args, { keepErrors: true });
  const guard = () => {
    if (!checkoutAllowed()) throw new Error("Real bookings are switched off.");
  };
  const tokens = async () => {
    const j = (await t("get_token_catalog", {})).json as { identity?: { tokens: Record<string, string> }[]; cards?: { number: string; cvv: string; expiryMonth: number; expiryYear: number }[] };
    const id = j.identity?.[0]?.tokens ?? {}, card = j.cards?.[0];
    return { first: id.first_name, last: id.last_name, full: id.full_name, email: id.email, phone: id.phone_national, number: card?.number, cvv: card?.cvv, expiry: card ? String(card.expiryMonth).padStart(2, "0") + String(card.expiryYear).slice(-2) : undefined } as Record<FieldKey, string | undefined>;
  };
  const SAFE = ["button.js-reservation-button", 'button[name=book]:has-text("Next: Final details")', ...FINAL_BUTTONS.map((l) => `button:has-text("${l}"):visible`)];
  return {
    async signIn() {
      guard();
      const login = (await av.catalog("https://www.booking.com")).logins.find((l) => isBookingCom(l.website));
      if (!login) return { session: "", ok: false, message: "No Booking.com login in Agent Vault." };
      const r = await av.signIn({ site: "booking.com", loginUrl: "https://account.booking.com/sign-in", login });
      return { session: r.session, ok: r.ok, wait: r.challenge?.wait };
    },
    async signInStatus(session, wait) {
      const r = await av.signInStatus({ session, wait });
      return r.state === "expired" ? "failed" : r.state;
    },
    async open(url, session) {
      guard();
      const r = await t("open_page", session ? { url, session } : { url });
      return parseStatusLine(r.text.split("\n")[0]).session ?? "";
    },
    async visible(session, selector, frame) {
      const j = (await t("count", { session, selector, ...(frame ? { frame } : {}) })).json as { visible?: number } | null;
      return Number(j?.visible ?? 0);
    },
    async press(session, selector, key) {
      guard();
      return /status=ok/.test((await t("press", { session, selector, key })).text);
    },
    async click(session, selector) {
      guard();
      if (!SAFE.includes(selector)) throw new Error("not an allowed button");
      return /status=ok/.test((await t("click", { session, selector })).text);
    },
    async fill(session, fields, amount) {
      guard();
      const v = await tokens();
      if (fields.some((f) => !v[f.key])) return { kind: "error", message: "A saved detail is missing in Agent Vault." };
      const r = await t("fill_checkout", { session, timeout: 8000, ...(amount ? { amount, currency: "USD" } : {}), fields: fields.map((f) => ({ selector: f.selector, value: v[f.key], ...(f.frame ? { frame: f.frame } : {}) })) });
      const p = parseFill(r.text);
      return p.kind === "waiting" ? { kind: "error", message: "unclear answer" } : p;
    },
    async pending(wait) {
      const p = parseFill((await t("get_pending_result", { wait })).text);
      return p.kind === "pending" && p.wait === wait ? { kind: "waiting" } : p;
    },
    async showsTotal(session, usd) {
      const selector = `:text-matches(${JSON.stringify(totalPattern(usd))}):visible`;
      const j = (await t("count", { session, selector })).json as { visible?: number } | null;
      return Number(j?.visible ?? 0) > 0;
    },
    async challenge(session) {
      const c = (await t("detect_challenge", { session })).json as { detected?: boolean } | null;
      if (!c?.detected) return null;
      const s = parseStatusLine((await t("request_challenge_handoff", { session })).text.split("\n")[0]);
      return s.status === "pending" && s.wait ? { wait: s.wait } : null;
    },
    async confirmed(session) {
      const j = (await t("get_run_report", { session })).json as { confirmationDetected?: boolean } | null;
      return j?.confirmationDetected === true;
    },
    close: (session) => av.close(session),
    pause: (ms) => new Promise((r) => setTimeout(r, ms)),
  };
}

export async function checkoutPortFor(db: DB, user: UserRow): Promise<CheckoutPort | null> {
  const token = await accessToken(db, user);
  return token ? livePort(token) : null;
}
