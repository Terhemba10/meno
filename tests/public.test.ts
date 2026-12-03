import { describe, expect, it } from "vitest";
import fs from "node:fs";
import nextConfig from "../next.config";
import { FILES, PAGES, llmsText, publicInfo } from "@/lib/about";

describe("public information", () => {
  it("states purpose, primary action and an exact price", () => {
    const t = llmsText();
    expect(t).toContain("0.023 USD₮");
    expect(t).toContain("## Primary action");
    expect(publicInfo().pricing.length).toBeGreaterThan(3);
  });
  it("every listed page and file exists in the app", () => {
    for (const p of [...PAGES, ...FILES]) {
      const f = p.slice(1);
      const found = [`src/app/${f}/route.ts`, `src/app/(legal)/${f}/page.tsx`, `src/app/(auth)/${f}/page.tsx`, `src/app/${f}/route.ts`, `src/app/${f.replace(/\.(xml|txt)$/, "")}.ts`].some((x) => fs.existsSync(x));
      expect(found, p).toBe(true);
    }
  });
  it("shows no account data, keys or email addresses", () => {
    const all = llmsText() + JSON.stringify(publicInfo());
    expect(all).not.toMatch(/@gmail|AUTH_SECRET|CRON_SECRET|PRIVATE_KEY|Telegram chat/i);
  });
  it("a signed-out visitor at / gets the public page; a signed-in one doesn't", async () => {
    const r = (await nextConfig.rewrites!()) as { beforeFiles: { source: string; destination: string; missing: { key: string }[] }[] };
    expect(r.beforeFiles).toEqual([{ source: "/", missing: [{ type: "cookie", key: "meno_session" }], destination: "/about" }]);
  });
});
