import { localToUtc, type Fare, type Layover } from "./rules";

/**
 * Kiwi.com's own public flight-search server for AI agents (https://mcp.kiwi.com, tool "search-flight"). Free, no key.
 * Used only while Buy's paid flight search is off. Kiwi's terms (2.6.7) don't allow commercial use or reselling.
 */
const KIWI = "https://mcp.kiwi.com";
export const KIWI_LABEL = "Kiwi.com";
export type KiwiQuery = { from: string; to: string; dateFrom: string; dateTo: string; returnFrom?: string | null; returnTo?: string | null; adults: number; cabin: string; maxStops: number; maxLayoverH: number; nightFrom: string | null; nightTo: string | null; originTz: string };
type Fetch = typeof fetch;
type Obj = Record<string, unknown>;

/** Only Kiwi's own booking pages become buttons. */
export function kiwiLink(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 600) return null;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && (u.hostname === "kiwi.com" || u.hostname === "www.kiwi.com") && !u.username && !u.port ? u.href : null;
  } catch {
    return null;
  }
}
const dmy = (d: string) => d.split("-").reverse().join("/");
const CABIN: Record<string, string> = { Economy: "M", "Premium economy": "W", Business: "C", First: "F" };

/** One to three searches: the night hours first (so the list isn't filled up by day flights), then any time. */
export function kiwiSearches(q: KiwiQuery): Obj[] {
  const base: Obj = { flyFrom: q.from, flyTo: q.to, departureDate: dmy(q.dateFrom), ...(q.dateTo > q.dateFrom ? { departureDateTo: dmy(q.dateTo) } : {}), adults: q.adults, currency: "USD", cabinClass: CABIN[q.cabin] ?? "M", sort: "price" };
  if (q.returnFrom) Object.assign(base, { returnDate: dmy(q.returnFrom), ...(q.returnTo && q.returnTo > q.returnFrom ? { returnDateTo: dmy(q.returnTo) } : {}) });
  const rules = { max_sector_stopovers: q.maxStops, stopover_to: q.maxLayoverH };
  if (!q.nightFrom || !q.nightTo) return [{ ...base, ...rules }, base];
  const a = Number(q.nightFrom.slice(0, 2)), b = Number(q.nightTo.slice(0, 2));
  const hours = a <= b ? [[a, b]] : [[a, 23], [0, b]];
  return [...hours.map(([x, y]) => ({ ...base, ...rules, dtime_from: x, dtime_to: y })), base];
}

async function call(args: Obj, f: Fetch): Promise<Obj[]> {
  const r = await f(KIWI, {
    method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, signal: AbortSignal.timeout(25_000), cache: "no-store",
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "search-flight", arguments: args } }),
  });
  if (r.status === 429 || r.status === 503) throw Object.assign(new Error("Kiwi.com is busy. Meno waits a while."), { limited: true });
  if (!r.ok) throw new Error(`Kiwi.com answered ${r.status}.`);
  const t = await r.text();
  const line = t.split("\n").find((l) => l.startsWith("data:"));
  const j = JSON.parse(line ? line.slice(5) : t) as { result?: { isError?: boolean; structuredContent?: Obj; content?: { text?: string }[] } };
  if (!j.result || j.result.isError) throw new Error("Kiwi.com couldn't search just now.");
  const b = j.result.structuredContent ?? (JSON.parse(j.result.content?.[0]?.text ?? "{}") as Obj);
  if (!Array.isArray(b.itineraries) || (b.error && !(b.itineraries as unknown[]).length)) throw new Error("Kiwi.com couldn't search just now.");
  return b.itineraries as Obj[];
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const local = (v: unknown) => (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(str(v)) ? str(v).slice(0, 16) : null);
const mins = (a: string, b: string) => Math.round((Date.parse(b + "Z") - Date.parse(a + "Z")) / 60_000);

