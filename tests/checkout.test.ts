import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { all, one, openMemory, run } from "@/server/db";
import { upsertUser, type UserRow } from "@/server/auth/sessions";
import { decide } from "@/server/approvals";
import { carryOut } from "@/server/agent/carry-out";
import { advance, cancelCheckout, requestCheckout, saveReference, startApproved, validateCheckout, type CheckoutPort, type FillOut } from "@/server/agent/checkout";
import { livePort, parseFill, totalPattern } from "@/server/agent/checkout-port";

const HOTEL = { kind: "hotel", title: "Hotel, 1 night", expectedUsd: 38, url: "https://www.booking.com/hotel/qa/x.html?checkin=2026-12-10&checkout=2026-12-11" };
const FLIGHT = { kind: "flight", title: "QR 1407", expectedUsd: 959, url: "https://www.qatarairways.com/pay" };

/** A pretend Agent Vault browser. Nothing real is called. */
function fake(o: { fills?: FillOut[]; pending?: (FillOut | { kind: "waiting" })[]; buttons?: string[]; total?: boolean; confirmed?: boolean; code?: boolean; clickDies?: boolean } = {}) {
  const log: string[] = [];
  const fills = o.fills ?? [], pend = o.pending ?? [];
  let onForm = false, nextDone = false, k = 0;
  const p: CheckoutPort = {
    signIn: async () => ({ session: "s1", ok: !o.code, wait: o.code ? "w0" : undefined }),
    signInStatus: async () => "signed-in",
    open: async () => "s1",
    visible: async (_s, sel) => {
      if (sel.includes("Next: Final")) return onForm && !nextDone ? 1 : 0;
      if (sel.startsWith("button:has-text")) return (o.buttons ?? ["Complete booking"]).some((b) => sel.includes(`"${b}"`)) ? 1 : 0;
      return 1;
    },
    press: async () => true,
    click: async (_s, sel) => {
      log.push("click " + sel);
      if (sel.includes("js-reservation")) onForm = true;
      else if (sel.includes("Next: Final")) nextDone = true;
      else if (o.clickDies) throw new Error("lost");
      return true;
    },
    fill: async (_s, f, amount) => {
      log.push(amount ? "card " + amount : "details");
      return fills[k++] ?? { kind: "ok", total: null };
    },
    pending: async () => pend.shift() ?? { kind: "waiting" },
    showsTotal: async () => o.total ?? true,
    challenge: async () => null,
    confirmed: async () => o.confirmed ?? false,
    close: async () => void log.push("close"),
    pause: async () => {},
  };
  const finals = () => log.filter((l) => /Complete|Book now|Pay now|Confirm and pay/.test(l)).length;
  return { p, log, finals };
}
async function setup(max: number | null = 1000) {
  const db = await openMemory();
  const [u] = await upsertUser(db, "a@example.com");
  await run(db, "UPDATE users SET max_booking_usd = ?, av_access_token_enc = 'x' WHERE id = ?", [max, u.id]);
  const user = (await one<UserRow>(db, "SELECT * FROM users WHERE id = ?", [u.id]))!;
  const row = () => one<{ id: string; stage: string; detail: string; reference: string | null }>(db, "SELECT * FROM checkouts ORDER BY created_at DESC LIMIT 1");
  const go = async (c: typeof HOTEL) => {
    const r = await requestCheckout(db, user, c);
    expect(r.ok, r.message).toBe(true);
    const id = (await row())!.id;
    expect(await startApproved(db, id, user.id)).toBe(true);
    return id;
  };
  return { db, user, row, go };
}
beforeEach(() => { process.env.LIVE_AGENTVAULT_FILLS = "1"; });
afterEach(() => { delete process.env.LIVE_AGENTVAULT_FILLS; });

