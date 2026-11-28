import { describe, expect, it } from "vitest";
import { airportByCode, searchAirports } from "@/server/airports";

describe("airport search (OurAirports data)", () => {
  it("finds by IATA code first", () => expect(searchAirports("DOH")[0]).toMatchObject({ code: "DOH", city: "Doha", tz: "Asia/Qatar" }));
  it("finds by city", () => expect(searchAirports("lagos").map((a) => a.code)).toContain("LOS"));
  it("finds by airport name", () => expect(searchAirports("Nnamdi").map((a) => a.code)).toContain("ABV"));
  it("offers a city-level 'all airports' choice", () => {
    const lon = searchAirports("London").find((a) => a.all);
    expect(lon?.code).toBe("LON");
    expect(lon?.airports).toEqual(expect.arrayContaining(["LHR", "LGW"]));
  });
  it("every result has an IANA time zone (needed for the night window)", () => {
    for (const q of ["Abuja", "Dubai", "Accra", "New York", "Tokyo"]) for (const a of searchAirports(q)) expect(a.tz).toMatch(/\//);
  });
  it("looks up codes", () => {
    expect(airportByCode("LOS")?.city).toBe("Lagos");
    expect(airportByCode("NYC")?.all).toBe(true);
    expect(airportByCode("ZZZ")).toBeNull();
  });
});