export function readKiwi(list: Obj[], originTz: string): Fare[] {
  const out: Fare[] = [];
  const seen = new Set<string>();
  for (const x of list) {
    const legs = [x.outbound, x.inbound].filter(Boolean) as Obj[];
    const o = legs[0];
    const price = typeof x.price === "number" ? x.price : NaN;
    const segs = (Array.isArray(o?.segments) ? o.segments : []) as Obj[];
    const departLocal = local(o?.departureTime);
    if (!o || !departLocal || !(price > 0) || !segs.length || seen.has(str(x.id))) continue;
    const layovers: Layover[] = [];
    let ok = true;
    for (const leg of legs) {
      const s = (Array.isArray(leg.segments) ? leg.segments : []) as Obj[];
      for (let i = 0; i + 1 < s.length; i++) {
        const a = local(s[i].arrivalTime), d = local(s[i + 1].departureTime);
        if (!a || !d || mins(a, d) < 0) ok = false;
        else layovers.push({ mins: mins(a, d), airportChange: str(s[i].to) !== str(s[i + 1].from), overnight: a.slice(0, 10) !== d.slice(0, 10) });
      }
    }
    if (!ok) continue;
    seen.add(str(x.id));
    const all = legs.flatMap((l) => (Array.isArray(l.segments) ? l.segments : []) as Obj[]);
    const bag = (x.baggage ?? {}) as Obj;
    const n = (v: unknown) => (typeof v === "number" ? v : 0);
    out.push({
      id: `kiwi_${str(x.id).slice(0, 60)}`,
      airline: [...new Set(segs.map((s) => str(s.carrierName) || str(s.carrier)))].join(", "),
      flight: segs.map((s) => str(s.flightNumber).replace(/^([A-Z0-9]{2})(\d+)$/, "$1 $2")).join(" + "),
      departLocal,
      departUtc: localToUtc(departLocal, originTz),
      arriveLocal: local(o.arrivalTime),
      stops: Math.max(...legs.map((l) => Math.max(0, ((l.segments as Obj[]) ?? []).length - 1))),
      layovers,
      durationMins: typeof o.durationSeconds === "number" ? Math.round(o.durationSeconds / 60) : null,
      base: price, bags: 0, fees: 0, seats: 0,
      // Kiwi says which bags are included, but not what extra bags and seats cost
      bagsKnown: false, seatsKnown: false,
      included: { personal: n(bag.personalItem), cabin: n(bag.cabinBag), checked: n(bag.checkedBag) },
      legDates: segs.map((s) => str(s.departureTime).slice(0, 10)),
      legAirlines: all.map((s) => str(s.carrierName) || str(s.carrier)),
      currency: "USD",
      bookingUrl: kiwiLink(x.bookingUrl),
      source: "kiwi",
    });
  }
  return out;
}

/** Some searches may fail; one that works is enough. All failing is an error, never "no flights". */
export async function kiwiSearch(q: KiwiQuery, f: Fetch = fetch, onLimited?: () => Promise<void>, wait = 2000): Promise<Fare[]> {
  for (let attempt = 0; ; attempt++) {
    const rs = await Promise.allSettled(kiwiSearches(q).map((a) => call(a, f)));
    const good = rs.filter((r): r is PromiseFulfilledResult<Obj[]> => r.status === "fulfilled");
    const limited = rs.some((r) => r.status === "rejected" && (r.reason as { limited?: boolean })?.limited);
    if (onLimited && limited) await onLimited();
    if (!good.length) throw (rs[0] as PromiseRejectedResult).reason;
    const list = good.flatMap((r) => r.value);
    if (list.length) return readKiwi(list, q.originTz);
    // Kiwi sometimes answers with nothing at all for a busy route: ask once more, then call it a fault.
    // Saving it as "no flights" would empty the fare table.
    if (attempt || limited) throw Object.assign(new Error("Kiwi.com returned no flights just now. Meno tries again later."), { quiet: true });
    await new Promise((r) => setTimeout(r, wait));
  }
}

/* ---------------- is Buy's paid flight search on? ---------------- */
let held: { at: number; on: boolean } | null = null;
/** Read only and free. If Buy can't be reached, it counts as off: nothing would be paid there anyway. */
export async function buyFlightsOn(f: Fetch = fetch, now = Date.now()): Promise<boolean> {
  if (held && now - held.at < 60_000) return held.on;
  let on = false;
  try {
    const get = async (p: string) => (await f("https://gateway.usebuy.ai" + p, { signal: AbortSignal.timeout(8_000), cache: "no-store" })).json() as Promise<Obj>;
    const [health, catalog] = await Promise.all([get("/health"), get("/v1/catalog")]);
    const cap = (health.capabilities ?? {}) as Obj;
    const off = [cap.disabledForReview, cap.disabledTransient].some((l) => Array.isArray(l) && l.includes("flights.search"));
    const find = (v: unknown): Obj | null => {
      if (Array.isArray(v)) return v.reduce<Obj | null>((a, x) => a ?? find(x), null);
      if (!v || typeof v !== "object") return null;
      return (v as Obj).id === "flights.search" ? (v as Obj) : Object.values(v as Obj).reduce<Obj | null>((a, x) => a ?? find(x), null);
    };
    on = !off && find(catalog)?.available === true;
  } catch {
    on = false;
  }
  held = { at: now, on };
  return on;
}