describe("asking", () => {
  it("switched off: nothing is asked, and the live port refuses to act", async () => {
    delete process.env.LIVE_AGENTVAULT_FILLS;
    const { db, user, row } = await setup();
    expect((await requestCheckout(db, user, HOTEL)).ok).toBe(false);
    expect(await row()).toBeNull();
    for (const f of [() => livePort("t").open("https://x.com"), () => livePort("t").click("s", "x"), () => livePort("t").fill("s", []), () => livePort("t").signIn()]) await expect(f()).rejects.toThrow(/switched off/);
  });
  it("asks on Telegram and email, and books nothing before the yes", async () => {
    const { db, user, row } = await setup();
    await requestCheckout(db, user, HOTEL);
    expect((await row())!.stage).toBe("asked");
    const f = fake();
    await advance(db, f.p, (await row())!.id);
    expect(f.log).toEqual([]);
    expect((await all(db, "SELECT id FROM action_approvals WHERE kind = 'checkout' AND status = 'pending'")).length).toBe(1);
  });
  it("above the max booking price, or no max set: refused", async () => {
    const { db, user, row } = await setup(900);
    expect((await requestCheckout(db, user, FLIGHT)).message).toMatch(/above your max/);
    expect(validateCheckout({ max_booking_usd: null } as never, HOTEL)).toMatch(/Set your max/);
    expect(await row()).toBeNull();
  });
  it("only safe links", () => {
    const u = { max_booking_usd: 1000 } as never;
    for (const url of ["http://www.booking.com/hotel/x?checkin=1&checkout=2", "https://booking.com.evil.io/hotel/x?checkin=1&checkout=2", "https://www.booking.com/hotel/x", "https://localhost/x", "https://127.0.0.1/x", "https://a:b@www.booking.com/hotel/x?checkin=1&checkout=2", "nope"]) expect(validateCheckout(u, { ...HOTEL, url }), url).toBeTruthy();
    expect(validateCheckout(u, HOTEL)).toBeNull();
    expect(validateCheckout(u, FLIGHT)).toBeNull();
    expect(validateCheckout(u, { ...FLIGHT, url: "https://10.0.0.1/x" })).toBeTruthy();
  });
  it("decline closes it, and one open booking at a time", async () => {
    const { db, user, row } = await setup();
    const rs = await Promise.all([requestCheckout(db, user, HOTEL), requestCheckout(db, user, HOTEL)]);
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    const a = (await one<{ id: string }>(db, "SELECT id FROM action_approvals"))!;
    await decide(db, user.id, a.id, "decline", "telegram");
    expect((await row())!.stage).toBe("declined");
  });
  it("switched off after Approve: nothing starts", async () => {
    const { db, user, row } = await setup();
    await requestCheckout(db, user, HOTEL);
    const a = (await one<{ id: string }>(db, "SELECT id FROM action_approvals"))!;
    const r = await decide(db, user.id, a.id, "approve", "app");
    delete process.env.LIVE_AGENTVAULT_FILLS;
    expect(await carryOut(db, (r as never as { approval: never }).approval)).toMatch(/switched off/);
    expect((await row())!.stage).toBe("asked");
  });
});

