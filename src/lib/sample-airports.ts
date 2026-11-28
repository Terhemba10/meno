// MOCK: a handful of airports for the Phase 2 form.
// Phase 3 replaces this with the full OurAirports dataset (public domain), stored locally.
export type Airport = { code: string; name: string; city: string; country: string; tz: string; cityCode?: string };

export const SAMPLE_AIRPORTS: Airport[] = [
  { code: "DOH", name: "Hamad International", city: "Doha", country: "Qatar", tz: "Asia/Qatar" },
  { code: "LOS", name: "Murtala Muhammed International", city: "Lagos", country: "Nigeria", tz: "Africa/Lagos" },
  { code: "ABV", name: "Nnamdi Azikiwe International", city: "Abuja", country: "Nigeria", tz: "Africa/Lagos" },
  { code: "DXB", name: "Dubai International", city: "Dubai", country: "UAE", tz: "Asia/Dubai", cityCode: "DXB" },
  { code: "DWC", name: "Al Maktoum International", city: "Dubai", country: "UAE", tz: "Asia/Dubai", cityCode: "DXB" },
  { code: "LHR", name: "Heathrow", city: "London", country: "United Kingdom", tz: "Europe/London", cityCode: "LON" },
  { code: "LGW", name: "Gatwick", city: "London", country: "United Kingdom", tz: "Europe/London", cityCode: "LON" },
  { code: "ACC", name: "Kotoka International", city: "Accra", country: "Ghana", tz: "Africa/Accra" },
  { code: "JFK", name: "John F. Kennedy International", city: "New York", country: "United States", tz: "America/New_York", cityCode: "NYC" },
  { code: "EWR", name: "Newark Liberty International", city: "New York", country: "United States", tz: "America/New_York", cityCode: "NYC" },
];

/** City-level "all airports" entries are derived from cityCode groups. */
export function searchAirports(q: string): (Airport & { all?: boolean })[] {
  const s = q.trim().toLowerCase();
  if (!s) return [];
  const hits = SAMPLE_AIRPORTS.filter(
    (a) => a.code.toLowerCase().startsWith(s) || a.city.toLowerCase().includes(s) || a.name.toLowerCase().includes(s),
  );
  const cities = new Map<string, Airport & { all?: boolean }>();
  for (const a of hits) {
    if (a.cityCode && SAMPLE_AIRPORTS.filter((x) => x.cityCode === a.cityCode).length > 1 && !cities.has(a.cityCode)) {
      cities.set(a.cityCode, { ...a, code: a.cityCode, name: `All airports`, all: true });
    }
  }
  return [...cities.values(), ...hits].slice(0, 8);
}
