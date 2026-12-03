import "server-only";
import { createHash } from "node:crypto";
import { FLIGHTS_X402_PRICE, FLIGHTS_X402_URL } from "@/lib/celo";
import { localToUtc, type Fare, type Layover } from "./rules";
import type { AgentVault, PayPending } from "./agentvault";

export type FareQuery = { origin: string; destination: string; date: string; adults: number; cabin: string; originTz: string };
export type FareResult = { fares: Fare[]; paid: { amount: number; token: string; txHash: string | null; confirmed?: boolean }; mock: boolean; rawCount: number; raw?: unknown; rawText?: string; replayed?: boolean; source?: "kiwi" };
/** A live search either returns fares, or a payment still open/declined in Agent Vault. A refusal before payment throws (with unpaid: true). */
export type LiveOutcome =
  | { kind: "fares"; result: FareResult }
  | { kind: "pending"; pending: PayPending; rawText?: string }
  | { kind: "denied"; message: string; pending?: PayPending; rawText?: string }
  | { kind: "expired"; message: string; pending?: PayPending; rawText?: string }
  | { kind: "unknown"; message: string; pending?: PayPending; rawText?: string };

/** The exact paid request Meno sends to Buy's flight search (only the fields Buy accepts). */
export const fareRequest = (q: FareQuery) => ({
  url: FLIGHTS_X402_URL,
  method: "POST" as const,
  // Buy's gateway accepts only these fields; "adults" and "cabin" are refused with 400 invalid_request (checked unpaid, 28 Nov)
  body: { origin: q.origin, destination: q.destination, date: q.date },
  maxAmount: (FLIGHTS_X402_PRICE + 0.002).toFixed(3),
});

/**
 * Live: one x402 payment per search via Agent Vault's pay_request (Buy flight search, 0.023 USD₮).
 * With `resume`, collects a payment that came back pending instead (never starts a second one).
 * Money counts as paid only with a Celo transaction hash.
 */
export async function liveSearch(
  av: AgentVault,
  walletHandle: string,
  q: FareQuery,
  key: string,
  opts: { budgetMs?: number; resume?: { wait: string | null; resumeKey: string | null } } = {},
): Promise<LiveOutcome> {
  const req = { ...fareRequest(q), walletHandle, idempotencyKey: key, budgetMs: opts.budgetMs };
  const pay = opts.resume ? await av.payResume({ ...req, ...opts.resume }) : await av.payRequest(req);
  const outcome = pay.outcome ?? (pay.txHash ? "paid" : pay.status >= 400 ? "unpaid" : "unconfirmed");
  if (outcome === "pending") return { kind: "pending", pending: pay.pending!, rawText: pay.rawText };
  if (outcome === "denied" || outcome === "expired" || outcome === "unknown") return { kind: outcome, message: pay.message ?? outcome, pending: pay.pending, rawText: pay.rawText } as LiveOutcome;
  if (outcome === "unpaid") {
    const b = pay.body as AnyObj | null;
    const reason = typeof b === "object" && b ? String(b.reason ?? b.error ?? "") : "";
    // refused before payment (bad request, no transaction): the approved paid call was not used
    throw Object.assign(new Error(pay.message ?? `Fare service answered ${pay.status}${reason ? `: ${reason}` : ""}`), { unpaid: true });
  }
  const fares = normalizeFares(pay.body, q.originTz, q.date);
  const confirmed = outcome === "paid";
  return {
    kind: "fares",
    result: { fares, paid: { amount: confirmed ? pay.amount : FLIGHTS_X402_PRICE, token: pay.token, txHash: pay.txHash, confirmed }, mock: false, rawCount: fares.length, raw: pay.body, rawText: pay.rawText },
  };
}

/* ---------- normaliser: accepts common flight-offer shapes ---------- */
type AnyObj = Record<string, unknown>;
const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(/[^0-9.]/g, "")) : NaN);
const str = (v: unknown) => (typeof v === "string" ? v : v === undefined || v === null ? "" : String(v));

/** "12:50 AM" / "1:45 PM+1" on "2026-12-20" → "2026-12-20T00:50" (local) */
export function clockToLocal(day: string, clock: string): string | null {
  const m = /^\s*(\d{1,2}):(\d{2})\s*([AP]M)\s*(?:\+(\d+))?\s*$/i.exec(clock);
  if (!m || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  let h = Number(m[1]) % 12;
  if (m[3].toUpperCase() === "PM") h += 12;
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + Number(m[4] ?? 0));
  return `${d.toISOString().slice(0, 10)}T${String(h).padStart(2, "0")}:${m[2]}`;
}
/** "26 hr 25 min" / "25 hr" / "45 min" → minutes */
export function durationToMins(s: unknown): number | null {
  if (typeof s !== "string") return null;
  const h = /(\d+)\s*h/i.exec(s), mi = /(\d+)\s*m/i.exec(s);
  return h || mi ? Number(h?.[1] ?? 0) * 60 + Number(mi?.[1] ?? 0) : null;
}

