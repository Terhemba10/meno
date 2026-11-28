import "server-only";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Local airport search over data/airports.json (OurAirports, public domain). */
export type Airport = { code: string; name: string; city: string; country: string; cc: string; tz: string; big: boolean };
export type CityGroup = { code: string; city: string; country: string; cc: string; tz: string; airports: string[] };
export type AirportHit = {
  code: string;
  name: string;
  city: string;
  country: string;
  tz: string;
  airports: string[]; // the airport codes this choice covers (several for a city "all airports")
  all: boolean;
};

let cache: { airports: Airport[]; cities: CityGroup[] } | null = null;
function data() {
  if (!cache) cache = JSON.parse(readFileSync(resolve(process.cwd(), "data/airports.json"), "utf8"));
  return cache!;
}

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function searchAirports(q: string, limit = 8): AirportHit[] {
  const s = fold(q.trim());
  if (s.length < 2) return [];
  const { airports, cities } = data();
  const scored: { hit: AirportHit; score: number }[] = [];

  for (const c of cities) {
    const city = fold(c.city);
    let score = -1;
    if (s.length === 3 && fold(c.code) === s) score = 100;
    else if (city.startsWith(s)) score = 80;
    if (score >= 0)
      scored.push({ hit: { code: c.code, name: `All airports (${c.airports.join(", ")})`, city: c.city, country: c.country, tz: c.tz, airports: c.airports, all: true }, score: score + 5 });
  }
  for (const a of airports) {
    const code = fold(a.code), city = fold(a.city), name = fold(a.name), country = fold(a.country);
    let score = -1;
    if (code === s) score = 100;
    else if (city.startsWith(s)) score = 70;
    else if (name.startsWith(s)) score = 60;
    else if (city.includes(s) || name.includes(s)) score = 40;
    else if (country.startsWith(s)) score = 20;
    if (score >= 0) scored.push({ hit: { code: a.code, name: a.name, city: a.city, country: a.country, tz: a.tz, airports: [a.code], all: false }, score: score + (a.big ? 10 : 0) });
  }
  return scored
    .sort((x, y) => y.score - x.score || x.hit.code.localeCompare(y.hit.code))
    .slice(0, limit)
    .map((x) => x.hit);
}

export function airportByCode(code: string): AirportHit | null {
  const { airports, cities } = data();
  const c = cities.find((x) => x.code === code);
  const a = airports.find((x) => x.code === code);
  if (a) return { code: a.code, name: a.name, city: a.city, country: a.country, tz: a.tz, airports: [a.code], all: false };
  if (c) return { code: c.code, name: "All airports", city: c.city, country: c.country, tz: c.tz, airports: c.airports, all: true };
  return null;
}
