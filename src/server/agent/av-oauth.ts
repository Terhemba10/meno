import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { one, run, type DB } from "../db";
import { decrypt, encrypt } from "../crypto";
import type { UserRow } from "../auth/sessions";
import { liveAgentVault } from "./agentvault";

/**
 * "Connect Agent Vault": each Meno user signs in to THEIR OWN Agent Vault account.
 * OAuth 2.1 authorization code + PKCE (S256), with dynamic client registration, as advertised at
 * https://mcp.agentvault.io/.well-known/oauth-authorization-server. Tokens are stored encrypted.
 */
const AS = "https://auth.agentvault.io";
const RESOURCE = "https://mcp.agentvault.io/mcp";
const SCOPE = "openid email profile offline_access";

export const avRedirectUri = () => `${(process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "")}/api/agentvault/callback`;

/** Registers Meno once per redirect URI (dynamic client registration) and caches the client id. */
async function clientId(db: DB): Promise<string> {
  const key = `av:client:${avRedirectUri()}`;
  const hit = await one<{ value: string }>(db, "SELECT value FROM app_kv WHERE key = ?", [key]);
  if (hit) return hit.value;
  const res = await fetch(`${AS}/oauth2/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: "Meno",
      client_uri: process.env.APP_URL,
      redirect_uris: [avRedirectUri()],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: SCOPE,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const j = (await res.json().catch(() => ({}))) as { client_id?: string; error?: string; error_description?: string };
  if (!res.ok || !j.client_id) throw new Error(`Agent Vault refused client registration (${res.status}${j.error ? `: ${j.error}` : ""})`);
  await run(db, "INSERT INTO app_kv (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [key, j.client_id, new Date().toISOString()]);
  return j.client_id;
}

export async function authorizeUrl(db: DB, userId: string) {
  const id = await clientId(db);
  const state = randomBytes(16).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  // state + verifier kept (encrypted) on the user row until the callback
  await run(db, "UPDATE users SET av_oauth_state = ? WHERE id = ?", [encrypt(JSON.stringify({ state, verifier, at: Date.now() })), userId]);
  const u = new URL(`${AS}/oauth2/authorize`);
  u.search = new URLSearchParams({ response_type: "code", client_id: id, redirect_uri: avRedirectUri(), scope: SCOPE, state, code_challenge: challenge, code_challenge_method: "S256", resource: RESOURCE }).toString();
  return u.toString();
}

type TokenSet = { access_token: string; refresh_token?: string; expires_in?: number };

async function tokenRequest(db: DB, params: Record<string, string>): Promise<TokenSet> {
  const res = await fetch(`${AS}/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...params, client_id: await clientId(db), resource: RESOURCE }),
    signal: AbortSignal.timeout(15_000),
  });
  const j = (await res.json().catch(() => ({}))) as TokenSet & { error?: string };
  if (!res.ok || !j.access_token) throw new Error(`Agent Vault token error (${res.status}${j.error ? `: ${j.error}` : ""})`);
  return j;
}

async function saveTokens(db: DB, userId: string, t: TokenSet) {
  await run(db, "UPDATE users SET av_access_token_enc = ?, av_refresh_token_enc = COALESCE(?, av_refresh_token_enc), av_token_expires_at = ?, av_oauth_state = NULL WHERE id = ?", [
    encrypt(t.access_token),
    t.refresh_token ? encrypt(t.refresh_token) : null,
    new Date(Date.now() + (t.expires_in ?? 3600) * 1000 - 60_000).toISOString(),
    userId,
  ]);
}

export async function completeAuthorization(db: DB, user: UserRow, code: string, state: string) {
  const saved = JSON.parse(decrypt(user.av_oauth_state) ?? "null") as { state: string; verifier: string; at: number } | null;
  if (!saved || saved.state !== state || Date.now() - saved.at > 15 * 60_000) throw new Error("This connection link expired. Please try again.");
  await saveTokens(db, user.id, await tokenRequest(db, { grant_type: "authorization_code", code, redirect_uri: avRedirectUri(), code_verifier: saved.verifier }));
}