describe("the checkout", () => {
  it("hotel: details, card, CVV wait, ONE final press, confirmed", async () => {
    const { db, go, row, user } = await setup();
    const id = await go(HOTEL);
    const f = fake({ fills: [{ kind: "ok", total: null }, { kind: "pending", wait: "w1", reason: "cvv_required" }], pending: [{ kind: "waiting" }, { kind: "ok", total: 38 }], confirmed: true });
    expect((await advance(db, f.p, id))!.stage).toBe("waiting");
    expect(f.finals()).toBe(0);
    expect((await advance(db, f.p, id))!.stage).toBe("waiting");
    expect((await advance(db, f.p, id))!.stage).toBe("booked");
    expect(f.finals()).toBe(1);
    expect(f.log).toContain("card 38");
    expect(await saveReference(db, user.id, id, "4111111111111111")).toBe(false);
    expect(await saveReference(db, "someone-else", id, "ABC123")).toBe(false);
    expect(await saveReference(db, user.id, id, "abc123")).toBe(true);
    expect((await row())!.reference).toBe("ABC123");
    expect(await one(db, "SELECT id FROM activity WHERE reference = 'ABC123'")).toBeTruthy();
  });
  it("flight under a raised limit works; a limit refusal is Blocked", async () => {
    const a = await setup();
    const f = fake({ confirmed: true, buttons: ["Pay now"] });
    expect((await advance(a.db, f.p, await a.go(FLIGHT)))!.stage).toBe("booked");
    const b = await setup();
    const g = fake({ fills: [{ kind: "ok", total: null }, { kind: "refused", code: "limit_reached" }] });
    expect((await advance(b.db, g.p, await b.go(FLIGHT)))!.stage).toBe("blocked");
    expect(g.finals()).toBe(0);
  });
  it("new website approval first, then the card", async () => {
    const { db, go } = await setup();
    const id = await go(FLIGHT);
    const f = fake({ fills: [{ kind: "pending", wait: "w", reason: "new_destination" }], pending: [{ kind: "ok", total: null }], confirmed: true });
    expect((await advance(db, f.p, id))!.detail).toBe("site");
    expect((await advance(db, f.p, id))!.stage).toBe("booked");
    expect(f.finals()).toBe(1);
  });
  it.each([
    ["a higher total on the page", { fills: [{ kind: "ok", total: null }, { kind: "ok", total: 60 }] as FillOut[] }],
    ["the approved total isn't on the page", { total: false }],
    ["two final buttons", { buttons: ["Complete booking", "Pay now"] }],
    ["no final button", { buttons: [] }],
    ["declined in Agent Vault", { fills: [{ kind: "ok", total: null }, { kind: "denied" }] as FillOut[] }],
    ["an unclear answer", { fills: [{ kind: "ok", total: null }, { kind: "error", message: "?" }] as FillOut[] }],
  ])("presses nothing: %s", async (_n, o) => {
    const { db, go } = await setup();
    const f = fake(o);
    const c = await advance(db, f.p, await go(HOTEL));
    expect(["stopped", "declined"]).toContain(c!.stage);
    expect(f.finals()).toBe(0);
    expect(f.log).toContain("close");
  });
  it("the connection breaks while pressing: never pressed again", async () => {
    const { db, go } = await setup();
    const id = await go(HOTEL);
    const f = fake({ clickDies: true });
    for (let i = 0; i < 4; i++) expect((await advance(db, f.p, id))!.stage).toBe("placing");
    expect(f.finals()).toBe(1);
    await run(db, "UPDATE checkouts SET updated_at = ? WHERE id = ?", [new Date(Date.now() - 13 * 60_000).toISOString(), id]);
    expect((await advance(db, f.p, id))!.stage).toBe("unknown");
    expect(f.finals()).toBe(1);
  });
  it("many tabs at once: one press", async () => {
    const { db, go } = await setup();
    const id = await go(HOTEL);
    const f = fake();
    await Promise.all(Array.from({ length: 6 }, () => advance(db, f.p, id)));
    expect(f.finals()).toBeLessThanOrEqual(1);
  });
  it("max lowered, paused or cancelled on the way: stops", async () => {
    const a = await setup();
    const id = await a.go(HOTEL);
    await run(a.db, "UPDATE users SET max_booking_usd = 10");
    expect((await advance(a.db, fake().p, id))!.stage).toBe("stopped");
    const b = await setup();
    const id2 = await b.go(HOTEL);
    expect(await cancelCheckout(b.db, null, "someone-else", id2)).toBe(false);
    expect(await cancelCheckout(b.db, null, b.user.id, id2)).toBe(true);
    const f = fake();
    await advance(b.db, f.p, id2);
    expect(f.log).toEqual([]);
  });
});

it("reads Agent Vault's answers; unclear is never a success", () => {
  expect(parseFill("status=pending wait=w1 reason=cvv_required")).toMatchObject({ kind: "pending", wait: "w1" });
  expect(parseFill("status=error code=limit_reached")).toMatchObject({ kind: "refused" });
  expect(parseFill("status=ok")).toMatchObject({ kind: "ok" });
  expect(parseFill("hello").kind).toBe("error");
  expect(parseFill("").kind).toBe("error");
});
it("finds exactly the approved total", () => {
  const m = (usd: number, text: string) => new RegExp(totalPattern(usd)).test(text);
  for (const t of ["Total US$38", "$38.00", "Total: US$ 38"]) expect(m(38, t), t).toBe(true);
  for (const t of ["$138", "$380", "$38.50", "€38", "38", "AU$38", "$38,000"]) expect(m(38, t), t).toBe(false);
  expect(m(1959.5, "US$1,959.50")).toBe(true);
  expect(m(1959.5, "$1959.50")).toBe(true);
});
