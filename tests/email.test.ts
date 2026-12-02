import { afterEach, describe, expect, it } from "vitest";
import { alertEmail, codeEmail, summaryEmail } from "@/server/email";

const all = () => [
  codeEmail("123456").html,
  alertEmail({ title: "T", body: "B", link: null, at: "2026-12-02T10:00:00Z", timeZone: "UTC", important: true }).html,
  summaryEmail({ items: [], timeZone: "UTC", appUrl: "https://x.test" }).html,
];
describe("email logo", () => {
  afterEach(() => void delete process.env.APP_URL);
  it("every email has the hosted PNG logo once, never from localhost", () => {
    for (const url of ["http://localhost:3000", "", "https://meno-sand.vercel.app"]) {
      process.env.APP_URL = url;
      for (const html of all()) {
        expect(html.match(/<img /g)).toHaveLength(1);
        expect(html).toContain('src="https://meno-sand.vercel.app/meno-logo.png" width="32" height="32" alt="Meno"');
      }
    }
  });
});
