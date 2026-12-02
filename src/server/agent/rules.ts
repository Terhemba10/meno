/**
 * Meno's decision rules. Pure functions, no I/O, fully unit-tested.
 * The LLM never decides these: every tool calls into this file.
 */

export type Layover = { mins: number; airportChange: boolean; overnight: boolean };
export type Fare = {
  id: string;
  airline: string;
  flight: string;
  /** departure in the departure airport's LOCAL time, "YYYY-MM-DDTHH:MM" */
  departLocal: string;
  /** departure as UTC ISO (derived from departLocal + airport time zone) */
  departUtc: string;
  arriveLocal?: string | null;
  stops: number;
  layovers: Layover[];
  /** whole journey in minutes, when the source reports it (Buy's flight search gives no layover times) */
  durationMins?: number | null;
  /** where the fare can be booked, when the source gives it */
  bookingUrl?: string | null;
  base: number;
  bags: number;
  fees: number;
  /** seat fees, when the source lists them */
  seats?: number;
  /** does the source list bag and seat fees at all? If not, the total may grow and Meno says so */
  bagsKnown?: boolean;
  seatsKnown?: boolean;
  /** departure day and airline of every flight in the journey, when known */
  legDates?: string[];
  legAirlines?: string[];
  currency: string;
};

export type TripRules = {
  minPrice: number;
  maxPrice: number;
  currency: string;
  maxStops: number;
  maxLayoverH: number;
  allowOvernightChange: boolean;
  nightFrom: string | null;
  nightTo: string | null;
  dateFrom: string;
  dateTo: string;
};

/** units of `currency` per 1 USD, e.g. { USD: 1, QAR: 3.64, NGN: 1540 } */
export type Rates = Record<string, number>;

export const fareTotal = (f: Pick<Fare, "base" | "bags" | "fees" | "seats">) => round2(f.base + f.bags + f.fees + (f.seats ?? 0));
export const round2 = (n: number) => Math.round(n * 100) / 100;

/** Converts an amount between currencies through USD. Throws if a rate is missing (never guesses). */
export function convert(amount: number, from: string, to: string, rates: Rates): number {
  if (from === to) return round2(amount);
  const rf = rates[from];
  const rt = rates[to];
  if (!rf || !rt) throw new Error(`No exchange rate for ${!rf ? from : to}`);
  return round2((amount / rf) * rt);
}

const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** True when the local departure time is inside the window. A window like 20:00–02:00 runs past midnight. */
export function inNightWindow(departLocal: string, from: string | null, to: string | null): boolean {
  if (!from || !to) return true;
  const t = minutes(departLocal.slice(11, 16));
  const a = minutes(from);
  const b = minutes(to);
  return a <= b ? t >= a && t <= b : t >= a || t <= b;
}

export type Verdict = { valid: boolean; reasons: string[]; totalInTripCurrency: number | null };

/** Checks one fare against every trip rule. Price is checked separately by classify(). */
export function evaluateFare(f: Fare, r: TripRules, rates: Rates): Verdict {
  const reasons: string[] = [];
  const day = f.departLocal.slice(0, 10);
  if (day < r.dateFrom || day > r.dateTo) reasons.push(`Departs ${day}: outside your dates`);
  if (!inNightWindow(f.departLocal, r.nightFrom, r.nightTo)) reasons.push(`Departs ${f.departLocal.slice(11, 16)} local: outside your night window`);
  if (f.stops > r.maxStops) reasons.push(`${f.stops} stops: more than ${r.maxStops}`);
  const longest = Math.max(0, ...f.layovers.map((l) => l.mins));
  if (longest > r.maxLayoverH * 60) reasons.push(`Layover ${Math.floor(longest / 60)}h ${longest % 60}m: over ${r.maxLayoverH}h max`);
  if (!r.allowOvernightChange && f.layovers.some((l) => l.airportChange && l.overnight)) reasons.push("Overnight airport change: not allowed");
  // stops without layover times: only safe when the whole journey is shorter than the max layover
  if (f.stops > 0 && f.layovers.length === 0 && !(f.durationMins != null && f.durationMins <= r.maxLayoverH * 60)) {
    const d = f.durationMins != null ? ` (journey ${Math.floor(f.durationMins / 60)}h ${f.durationMins % 60}m)` : "";
    reasons.push(`Layover time not reported${d}: can't confirm it's under ${r.maxLayoverH}h`);
  }
  let total: number | null = null;
  try {
    total = convert(fareTotal(f), f.currency, r.currency, rates);
  } catch (e) {
    reasons.push((e as Error).message);
  }
  return { valid: reasons.length === 0, reasons, totalInTripCurrency: total };
}

export type Classification = "over-budget" | "great-deal" | "bookable";

/** Above max = ignore; at or below min = great deal (still bookable); in between = bookable. */
export function classify(total: number, r: Pick<TripRules, "minPrice" | "maxPrice">): Classification {
  if (total > r.maxPrice) return "over-budget";
  if (total <= r.minPrice) return "great-deal";
  return "bookable";
}

export type FarePick = {
  fare: Fare;
  total: number;
  classification: Classification;
  verdicts: { fare: Fare; verdict: Verdict }[];
};

/**
 * The cheapest VALID fare by TOTAL price (base + bags + fees + seats) in the trip currency.
 * A cheaper fare that breaks any rule is never chosen. Returns null when no fare is valid.
 */
export function pickCheapest(fares: Fare[], r: TripRules, rates: Rates): FarePick | null {
  const verdicts = fares.map((fare) => ({ fare, verdict: evaluateFare(fare, r, rates) }));
  const valid = verdicts.filter((v) => v.verdict.valid && v.verdict.totalInTripCurrency !== null);
  if (!valid.length) return null;
  valid.sort((a, b) => a.verdict.totalInTripCurrency! - b.verdict.totalInTripCurrency! || a.fare.departLocal.localeCompare(b.fare.departLocal));
  const best = valid[0];
  const total = best.verdict.totalInTripCurrency!;
  return { fare: best.fare, total, classification: classify(total, r), verdicts };
}

/** Passenger name check against the Self-verified name (case, accents, order and extra spaces ignored). */
export function namesMatch(passenger: string, verified: string): boolean {
  const norm = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toUpperCase()
      .replace(/[^A-Z ]/g, " ")
      .split(/\s+/)
      .filter(Boolean)
      .sort()
      .join(" ");
  const a = norm(passenger);
  const b = norm(verified);
  return a.length > 0 && a === b;
}

/** Daily x402 cap: is there room for one more paid check? */
export function capAllows(spentToday: number, price: number, cap: number) {
  return round2((spentToday + price) * 1000) / 1000 <= cap + 1e-9;
}

/** Converts a local "YYYY-MM-DDTHH:MM" in an IANA zone to a UTC ISO string. */
export function localToUtc(local: string, timeZone: string): string {
  const [d, t] = local.split("T");
  const [y, mo, da] = d.split("-").map(Number);
  const [h, mi] = (t ?? "00:00").split(":").map(Number);
  let guess = Date.UTC(y, mo - 1, da, h, mi);
  // two passes handle DST edges
  for (let i = 0; i < 2; i++) {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
        .formatToParts(new Date(guess))
        .map((p) => [p.type, p.value]),
    );
    const asLocal = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
    guess += Date.UTC(y, mo - 1, da, h, mi) - asLocal;
  }
  return new Date(guess).toISOString();
}
