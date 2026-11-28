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
