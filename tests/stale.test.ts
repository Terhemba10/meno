import { describe, expect, it } from "vitest";
import { isOldPage } from "@/lib/stale";

describe("a page opened before an update", () => {
  it("is recognised, and other errors are not", () => {
    const e = new Error('Server Action "40ab" was not found on the server. \nRead more: https://nextjs.org/docs/messages/failed-to-find-server-action');
    expect(isOldPage(e)).toBe(true);
    expect(isOldPage(Object.assign(new Error("x"), { name: "UnrecognizedActionError" }))).toBe(true);
    expect(isOldPage(new Error("Failed to fetch"))).toBe(false);
    expect(isOldPage(null)).toBe(false);
  });
});
