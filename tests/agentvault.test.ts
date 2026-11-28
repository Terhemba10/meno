import { describe, expect, it } from "vitest";
import { accessUrlFrom } from "@/server/agent/av-oauth";
import { parseStatusLine } from "@/server/agent/agentvault";

// the exact answer Agent Vault's get_token_catalog gave a freshly signed-in Meno connection (28 Nov 2026)
const REAL = `status=error code=access_not_chosen
Choose what this app may use in Agent Vault before it can act: open the connection's page in the dashboard. https://app.agentvault.io/dashboard/connected-apps?connection=ph75gfv8y2a977hc8m9sqr4sr58k3489`;

describe("Agent Vault connection", () => {
  it("finds the connection's own 'choose access' page (not the dashboard home)", () => {
    expect(accessUrlFrom(REAL)).toBe("https://app.agentvault.io/dashboard/connected-apps?connection=ph75gfv8y2a977hc8m9sqr4sr58k3489");
    expect(accessUrlFrom("status=ok")).toBeUndefined();
    expect(accessUrlFrom("https://evil.example/dashboard/connected-apps?connection=x")).toBeUndefined();
  });
  it("reads Agent Vault status lines", () => {
    expect(parseStatusLine(REAL)).toMatchObject({ status: "error", code: "access_not_chosen" });
    expect(parseStatusLine("status=pending waiting_on_owner=true wait=w_4fec reason=over_threshold")).toMatchObject({ status: "pending", wait: "w_4fec", reason: "over_threshold" });
  });
});

import { extractJson } from "@/server/agent/agentvault";
import { isBookingCom } from "@/server/agent/av-oauth";

describe("Agent Vault answers", () => {
  // the real layout: a status line, the JSON catalog, then more guidance text (token values replaced)
  const answer = `status=ok
{"userId":"u","connection":{"auth":"oauth"},"cards":[{"anySite":true,"brand":"Visa","cvv":"<t>","last4":"0000","nickname":"Default agent card","number":"<t>"}],"logins":[{"label":"booking","website":"www.booking.com","tokens":{"email":"<t>","password":"<t>"}}],"wallets":[{"card":"<w>","network":"celo","tokens":["USDT"]}],"note":"say \\"hi\\" {not json}"}
Before the final pay click, read the card's limits in the dashboard. {braces in prose}`;
  it("extracts the catalog JSON between the status line and trailing text", () => {
    const j = extractJson(answer) as { cards: { brand: string }[]; logins: { label: string }[]; wallets: unknown[] };
    expect(j.cards[0].brand).toBe("Visa");
    expect(j.logins[0].label).toBe("booking");
    expect(j.wallets).toHaveLength(1);
    expect(extractJson("status=error code=x")).toBeNull();
  });
  it("matches booking.com however Agent Vault writes it", () => {
    for (const s of ["booking.com", "www.booking.com", "https://account.booking.com/sign-in", "secure.booking.com"]) expect(isBookingCom(s)).toBe(true);
    for (const s of ["notbooking.com", "booking.com.evil.io", null]) expect(isBookingCom(s)).toBe(false);
  });
});

import { parsePayAnswer } from "@/server/agent/agentvault";

describe("pay_request answers (money counts as paid only with a Celo tx hash)", () => {
  const TX = "0xe0ba869ef59f468d15cd3f9e192899195c8cb0a9bfa23e972abf364225fa0e1c";
  it("pending: keeps the wait id and idempotency key, never 'paid'", () => {
    const r = parsePayAnswer("status=pending waiting_on_owner=true wait=w_9 reason=new_seller idempotency_key=k_42\nApprove it in Agent Vault.");
    expect(r.outcome).toBe("pending");
    expect(r.pending).toMatchObject({ wait: "w_9", idempotencyKey: "k_42", waitingOnOwner: true, reason: "new_seller" });
    expect(r.txHash).toBeNull();
  });
  it("paid: explicit tx hash and the reported amount", () => {
    const r = parsePayAnswer(`status=ok\n{"status":200,"amount":"0.023","token":"USDT","txHash":"${TX}","body":{"data":[]}}`);
    expect(r).toMatchObject({ outcome: "paid", txHash: TX, amount: 0.023, status: 200, body: { data: [] } });
  });
  it("an answer without a tx hash is not shown as paid", () => {
    expect(parsePayAnswer(`status=ok\n{"status":200,"body":{"data":[]}}`)).toMatchObject({ outcome: "unconfirmed", amount: 0, txHash: null });
    expect(parsePayAnswer(`status=ok\n{"txHash":"0xabc"}`).outcome).toBe("unconfirmed"); // not a real hash
  });
  it("refused before payment, declined, expired, unknown", () => {
    expect(parsePayAnswer("status=error code=price_over_max").outcome).toBe("unpaid");
    expect(parsePayAnswer(`status=ok\n{"status":400,"body":{"error":"invalid_request"}}`).outcome).toBe("unpaid");
    expect(parsePayAnswer("status=error code=approval_denied").outcome).toBe("denied");
    expect(parsePayAnswer("status=error code=approval_expired").outcome).toBe("expired");
    const u = parsePayAnswer("status=error code=payment_outcome_unknown idempotency_key=k_7");
    expect(u.outcome).toBe("unknown");
    expect(u.pending?.idempotencyKey).toBe("k_7");
  });
});
