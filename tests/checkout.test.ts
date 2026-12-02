import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { all, one, openMemory, run } from "@/server/db";
import { upsertUser, type UserRow } from "@/server/auth/sessions";
import { approvalById, decide } from "@/server/approvals";
import { carryOut } from "@/server/agent/carry-out";
import { cancelCheckout, dealBusy, flightSearchLink, requestCheckout, safeLink, saveReference, validateCheckout } from "@/server/agent/checkout";
import { ALLOWED_TOOLS } from "@/server/agent/agentvault";

const DEAL = { kind: "flight", title: "QR 1407 DOH → LOS", expectedUsd: 959, url: "https://www.qatarairways.com/x" };
async function setup(max: number | null = 1000) {
  const db = await openMemory();
  const [u] = await upsertUser(db, "a@example.com");
  await run(db, "UPDATE users SET max_booking_usd = ? WHERE id = ?", [max, u.id]);
  const user = (await one<UserRow>(db, "SELECT * FROM users WHERE id = ?", [u.id]))!;
  const row = () => one<{ id: string; stage: string; reference: string | null }>(db, "SELECT * FROM checkouts ORDER BY created_at DESC LIMIT 1");
  const ask = async () => (await one<{ id: string }>(db, "SELECT id FROM action_approvals ORDER BY created_at DESC LIMIT 1"))!;
  const yes = async () => {
    expect((await decide(db, u.id, (await ask()).id, "approve", "telegram")).state).toBe("approved");
    return carryOut(db, (await approvalById(db, (await ask()).id))!);
  };
  return { db, user, row, ask, yes };
}

describe("no website automation", () => {
  it("Meno can call only four Agent Vault actions, none of them a browser action", () => {
    expect(ALLOWED_TOOLS).toEqual(["get_token_catalog", "pay_request", "get_pending_result", "close_session"]);
  });
  it("the code has no Booking.com address to open and no browser actions", () => {
    const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(d + "/" + e.name) : [d + "/" + e.name]));
    for (const f of walk("src").filter((x) => /\.tsx?$/.test(x))) {
      const s = fs.readFileSync(f, "utf8");
      expect(s.includes('"https://www.booking.com') || s.includes('"https://account.booking.com'), f).toBe(false);
      for (const tool of ["fill_login", "fill_checkout", "open_page", "request_challenge_handoff"]) expect(s.includes('"' + tool + '"'), f + " " + tool).toBe(false);
    }
  });
});

describe("Book this: the user books it themselves", () => {
  it("asks first; the link opens up only after Approve", async () => {
    const { db, user, row, yes } = await setup();
    expect((await requestCheckout(db, user, DEAL)).ok).toBe(true);
    expect((await row())!.stage).toBe("asked");
    expect((await all(db, "SELECT id FROM notifications WHERE title LIKE 'Book QR 1407%'")).length).toBeGreaterThan(0);
    expect(await yes()).toMatch(/book it yourself/);
    expect((await row())!.stage).toBe("open");
    expect(await one(db, "SELECT id FROM activity WHERE title = 'Your booking page is ready'")).toBeTruthy();
  });
  it("decline opens nothing, and one yes works once", async () => {
    const a = await setup();
    await requestCheckout(a.db, a.user, DEAL);
    await decide(a.db, a.user.id, (await a.ask()).id, "decline", "email");
    expect((await a.row())!.stage).toBe("declined");
    expect(await dealBusy(a.db, a.user.id, DEAL.title)).toBe(true);
    const b = await setup();
    await requestCheckout(b.db, b.user, DEAL);
    await b.yes();
    expect(await carryOut(b.db, (await approvalById(b.db, (await b.ask()).id))!)).toMatch(/already used/);
  });
  it("above the max booking price: not asked; lowered after asking: stopped", async () => {
    const a = await setup(900);
    expect((await requestCheckout(a.db, a.user, DEAL)).message).toMatch(/above your max/);
    expect(await a.row()).toBeNull();
    const b = await setup(1000);
    await requestCheckout(b.db, b.user, DEAL);
    await run(b.db, "UPDATE users SET max_booking_usd = 10");
    expect(await b.yes()).toMatch(/above your max/);
    expect((await b.row())!.stage).toBe("stopped");
  });
  it("one open deal at a time, also with two clicks; an unanswered one closes by itself", async () => {
    const { db, user } = await setup();
    const rs = await Promise.all([requestCheckout(db, user, DEAL), requestCheckout(db, user, DEAL)]);
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    await run(db, "UPDATE checkouts SET created_at = '2026-01-01T00:00:00.000Z'");
    expect(await dealBusy(db, user.id, DEAL.title)).toBe(false);
    expect((await requestCheckout(db, user, DEAL)).ok).toBe(true);
  });
  it("only safe links", () => {
    for (const u of ["http://x.com", "javascript:alert(1)", "https://localhost/x", "https://10.0.0.1/", "https://a:b@x.com", "https://x.com:8443/", "nope", ""]) expect(safeLink(u), u).toBeNull();
    expect(validateCheckout({ max_booking_usd: null } as never, DEAL)).toBeNull();
    expect(safeLink(flightSearchLink("DOH", "LOS", "2026-12-20"))).toContain("https://www.google.com/travel/flights");
  });
  it("reference: only the owner's open deal, never a card number", async () => {
    const { db, user, row, yes } = await setup();
    await requestCheckout(db, user, DEAL);
    const id = (await row())!.id;
    expect(await saveReference(db, user.id, id, "ABC123")).toBe(false);
    await yes();
    expect(await saveReference(db, user.id, id, "4111111111111111")).toBe(false);
    expect(await saveReference(db, "other", id, "ABC123")).toBe(false);
    expect(await saveReference(db, user.id, id, "abc123")).toBe(true);
    expect((await row())!).toMatchObject({ stage: "booked", reference: "ABC123" });
  });
  it("close: only your own", async () => {
    const { db, user, row } = await setup();
    await requestCheckout(db, user, DEAL);
    const id = (await row())!.id;
    expect(await cancelCheckout(db, "other", id)).toBe(false);
    expect(await cancelCheckout(db, user.id, id)).toBe(true);
    expect(await one(db, "SELECT id FROM action_approvals WHERE status = 'pending'")).toBeNull();
  });
});
