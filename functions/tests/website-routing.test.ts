import { describe, expect, it } from "vitest";
import { getWebsiteBaseUrl } from "../src/website-routing";

const urls = { defaultUrl: "https://silver-texi.web.app/", silverCabUrl: "https://silver-cab-sydney-2026.web.app/", airportTaxiUrl: "" };
describe("shared checkout website routing", () => {
  it("returns Airport Taxi customers to their own domain even without an override", () => {
    expect(getWebsiteBaseUrl("airport_taxi", urls)).toBe("https://airporttaxisydney.com");
  });
  it("preserves Northern and Silver Cab destinations", () => {
    expect(getWebsiteBaseUrl("northern_silver_taxi", urls)).toBe("https://silver-texi.web.app");
    expect(getWebsiteBaseUrl("silver_cab", urls)).toBe("https://silver-cab-sydney-2026.web.app");
    expect(getWebsiteBaseUrl("silver_cab", { ...urls, silverCabUrl: "" })).toBe("https://silver-texi.web.app");
  });
  it("uses a configured Airport Taxi origin without trailing slashes", () => {
    expect(getWebsiteBaseUrl("airport_taxi", { ...urls, airportTaxiUrl: " https://airport-taxi-844c4.web.app/// " })).toBe("https://airport-taxi-844c4.web.app");
  });
});
