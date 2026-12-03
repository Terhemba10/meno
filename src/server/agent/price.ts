import { fareTotal, type Fare } from "./rules";

/**
 * True total price, in plain words. Pure functions.
 * The total is fare + bags + seats where the source lists them. If it doesn't, Meno says so and never
 * pretends they are free.
 */
export type FeeState = "known" | "unknown";
export const feeState = (f: Pick<Fare, "bagsKnown" | "seatsKnown">): FeeState => (f.bagsKnown && f.seatsKnown ? "known" : "unknown");
export function feeNote(f: Pick<Fare, "bagsKnown" | "seatsKnown">): string | null {
  if (f.bagsKnown && f.seatsKnown) return null;
  if (f.bagsKnown) return "Seat fees unknown";
  if (f.seatsKnown) return "Bag fees unknown";
  return "Bag and seat fees unknown";
}

const h = (m: number) => `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`;

/** Things a traveller should know. Only what the data shows; "may" where it is a hint and not a fact. */
export function fareWarnings(f: Pick<Fare, "stops" | "layovers" | "durationMins" | "airline" | "legDates" | "legAirlines" | "included">): string[] {
  const out: string[] = [];
  if (f.included && f.included.checked < 1) out.push(f.included.cabin < 1 ? "No cabin bag or checked bag included" : "No checked bag included");
  if (f.stops < 1) return out;
  const longest = Math.max(0, ...f.layovers.map((l) => l.mins));
  if (longest >= 6 * 60) out.push(`Long layover: ${h(longest)}`);
  if (f.layovers.some((l) => l.overnight)) out.push("Overnight layover");
  if (f.layovers.some((l) => l.airportChange)) out.push("You change airports");
  if (!f.layovers.length) {
    const days = new Set(f.legDates ?? []);
    if (days.size > 1) out.push("A later flight leaves on another day: the layover may be overnight");
    else if ((f.durationMins ?? 0) >= 16 * 60) out.push(`Long journey (${h(f.durationMins!)}): the layover may be long`);
  }
  const airlines = new Set((f.legAirlines?.length ? f.legAirlines : f.airline.split(",")).map((a) => a.trim().toUpperCase()).filter(Boolean));
  if (airlines.size > 1) out.push("Several airlines: may be a self-transfer. Check that your bags go through");
  return out;
}

export type PublicFare = { flight: string; airline: string; departs: string; arrives: string | null; stops: number; fare: number; bags: number | null; seats: number | null; total: number; currency: string; feesKnown: boolean; warnings: string[] };
export const describeFare = (f: Fare): PublicFare => ({
  flight: f.flight, airline: f.airline, departs: f.departLocal, arrives: f.arriveLocal ?? null, stops: f.stops,
  fare: f.base, bags: f.bagsKnown ? f.bags : null, seats: f.seatsKnown ? (f.seats ?? 0) : null,
  total: fareTotal(f), currency: f.currency, feesKnown: feeState(f) === "known", warnings: fareWarnings(f),
});

/* ---------------- history ---------------- */
export type PastCheck = { at: string; usd: number; travelDate: string | null };
export type HistoryNote = { lowest14: boolean; drop: number | null; rise: number | null };
/** "Lowest in 14 days" needs an earlier check to compare with. A drop only compares the SAME travel date. */
export function historyNote(checks: PastCheck[], now = Date.now()): HistoryNote {
  const list = [...checks].sort((a, b) => a.at.localeCompare(b.at));
  const last = list.at(-1);
  if (!last) return { lowest14: false, drop: null, rise: null };
  const recent = list.slice(0, -1).filter((c) => now - Date.parse(c.at) <= 14 * 86_400_000);
  const before = list.slice(0, -1).filter((c) => c.travelDate && c.travelDate === last.travelDate).at(-1);
  const diff = before ? Math.round((before.usd - last.usd) * 100) / 100 : 0;
  return { lowest14: now - Date.parse(last.at) <= 14 * 86_400_000 && recent.length > 0 && recent.every((c) => last.usd < c.usd), drop: diff > 0 ? diff : null, rise: diff < 0 ? -diff : null };
}
