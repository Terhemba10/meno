import { describe, expect, it } from "vitest";
import { plainError } from "@/lib/plain-error";

describe("errors people see", () => {
  it("never shows raw answers", () => {
    for (const raw of ['Streamable HTTP error: Error POSTing to endpoint: {"error":"invalid_token"}', "pay_request: status=error code=limit_reached session=s_1", "SQLITE_CONSTRAINT: SQLite error", "TypeError: x is not a function\n at foo.ts:12", "Fare service answered 400", "fetch failed", ""])
      expect(plainError(new Error(raw))).not.toMatch(/[{}]|status=|SQL|TypeError|fetch failed|\d{3}/);
  });
  it("keeps Meno's own clear messages", () => {
    expect(plainError(new Error("No Booking.com login in Agent Vault."))).toBe("No Booking.com login in Agent Vault.");
  });
});
