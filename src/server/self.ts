import "server-only";
import { SelfAgent, SelfAgentVerifier } from "@selfxyz/agent-sdk";
import { one, run, type DB } from "./db";
import { decrypt, encrypt } from "./crypto";
import type { UserRow } from "./auth/sessions";

/**
 * Self Agent ID (https://docs.self.xyz/docs/agent-id/overview/).
 * The owner proves a real, unique human with the Self app (passport or supported ID card, NFC chip,
 * zero-knowledge). Meno's agent gets a Self Agent ID linked to that proof and signs its requests with it.
 *
 * Stored: agent id + address, the Self-verified NAME (for the passenger check), proof expiry, and the
 * agent's signing key (encrypted). Never stored: document numbers, photos, dates of birth or any raw data.
 *
 * Registration uses the REST flow the SDK uses (wallet-free mode: no human wallet needed), with the
 * rotating session token kept in the database so polling works across serverless instances.
 */
const API = () => (process.env.SELF_AGENT_API_BASE || "https://agent-api.self.xyz").replace(/\/$/, "");
export const selfNetwork = () => (process.env.SELF_AGENT_NETWORK === "testnet" ? "testnet" : "mainnet") as "mainnet" | "testnet";

type Fetcher = typeof fetch;
async function api<T>(f: Fetcher, path: string, init: RequestInit = {}): Promise<T> {
  const res = await f(`${API()}${path}`, { ...init, signal: AbortSignal.timeout(15_000) });
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw Object.assign(new Error(j.error || `Self API HTTP ${res.status}`), { status: res.status });
  return j;
}

export type StartResult = { scanUrl: string; deepLink: string; expiresAt: string };

export async function startRegistration(db: DB, user: UserRow, f: Fetcher = fetch): Promise<StartResult> {
  const d = await api<{ sessionToken: string; stage: string; deepLink: string; scanUrl: string; agentAddress: string; expiresAt: string }>(f, "/api/agent/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    // wallet-free: Self generates the agent key; minimum age 18 (adult booking); disclose the name only
    body: JSON.stringify({ mode: "wallet-free", network: selfNetwork(), disclosures: { minimumAge: 18, name: true } }),
  });
  await run(
    db,
    `INSERT INTO self_sessions (user_id, token_enc, agent_address, stage, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET token_enc = excluded.token_enc, agent_address = excluded.agent_address, stage = excluded.stage, expires_at = excluded.expires_at, created_at = excluded.created_at`,
    [user.id, encrypt(d.sessionToken), d.agentAddress, d.stage, d.expiresAt, new Date().toISOString()],
  );
  return { scanUrl: d.scanUrl, deepLink: d.deepLink, expiresAt: d.expiresAt };
}

/** Only the human's name leaves this function; every other credential (incl. idNumber) is dropped. */
export function nameFromCredentials(c: unknown): string | null {
  const n = (c as { name?: unknown } | null)?.name;
  const s = Array.isArray(n) ? n.filter((x) => typeof x === "string" && x.trim()).join(" ") : typeof n === "string" ? n : "";
  const clean = s.replace(/</g, " ").replace(/\s+/g, " ").trim();
  return clean ? clean.slice(0, 100) : null;
}

export type OnChainCheck = (privateKey: string) => Promise<{ isVerified: boolean; agentId: string; proofExpiresAt: string | null }>;
const realCheck: OnChainCheck = async (privateKey) => {
  const info = await new SelfAgent({ privateKey, network: selfNetwork() }).getInfo();
  return {
    isVerified: info.isVerified,
    agentId: info.agentId.toString(),
    proofExpiresAt: info.proofExpiresAt > BigInt(0) ? new Date(Number(info.proofExpiresAt) * 1000).toISOString() : null,
  };
};

export type PollResult = { stage: string; verified: boolean; message?: string };

