import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { all, one, openMemory, run } from "@/server/db";
import { upsertUser } from "@/server/auth/sessions";
import { recordedAgentVault, type AgentVault, type SignInStatus } from "@/server/agent/agentvault";
import { checkSignIn, startSignIn } from "@/server/agent/signin";

const login = { label: "booking", website: "booking.com", tokens: { username: "<t>", password: "<t>" } };
const later = () => new Date(Date.now() + 600_000).toISOString();

async function setup(over: Partial<AgentVault> = {}) {
  const db = await openMemory();
  const [user] = await upsertUser(db, "a@example.com");
  const calls = { starts: 0, closed: 0 };
  let status: SignInStatus = { state: "waiting", detail: "" };
  const av: AgentVault = {
    ...recordedAgentVault({ limits: { perTransaction: 40, confirmAbove: 20 }, ownerAnswer: "ignore" }),
    mode: "live",
    catalog: async () => ({ cards: [], logins: [login], wallets: [] }),
    signIn: async () => (calls.starts++, { session: "s_1", ok: false, detail: "", challenge: { wait: "w_1", expiresAt: later(), url: null } }),
    signInStatus: async () => status,
    close: async () => void calls.closed++,
    ...over,
  };
  return { db, user, av, calls, set: (s: SignInStatus) => (status = s) };
}
const titles = async (db: Awaited<ReturnType<typeof openMemory>>) => (await all<{ title: string }>(db, "SELECT title FROM activity ORDER BY at")).map((r) => r.title);

describe("Booking.com sign-in with the emailed code", () => {
  beforeEach(() => void (process.env.LIVE_AGENTVAULT_SIGNIN = "1"));
  afterEach(() => void delete process.env.LIVE_AGENTVAULT_SIGNIN);

  it("does nothing while the sign-in switch is off", async () => {
    delete process.env.LIVE_AGENTVAULT_SIGNIN;
    const { db, user, av, calls } = await setup();
    expect((await startSignIn(db, user.id, av)).state).toBe("failed");
    expect(calls.starts).toBe(0);
  });

  it("code asked: alerts the owner once, waits, then continues by itself", async () => {
    const { db, user, av, calls, set } = await setup();
    expect((await startSignIn(db, user.id, av)).state).toBe("waiting");
    expect(await one(db, "SELECT id FROM notifications WHERE priority = 'important' AND title = 'Enter the Booking.com code in Agent Vault'")).not.toBeNull();
    expect((await startSignIn(db, user.id, av)).state).toBe("waiting"); // a second press starts nothing new
    expect(calls.starts).toBe(1);
    expect((await checkSignIn(db, user.id, av)).state).toBe("waiting");
    expect(await titles(db)).not.toContain("Signed in to Booking.com through Agent Vault");
    set({ state: "signed-in", detail: "" });
    expect((await checkSignIn(db, user.id, av)).state).toBe("signed-in");
    expect((await titles(db)).filter((t) => t.startsWith("Signed in"))).toHaveLength(1);
    expect((await checkSignIn(db, user.id, av)).state).toBe("none");
  });

  it("two tabs finishing together record it once", async () => {
    const { db, user, av, set } = await setup();
    await startSignIn(db, user.id, av);
    set({ state: "signed-in", detail: "" });
    await Promise.all([checkSignIn(db, user.id, av), checkSignIn(db, user.id, av)]);
    expect((await titles(db)).filter((t) => t.startsWith("Signed in"))).toHaveLength(1);
  });

  it("a network error keeps waiting; an expired code stops and says so", async () => {
    const { db, user, av, calls, set } = await setup();
    await startSignIn(db, user.id, av);
    expect((await checkSignIn(db, user.id, { ...av, signInStatus: async () => { throw new Error("offline"); } })).state).toBe("waiting");
    set({ state: "expired", detail: "" });
    expect((await checkSignIn(db, user.id, av)).state).toBe("expired");
    expect(calls.closed).toBe(1);
    expect(await titles(db)).toContain("Booking.com code expired");
  });

  it("released without signing in is a failure, never 'signed in'", async () => {
    const { db, user, av, set } = await setup();
    await startSignIn(db, user.id, av);
    set({ state: "failed", detail: "Booking.com still asks for a code." });
    expect((await checkSignIn(db, user.id, av)).state).toBe("failed");
    expect((await titles(db)).filter((t) => t.startsWith("Signed in"))).toHaveLength(0);
  });

  it("a start that died is replaced after two minutes", async () => {
    const { db, user, av } = await setup();
    const dead = { state: "starting", session: "", wait: "", expiresAt: new Date(Date.now() - 1000).toISOString(), url: null, label: "", at: "", booking: null };
    await run(db, "INSERT INTO app_kv (key, value, updated_at) VALUES (?, ?, ?)", [`signin:${user.id}`, JSON.stringify(dead), new Date().toISOString()]);
    expect((await startSignIn(db, user.id, av)).state).toBe("waiting");
  });
});