/**
 * Buy's flight search (provider mrscraper), the real shape seen on 28 Nov 2026:
 * { output: { fare: { currency }, flights: { flights: [{ airline, flight_number, departure_time: "12:50 AM",
 *   arrival_time: "7:15 AM+1", duration, stops, price: "$959", segments: [{ origin, destination, date }], booking_url }] } } }
 * The price is the full one-way fare shown for one adult; no layover times are given.
 */
function buyFlights(root: AnyObj, searchDate: string | undefined, originTz: string): Fare[] | null {
  const out = (root.output ?? root) as AnyObj;
  const list = ((out.flights as AnyObj | undefined)?.flights ?? null) as AnyObj[] | null;
  if (!Array.isArray(list)) return null;
  const currency = str(((out.fare as AnyObj | undefined)?.currency) ?? "USD").toUpperCase() || "USD";
  const fares: Fare[] = [];
  list.forEach((x, i) => {
    const segs = (Array.isArray(x.segments) ? x.segments : []) as AnyObj[];
    const day = str(segs[0]?.date) || searchDate || "";
    const departLocal = clockToLocal(day, str(x.departure_time));
    const total = num(x.price);
    if (!departLocal || !Number.isFinite(total)) return;
    // used when the source gives them (Buy's flight search doesn't today)
    const bag = x.bags_price ?? x.baggage_fee, seat = x.seat_fee ?? x.seats_price;
    const bags = bag === undefined || bag === null || bag === "" ? NaN : num(bag), seats = seat === undefined || seat === null || seat === "" ? NaN : num(seat);
    fares.push({
      id: `buy_${i}_${str(x.flight_number).replace(/\s+/g, "")}`,
      airline: str(x.airline),
      flight: str(x.flight_number),
      departLocal,
      departUtc: localToUtc(departLocal, originTz),
      arriveLocal: clockToLocal(day, str(x.arrival_time)),
      stops: Number.isFinite(num(x.stops)) ? num(x.stops) : Math.max(0, segs.length - 1),
      layovers: [],
      durationMins: durationToMins(x.duration),
      base: total,
      bags: Number.isFinite(bags) ? bags : 0,
      fees: 0,
      seats: Number.isFinite(seats) ? seats : 0,
      bagsKnown: Number.isFinite(bags),
      seatsKnown: Number.isFinite(seats),
      legDates: segs.map((g) => str(g.date)).filter(Boolean),
      legAirlines: segs.map((g) => str(g.airline)).filter(Boolean),
      currency,
      bookingUrl: str(x.booking_url) || null,
    });
  });
  return fares;
}

export function normalizeFares(body: unknown, originTz: string, searchDate?: string): Fare[] {
  const root = (typeof body === "string" ? safeJson(body) : body) as AnyObj | unknown[] | null;
  if (root && !Array.isArray(root)) {
    const buy = buyFlights(root, searchDate, originTz);
    if (buy) return buy;
  }
  const list: unknown[] = Array.isArray(root) ? root : ((root as AnyObj)?.data ?? (root as AnyObj)?.offers ?? (root as AnyObj)?.flights ?? (root as AnyObj)?.results ?? []) as unknown[];
  const out: Fare[] = [];
  list.forEach((o, i) => {
    const x = o as AnyObj;
    const price = (x.price ?? {}) as AnyObj;
    const segs = (((x.itineraries as AnyObj[] | undefined)?.[0]?.segments ?? x.segments ?? []) as AnyObj[]).filter(Boolean);
    const first = segs[0] ?? x;
    const departRaw = str((first.departure as AnyObj)?.at ?? x.departure_time ?? x.departure ?? x.depart);
    if (!departRaw) return;
    const departLocal = departRaw.slice(0, 16);
    const layovers: Layover[] = [];
    for (let k = 1; k < segs.length; k++) {
      const arr = segs[k - 1].arrival as AnyObj | undefined;
      const dep = segs[k].departure as AnyObj | undefined;
      const a = Date.parse(str(arr?.at)), d = Date.parse(str(dep?.at));
      if (!Number.isFinite(a) || !Number.isFinite(d)) continue;
      const arrHour = new Date(a).getUTCHours();
      layovers.push({ mins: Math.round((d - a) / 60000), airportChange: str(arr?.iataCode) !== str(dep?.iataCode), overnight: arrHour >= 22 || arrHour <= 5 || d - a > 8 * 3600_000 });
    }
    const total = num(price.grandTotal ?? price.total ?? x.total_price ?? x.price);
    const base = num(price.base ?? x.base_price ?? total);
    const fees = Number.isFinite(total) && Number.isFinite(base) ? Math.max(0, total - base) : 0;
    const bags = num((x as AnyObj).bags_price ?? 0) || 0;
    const seats = num((x as AnyObj).seats_price ?? 0) || 0;
    if (!Number.isFinite(base)) return;
    out.push({
      id: str(x.id) || `fare_${i}`,
      airline: str(x.airline ?? (first as AnyObj).carrierName ?? (first as AnyObj).carrierCode ?? (x.validatingAirlineCodes as string[] | undefined)?.[0]),
      flight: str(x.flight_number ?? `${str((first as AnyObj).carrierCode)}${str((first as AnyObj).number)}`),
      departLocal,
      departUtc: /[zZ]|[+-]\d\d:?\d\d$/.test(departRaw) ? new Date(departRaw).toISOString() : localToUtc(departLocal, originTz),
      arriveLocal: str(((segs[segs.length - 1] ?? x).arrival as AnyObj)?.at ?? x.arrival_time).slice(0, 16) || null,
      stops: Math.max(0, segs.length ? segs.length - 1 : num(x.stops) || 0),
      layovers,
      base,
      bags,
      fees,
      seats,
      bagsKnown: (x as AnyObj).bags_price !== undefined,
      seatsKnown: (x as AnyObj).seats_price !== undefined,
      currency: str(price.currency ?? x.currency ?? "USD").toUpperCase(),
    });
  });
  return out;
}
const safeJson = (s: string) => {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};

