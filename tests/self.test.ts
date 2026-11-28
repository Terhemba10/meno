// Self Agent ID: registration session (rotating token), what is stored, signing. No network: fetch and chain are faked.
import { describe, expect, it } from "vitest";
import { all, one, openMemory } from "@/server/db";
import { upsertUser, type UserRow } from "@/server/auth/sessions";
import { nameFromCredentials, pollRegistration, signRequest, startRegistration } from "@/server/self";
import { decrypt } from "@/server/crypto";

// a throwaway test key (well-known Hardhat account #1), never used anywhere real
const TEST_KEY = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";

function fakeSelfApi(stages: string[], credentials: unknown = { name: ["ADA", "OBI"], idNumber: "A12345678", dateOfBirth: "900101" }) {
  const seenTokens: string[] = [];
  let i = 0;
  const f = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
    if (u.endsWith("/api/agent/register")) {
      expect(JSON.parse(String(init?.body))).toMatchObject({ mode: "wallet-free", disclosures: { name: true, minimumAge: 18 } });
      return json({ sessionToken: "tok0", stage: "initialized", deepLink: "https://redirect.self.xyz/x", scanUrl: "https://agent-api.self.xyz/qr.png", agentAddress: "0xAgent", expiresAt: new Date(Date.now() + 1800_000).toISOString() });
    }
    if (u.endsWith("/api/agent/register/status")) {
      seenTokens.push(String((init?.headers as Record<string, string>).Authorization));
      const stage = stages[Math.min(i, stages.length - 1)];
      i++;
      if (stage === "gone") return json({ error: "expired" }, 410);
      return json({ sessionToken: `tok${i}`, stage, agentId: 211, agentAddress: "0xAgent", credentials: stage === "completed" ? credentials : undefined });
    }
    if (u.endsWith("/api/agent/register/export")) return json({ privateKey: TEST_KEY });
    return json({ error: "unexpected" }, 500);
  }) as typeof fetch;
  return { f, seenTokens };
}
const chainOk = async () => ({ isVerified: true, agentId: "211", proofExpiresAt: "2027-11-28T00:00:00.000Z" });

async function setup() {
  const db = await openMemory();
  const [u] = await upsertUser(db, "judge@example.com");
  return { db, u };
}
const fresh = async (db: Awaited<ReturnType<typeof openMemory>>, id: string) => (await one<UserRow>(db, "SELECT * FROM users WHERE id = ?", [id]))!;

describe("Self Agent ID registration", () => {
  it("QR session → polls with the rotating token → verified, linked, key encrypted", async () => {
    const { db, u } = await setup();
    const api = fakeSelfApi(["handoff_opened", "callback_received", "completed"]);
    const s = await startRegistration(db, u, api.f);
    expect(s.scanUrl).toMatch(/^https:/);
    expect((await pollRegistration(db, u, api.f, chainOk)).stage).toBe("handoff_opened");
    expect((await pollRegistration(db, u, api.f, chainOk)).stage).toBe("callback_received");
    const done = await pollRegistration(db, u, api.f, chainOk);
    expect(done).toMatchObject({ stage: "completed", verified: true });
    expect(api.seenTokens).toEqual(["Bearer tok0", "Bearer tok1", "Bearer tok2"]); // each poll uses the latest token
    const v = await fresh(db, u.id);
    expect(v.self_verified).toBe(1);
    expect(v.self_agent_id).toBe("211");
    expect(v.self_verified_name).toBe("ADA OBI");
    expect(v.self_proof_expires_at).toBe("2027-11-28T00:00:00.000Z");
    expect(v.self_agent_key_enc).not.toContain(TEST_KEY.slice(2, 20)); // encrypted at rest
    expect(decrypt(v.self_agent_key_enc)).toBe(TEST_KEY);
    expect(await all(db, "SELECT * FROM self_sessions")).toHaveLength(0);
  });

  it("never stores document numbers, birth dates or raw credentials", async () => {
    const { db, u } = await setup();
    const api = fakeSelfApi(["completed"]);
    await startRegistration(db, u, api.f);
    await pollRegistration(db, u, api.f, chainOk);
    const everything = JSON.stringify(await all(db, "SELECT * FROM users")) + JSON.stringify(await all(db, "SELECT * FROM activity"));
    expect(everything).not.toContain("A12345678");
    expect(everything).not.toContain("900101");
  });

  it("an expired QR session is cleared and reported", async () => {
    const { db, u } = await setup();
    const api = fakeSelfApi(["gone"]);
    await startRegistration(db, u, api.f);
    expect((await pollRegistration(db, u, api.f, chainOk)).stage).toBe("expired");
    expect((await fresh(db, u.id)).self_verified).toBe(0);
  });

  it("not verified on-chain → not marked verified", async () => {
    const { db, u } = await setup();
    const api = fakeSelfApi(["completed"]);
    await startRegistration(db, u, api.f);
    await pollRegistration(db, u, api.f, async () => ({ isVerified: false, agentId: "211", proofExpiresAt: null }));
    expect((await fresh(db, u.id)).self_verified).toBe(0);
  });

  it("name extraction keeps only the name", () => {
    expect(nameFromCredentials({ name: ["ADA", "OBI"], idNumber: "X1" })).toBe("ADA OBI");
    expect(nameFromCredentials({ name: "OBI<<ADA" })).toBe("OBI ADA");
    expect(nameFromCredentials({ idNumber: "X1" })).toBeNull();
  });
});

describe("request signing", () => {
  it("a verified owner's requests carry x-self-agent-* headers; unverified owners sign nothing", async () => {
    const { db, u } = await setup();
    const api = fakeSelfApi(["completed"]);
    await startRegistration(db, u, api.f);
    await pollRegistration(db, u, api.f, chainOk);
    const h = (await signRequest(await fresh(db, u.id), "POST", "https://meno-sand.vercel.app/api/self/verify", '{"a":1}'))!;
    expect(Object.keys(h).map((k) => k.toLowerCase()).sort()).toEqual(expect.arrayContaining(["x-self-agent-address", "x-self-agent-signature", "x-self-agent-timestamp"]));
    const { u: other } = await setup();
    expect(await signRequest(other, "GET", "https://x.test/")).toBeNull();
  });
});
