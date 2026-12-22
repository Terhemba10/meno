import "server-only";
import type { DB } from "./db";
import { liveRates } from "./agent/fx";
import { classify, convert, type Classification, type Rates } from "./agent/rules";

/**
 * A trip's budget is in the trip's own currency (say NGN), but every saved fare total is in USD.
 * Anything that compares or draws the two together must convert first. This is the one place that does.
 */
export type Budget = { min: number; max: number };
type TripBudget = { min_price: number; max_price: number; currency: string };

/** The trip's budget in USD, or null when there is no rate for its currency (never a guess). */
export function budgetInUsd(t: TripBudget, rates: Rates | null): Budget | null {
  if (t.currency === "USD") return { min: t.min_price, max: t.max_price };
  if (!rates) return null;
  try {
    return { min: convert(t.min_price, t.currency, "USD", rates), max: convert(t.max_price, t.currency, "USD", rates) };
  } catch {
    return null;
  }
}

/** Budgets in USD for a list of trips, keyed by trip id. Fetches rates only when a trip is not in USD. */
export async function tripBudgetsUsd(db: DB, trips: (TripBudget & { id: string })[], rates?: Rates): Promise<Record<string, Budget | null>> {
  const r = rates ?? (trips.some((t) => t.currency !== "USD") ? await liveRates(db).then((x) => x.rates).catch(() => null) : null);
  return Object.fromEntries(trips.map((t) => [t.id, budgetInUsd(t, r)]));
}

/** Where a USD fare sits against a USD budget: over-budget, great-deal (at or under the minimum) or bookable. */
export const verdictUsd = (bestUsd: number, b: Budget): Classification => classify(bestUsd, { minPrice: b.min, maxPrice: b.max });