/* ---------- MOCK: recorded-style fares, deterministic per route + date ---------- */
const AIRLINES = [
  ["Qatar Airways", "QR"],
  ["Emirates", "EK"],
  ["Ethiopian", "ET"],
  ["Turkish Airlines", "TK"],
  ["EgyptAir", "MS"],
  ["British Airways", "BA"],
] as const;

/**
 * MOCK fare search: deterministic fares around the trip's budget, including fares that break a rule
 * (daytime departure, long layover, overnight airport change) so the rules are visibly exercised.
 * No payment is made. Prices are in USD.
 */
export function mockSearch(q: FareQuery, budget: { min: number; max: number }): FareResult {
  const seed = createHash("sha256").update(`${q.origin}-${q.destination}-${q.date}`).digest();
  const r = (i: number) => seed[i % seed.length] / 255;
  const mid = (budget.min + budget.max) / 2;
  const mk = (i: number, hhmm: string, stops: number, lay: Layover[], priceFactor: number, bags = 0): Fare => {
    const [name, code] = AIRLINES[Math.floor(r(i) * AIRLINES.length)];
    const departLocal = `${q.date}T${hhmm}`;
    const base = Math.round(mid * priceFactor * (0.9 + r(i + 7) * 0.2));
    return {
      id: `mock_${q.date}_${i}`,
      airline: name,
      flight: `${code}${100 + Math.floor(r(i + 3) * 899)}`,
      departLocal,
      departUtc: localToUtc(departLocal, q.originTz),
      stops,
      layovers: lay,
      base,
      bags,
      fees: Math.round(base * 0.07),
      currency: "USD",
    };
  };
  const fares = [
    mk(0, "23:40", 0, [], 0.95),
    mk(1, "06:30", 1, [{ mins: 330, airportChange: false, overnight: false }], 0.7, 90), // daytime: breaks night window
    mk(2, "21:50", 1, [{ mins: 545, airportChange: false, overnight: true }], 0.78), // 9h05 layover
    mk(3, "20:15", 1, [{ mins: 210, airportChange: false, overnight: false }], 1.0),
    mk(4, "22:30", 1, [{ mins: 300, airportChange: true, overnight: true }], 0.74), // overnight airport change
  ];
  return { fares, paid: { amount: FLIGHTS_X402_PRICE, token: "USDT", txHash: null }, mock: true, rawCount: fares.length };
}

/** Which date of the trip's range to search on this run (rotates, one paid search per run). */
export function nextSearchDate(dateFrom: string, dateTo: string, lastDates: string[], today = new Date().toISOString().slice(0, 10)): string {
  const days: string[] = [];
  for (let d = new Date(dateFrom + "T00:00:00Z"); d.toISOString().slice(0, 10) <= dateTo; d.setUTCDate(d.getUTCDate() + 1)) {
    const s = d.toISOString().slice(0, 10);
    if (s >= today) days.push(s);
  }
  if (!days.length) return dateTo;
  const unseen = days.find((d) => !lastDates.includes(d));
  if (unseen) return unseen;
  const counts = days.map((d) => [d, lastDates.lastIndexOf(d)] as const).sort((a, b) => a[1] - b[1]);
  return counts[0][0];
}