/** One status poll (called by the browser every few seconds while the QR is shown). */
export async function pollRegistration(db: DB, user: UserRow, f: Fetcher = fetch, check: OnChainCheck = realCheck): Promise<PollResult> {
  const s = await one<{ token_enc: string; agent_address: string; stage: string; expires_at: string }>(db, "SELECT * FROM self_sessions WHERE user_id = ?", [user.id]);
  if (!s) return { stage: user.self_verified ? "completed" : "none", verified: !!user.self_verified };
  const token = decrypt(s.token_enc);
  if (!token) return { stage: "expired", verified: false };
  let st: { sessionToken: string; stage: string; agentId?: number; agentAddress?: string; credentials?: unknown };
  try {
    st = await api(f, "/api/agent/register/status", { headers: { Authorization: `Bearer ${token}` } });
  } catch (e) {
    if ((e as { status?: number }).status === 410) {
      await run(db, "DELETE FROM self_sessions WHERE user_id = ?", [user.id]);
      return { stage: "expired", verified: false, message: "The QR code expired. Start again." };
    }
    throw e;
  }
  await run(db, "UPDATE self_sessions SET token_enc = ?, stage = ? WHERE user_id = ?", [encrypt(st.sessionToken), st.stage, user.id]);
  if (st.stage === "failed" || st.stage === "expired") {
    await run(db, "DELETE FROM self_sessions WHERE user_id = ?", [user.id]);
    return { stage: st.stage, verified: false, message: st.stage === "failed" ? "Self couldn't complete the verification. Try again." : "The QR code expired. Start again." };
  }
  if (st.stage !== "completed") return { stage: st.stage, verified: false };

  // completed: export the agent key with the latest token, confirm on-chain, keep only what Self proves
  const { privateKey } = await api<{ privateKey: string }>(f, "/api/agent/register/export", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${st.sessionToken}` },
    body: JSON.stringify({ token: st.sessionToken }),
  });
  const chain = await check(privateKey);
  const name = nameFromCredentials(st.credentials);
  await db.batch(
    [
      {
        sql: `UPDATE users SET self_verified = ?, self_agent_id = ?, self_agent_address = ?, self_agent_key_enc = ?, self_verified_name = ?,
              self_verified_at = ?, self_proof_expires_at = ?, self_document = 'Passport or ID card (chip)' WHERE id = ?`,
        args: [chain.isVerified ? 1 : 0, String(st.agentId ?? chain.agentId), st.agentAddress ?? s.agent_address, encrypt(privateKey), name, new Date().toISOString(), chain.proofExpiresAt, user.id],
      },
      { sql: "DELETE FROM self_sessions WHERE user_id = ?", args: [user.id] },
    ],
    "write",
  );
  return { stage: "completed", verified: chain.isVerified, message: chain.isVerified ? undefined : "Registered, but Self's on-chain proof isn't active yet." };
}

/** Signed headers (x-self-agent-address / -signature / -timestamp) for one outgoing request. */
export async function signRequest(user: UserRow, method: string, url: string, body?: string): Promise<Record<string, string> | null> {
  const key = decrypt(user.self_agent_key_enc);
  if (!key || !user.self_verified) return null;
  return new SelfAgent({ privateKey: key, network: selfNetwork() }).signRequest(method, url, body);
}

/** Verifies a Self-signed request against the on-chain registry (any agent may call Meno's /api/self/verify). */
export async function verifySignedRequest(h: Headers, method: string, url: string, body: string) {
  const signature = h.get("x-self-agent-signature");
  const timestamp = h.get("x-self-agent-timestamp");
  if (!signature || !timestamp) return { valid: false, error: "Missing x-self-agent-* headers" };
  const verifier = SelfAgentVerifier.create().network(selfNetwork()).sybilLimit(0).replayProtection(true).build();
  const r = await verifier.verify({ signature, timestamp, method, url, body, keytype: h.get("x-self-agent-keytype") ?? undefined, agentKey: h.get("x-self-agent-key") ?? undefined });
  // never echo credentials back (they may include document numbers)
  return { valid: r.valid, agentId: r.valid ? r.agentId.toString() : null, agentAddress: r.valid ? r.agentAddress : null, error: r.error ?? null };
}

export async function disconnectSelf(db: DB, userId: string) {
  await db.batch(
    [
      {
        sql: `UPDATE users SET self_verified = 0, self_agent_id = NULL, self_agent_address = NULL, self_agent_key_enc = NULL, self_verified_name = NULL,
              self_verified_at = NULL, self_proof_expires_at = NULL, self_document = NULL WHERE id = ?`,
        args: [userId],
      },
      { sql: "DELETE FROM self_sessions WHERE user_id = ?", args: [userId] },
    ],
    "write",
  );
}
