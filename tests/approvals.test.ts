import { describe, expect, it, vi } from "vitest";
import { all, one, openMemory, run } from "@/server/db";
import { upsertUser } from "@/server/auth/sessions";
import { APPROVAL_TTL_MS, askApproval, decide, decisionUrl, linkValid, recentlyDeclined, takeApproval } from "@/server/approvals";
import { handleUpdate } from "@/server/telegram-bot";
import { dispatch, type Senders } from "@/server/dispatch";

const NOW = Date.now();
async function setup() {
  const db = await openMemory();
  const [a] = await upsertUser(db, "a@example.com");
  const [b] = await upsertUser(db, "b@example.com");
  await run(db, "UPDATE users SET telegram_chat_id = '111' WHERE id = ?", [a.id]);
  await run(db, "UPDATE users SET telegram_chat_id = '222' WHERE id = ?", [b.id]);
  const ask = () => askApproval(db, a.id, { kind: "fare_check", tripId: "t1", title: "Check fares DOH → LOS?", body: "Costs 0.023 USD₮." }, NOW);
  return { db, a, b, ask };
}
const press = (chat: number, data: string, from = chat) => ({ callback_query: { id: "q", data, from: { id: from }, message: { chat: { id: chat } } } });

describe("Approve / Decline", () => {
  it("asks once and one yes allows exactly one action", async () => {
    const { db, a, ask } = await setup();
    const x = await ask();
    expect((await ask()).id).toBe(x.id);
    expect(await takeApproval(db, a.id, "fare_check", "t1")).toBeNull(); // not answered yet
    expect((await decide(db, a.id, x.id, "approve", "app")).state).toBe("approved");
    expect(await takeApproval(db, a.id, "booking", "t1")).toBeNull(); // another action
    expect(await takeApproval(db, a.id, "fare_check", "t2")).toBeNull(); // another trip
    const both = await Promise.all([takeApproval(db, a.id, "fare_check", "t1"), takeApproval(db, a.id, "fare_check", "t1")]);
    expect(both.filter(Boolean)).toHaveLength(1);
  });

  it("the first answer counts, and every answer is logged", async () => {
    const { db, a, ask } = await setup();
    const x = await ask();
    expect((await decide(db, a.id, x.id, "decline", "email")).state).toBe("declined");
    expect((await decide(db, a.id, x.id, "approve", "telegram")).state).toBe("already");
    expect(await takeApproval(db, a.id, "fare_check", "t1")).toBeNull();
    expect(await recentlyDeclined(db, a.id, "fare_check", "t1")).toBe(true);
    expect((await all<{ title: string }>(db, "SELECT title FROM activity")).map((r) => r.title)).toContain("Declined in email");
  });

  it("runs out after 30 minutes, also when already approved", async () => {
    const { db, a, ask } = await setup();
    const x = await ask();
    const late = NOW + APPROVAL_TTL_MS + 1;
    expect((await decide(db, a.id, x.id, "approve", "app", late)).state).toBe("expired");
    await decide(db, a.id, x.id, "approve", "app", NOW);
    expect(await takeApproval(db, a.id, "fare_check", "t1", late)).toBeNull();
  });

  it("Telegram: only the linked chat can answer, and only its own questions", async () => {
    const { db, b, ask } = await setup();
    const x = await ask();
    const send = vi.fn(async () => ({ ok: true, status: 200 }));
    expect(await handleUpdate(db, press(999, `ap:${x.id}:y`), send)).toBe("ignored-unknown-chat");
    expect(await handleUpdate(db, press(222, `ap:${x.id}:y`), send)).toBe("approval-unknown"); // b's chat
    expect(await handleUpdate(db, press(111, `ap:${x.id}:y`, 555), send)).toBe("ignored-unknown-chat"); // someone else pressing
    expect((await decide(db, b.id, x.id, "approve", "app")).state).toBe("unknown");
    expect(await handleUpdate(db, press(111, `ap:${x.id}:n`), send)).toBe("approval-declined");
  });

  it("email links are signed: no change of answer, time or question", () => {
    const u = new URL(decisionUrl("https://x.test", { id: "ap_1", expires_at: new Date(NOW + 1000).toISOString() }, "decline"));
    const [id, d, e, s] = ["id", "d", "e", "s"].map((k) => u.searchParams.get(k)!);
    expect(linkValid(id, d, e, s, NOW)).toBe(true);
    expect(linkValid(id, "approve", e, s, NOW)).toBe(false);
    expect(linkValid("ap_2", d, e, s, NOW)).toBe(false);
    expect(linkValid(id, d, String(Number(e) + 9999), s, NOW)).toBe(false);
    expect(linkValid(id, d, e, s, NOW + 2000)).toBe(false);
  });

  it("alerts carry the buttons; Agent Vault's own approvals only get a link there", async () => {
    const { db, a, ask } = await setup();
    const x = await ask();
    const { noticeStmts } = await import("@/server/notify");
    await db.batch(noticeStmts(a.id, { kind: "approval_needed", title: "Approve in AV", body: "B", link: "https://app.agentvault.io/dashboard" }), "write");
    const tg: { t: string; b: string }[] = [], mails: string[] = [];
    const s: Senders = { telegram: async (_c, html, o) => (tg.push({ t: html, b: JSON.stringify(o.buttons) }), { ok: true, status: 200 }), email: async (m) => (mails.push(m.html), { ok: true, id: "1" }), sleep: async () => {} };
    await dispatch(db, { userId: a.id, senders: s });
    const mine = tg.find((m) => m.t.includes("Check fares"))!, av = tg.find((m) => m.t.includes("Approve in AV"))!;
    expect(mine.b).toContain(`ap:${x.id}:y`);
    expect(mine.b).toContain(`ap:${x.id}:n`);
    expect(av.b).toContain("Open approval in Agent Vault");
    expect(av.b).toContain("https://app.agentvault.io/dashboard/activity");
    expect(av.b).not.toContain("ap:");
    expect(av.t).toContain("Only Agent Vault can approve this");
    expect(mails.join("")).toContain(`/decide?id=${x.id}&amp;d=approve`);
    expect(await one(db, "SELECT id FROM notifications WHERE payload LIKE '%&s=%'")).toBeNull(); // no signed link is stored
  });
});
