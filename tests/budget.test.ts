// A trip's budget is in the trip's currency, fares are in USD: they are compared and charted in one currency.
import { describe, expect, it } from "vitest";
import { openMemory, run } from "@/server/db";
import { budgetInUsd, tripBudgetsUsd, verdictUsd } from "@/server/budget";

const rates = { USD: 1, QAR: 3.64, NGN: 1540 };
const abvDoh = { id: "t_ngn", min_price: 600_000, max_price: 800_000, currency: "NGN" };
const usdTrip = { id: "t_usd", min_price: 850, max_price: 1200, currency: "USD" };

describe("budget in USD", () => {
  it("converts an NGN budget to USD with the rate", () => {
    expect(budgetInUsd(abvDoh, rates)).toEqual({ min: 389.61, max: 519.48 });
  });
  it("leaves a USD budget alone", () => {
    expect(budgetInUsd(usdTrip, null)).toEqual({ min: 850, max: 1200 });
  });
  it("never guesses: no rate for the currency means no budget", () => {
    expect(budgetInUsd(abvDoh, null)).toBeNull();
    expect(budgetInUsd(abvDoh, { USD: 1, QAR: 3.64 })).toBeNull();
  });
});

describe("a USD fare against an NGN budget", () => {
  const b = budgetInUsd(abvDoh, rates)!;
  it("$1,981 is over the 800,000 NGN max, not a great deal (it was compared as 1,981 vs 600,000)", () => {
    expect(verdictUsd(1981, b)).toBe("over-budget");
    expect(1981 <= abvDoh.min_price).toBe(true); // the old, unconverted comparison called it a deal
  });
  it("a fare inside the converted range is bookable; at or under the converted minimum is a great deal", () => {
    expect(verdictUsd(450, b)).toBe("bookable");
    expect(verdictUsd(389.61, b)).toBe("great-deal");
    expect(verdictUsd(519.48, b)).toBe("bookable");
    expect(verdictUsd(519.49, b)).toBe("over-budget");
  });
  it("the chart lines come out in USD, on the same scale as the fares", () => {
    expect(b.max).toBeLessThan(1000);
    expect(b.max).toBeGreaterThan(b.min);
  });
});

describe("budgets for a list of trips", () => {
  it("uses the cached live rates, converts only non-USD trips and returns null when a currency has no rate", async () => {
    const db = await openMemory();
    await run(db, "INSERT INTO app_kv (key, value, updated_at) VALUES ('fx:USD', ?, ?)", [JSON.stringify(rates), new Date().toISOString()]);
    const out = await tripBudgetsUsd(db, [abvDoh, usdTrip, { id: "t_x", min_price: 10, max_price: 20, currency: "XXX" }]);
    expect(out.t_ngn).toEqual({ min: 389.61, max: 519.48 });
    expect(out.t_usd).toEqual({ min: 850, max: 1200 });
    expect(out.t_x).toBeNull();
  });
  it("USD-only trips need no rates at all", async () => {
    const db = await openMemory(); // nothing cached: asking for rates would fail
    expect((await tripBudgetsUsd(db, [usdTrip])).t_usd).toEqual({ min: 850, max: 1200 });
  });
});