/** A valid access token for the user (refreshing it if needed), or null when not connected. */
export async function accessToken(db: DB, user: UserRow): Promise<string | null> {
  const token = decrypt(user.av_access_token_enc);
  if (!token) return null;
  if (user.av_token_expires_at && Date.parse(user.av_token_expires_at) > Date.now()) return token;
  const refresh = decrypt(user.av_refresh_token_enc);
  if (!refresh) return token;
  try {
    // Agent Vault access tokens last ~5 minutes and every refresh rotates the refresh token
    const t = await tokenRequest(db, { grant_type: "refresh_token", refresh_token: refresh });
    await saveTokens(db, user.id, t);
    return t.access_token;
  } catch {
    // another request (another tab, the cron) may have refreshed first: use what it saved
    const latest = await one<{ av_access_token_enc: string | null; av_token_expires_at: string | null }>(db, "SELECT av_access_token_enc, av_token_expires_at FROM users WHERE id = ?", [user.id]);
    if (latest?.av_token_expires_at && Date.parse(latest.av_token_expires_at) > Date.now()) return decrypt(latest.av_access_token_enc);
    return null;
  }
}

/** booking.com, www.booking.com, https://account.booking.com/… all count. */
export const isBookingCom = (site: string | null | undefined) => !!site && /(^|[./])booking\.com(\/|$)/i.test(site.replace(/^https?:\/\//, ""));

export type AvStatus = { connected: boolean; accessChosen: boolean; card: string | null; login: string | null; wallet: boolean; note?: string; accessUrl?: string };

/** Agent Vault names the exact page where the owner chooses what this connection may use. */
export function accessUrlFrom(text: string): string | undefined {
  return text.match(/https:\/\/app\.agentvault\.io\/dashboard\/connected-apps\?connection=[A-Za-z0-9_-]+/)?.[0];
}

/**
 * Read-only detection via get_token_catalog: is access chosen, is there a card, a booking.com login
 * and a wallet? Stores only labels (never tokens or card digits) on the user.
 */
export async function detect(db: DB, user: UserRow): Promise<AvStatus> {
  const token = await accessToken(db, user);
  if (!token) return { connected: false, accessChosen: false, card: null, login: null, wallet: false };
  try {
    const cat = await liveAgentVault(token).catalog();
    const card = cat.cards?.[0] ? `${cat.cards[0].nickname || "AV-CARD"} · ${cat.cards[0].brand} ••••` : null;
    const login = cat.logins?.find((l) => isBookingCom(l.website) || (l as { extraWebsites?: string[] }).extraWebsites?.some(isBookingCom))?.label ?? null;
    const wallet = cat.wallets?.[0]?.card ?? null;
    await run(db, "UPDATE users SET av_connected = 1, av_card_label = ?, av_login_label = ?, av_wallet_handle = ? WHERE id = ?", [card, login, wallet, user.id]);
    return { connected: true, accessChosen: true, card, login, wallet: !!wallet, note: cat.walletNote ?? undefined };
  } catch (e) {
    const msg = (e as Error).message;
    if (/access_not_chosen/.test(msg))
      return { connected: true, accessChosen: false, card: null, login: null, wallet: false, accessUrl: accessUrlFrom(msg), note: "One more step: choose what Meno may use in Agent Vault." };
    return { connected: true, accessChosen: false, card: null, login: null, wallet: false, note: msg.slice(0, 200) };
  }
}

export async function disconnect(db: DB, userId: string) {
  await run(db, "UPDATE users SET av_access_token_enc = NULL, av_refresh_token_enc = NULL, av_token_expires_at = NULL, av_connected = 0, av_wallet_handle = NULL WHERE id = ?", [userId]);
}
