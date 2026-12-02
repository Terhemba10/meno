// Builds data/airports.json from the OurAirports dataset (public domain, https://ourairports.com/data/).
// Usage: node scripts/build-airports.mjs <folder containing airports.csv and countries.csv>
// Keeps airports with scheduled service and an IATA code, adds the IANA time zone
// (from coordinates, via tz-lookup), and adds city-level "all airports" groups.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import tzlookup from "tz-lookup";

const dir = process.argv[2];
if (!dir) throw new Error("Pass the folder with airports.csv and countries.csv");

function parseCsv(text) {
  const rows = [];
  let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (c !== "\r") field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows;
  return body.filter((r) => r.length === head.length).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

const countries = Object.fromEntries(parseCsv(readFileSync(join(dir, "countries.csv"), "utf8")).map((c) => [c.code, c.name]));
const rank = { large_airport: 0, medium_airport: 1, small_airport: 2 };

const airports = parseCsv(readFileSync(join(dir, "airports.csv"), "utf8"))
  .filter((a) => a.scheduled_service === "yes" && /^[A-Z]{3}$/.test(a.iata_code) && a.type in rank)
  .map((a) => ({
    code: a.iata_code,
    name: a.name,
    city: a.municipality || a.name,
    country: countries[a.iso_country] ?? a.iso_country,
    cc: a.iso_country,
    tz: tzlookup(Number(a.latitude_deg), Number(a.longitude_deg)),
    r: rank[a.type],
  }))
  .sort((x, y) => x.r - y.r || x.code.localeCompare(y.code));

// de-duplicate IATA codes (keep the bigger airport)
const seen = new Set();
const unique = airports.filter((a) => (seen.has(a.code) ? false : seen.add(a.code)));

// IATA metropolitan ("city") codes for "all airports" search results
const METRO = {
  LON: ["LHR", "LGW", "STN", "LTN", "LCY", "SEN"], NYC: ["JFK", "EWR", "LGA"], PAR: ["CDG", "ORY", "BVA"],
  TYO: ["HND", "NRT"], OSA: ["KIX", "ITM"], SEL: ["ICN", "GMP"], BJS: ["PEK", "PKX"], SHA: ["PVG", "SHA"],
  MIL: ["MXP", "LIN", "BGY"], ROM: ["FCO", "CIA"], STO: ["ARN", "BMA", "NYO"], MOW: ["SVO", "DME", "VKO"],
  CHI: ["ORD", "MDW"], WAS: ["IAD", "DCA", "BWI"], YTO: ["YYZ", "YTZ"], SAO: ["GRU", "CGH", "VCP"],
  RIO: ["GIG", "SDU"], BUE: ["EZE", "AEP"], JKT: ["CGK", "HLP"], BKK: ["BKK", "DMK"], IST: ["IST", "SAW"],
  DXB: ["DXB", "DWC"], BER: ["BER"], BRU: ["BRU", "CRL"], MEX: ["MEX", "NLU"],
};
const byCode = Object.fromEntries(unique.map((a) => [a.code, a]));
const cities = Object.entries(METRO)
  .map(([code, list]) => {
    const members = list.filter((c) => byCode[c]);
    if (members.length < 2) return null;
    const first = byCode[members[0]];
    return { code, city: first.city, country: first.country, cc: first.cc, tz: first.tz, airports: members };
  })
  .filter(Boolean);

mkdirSync("data", { recursive: true });
writeFileSync(
  "data/airports.json",
  JSON.stringify({
    source: "OurAirports (public domain) https://ourairports.com/data/ — filtered: scheduled service + IATA code",
    airports: unique.map(({ r, ...a }) => ({ ...a, big: r === 0 })),
    cities,
  }),
);
console.log(`airports: ${unique.length}, city groups: ${cities.length}`);
