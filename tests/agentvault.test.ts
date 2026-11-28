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
