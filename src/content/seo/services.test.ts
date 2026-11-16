import { describe, expect, it } from "vitest";
import sitemap from "@/app/sitemap";
import wsiDistances from "@/content/seo/wsi-distances.json";
import { airportTaxi, serviceCards, westernSydneyAirportTaxi } from "@/content/seo/services";
import { serviceLinks } from "@/features/company-content/business-info";
import { AIRPORTS } from "../../../functions/src/airports";

const page = westernSydneyAirportTaxi;

describe("Western Sydney Airport page", () => {
  it("has a title and description that fit in search results", () => {
    expect(page.metaTitle.length).toBeLessThanOrEqual(60);
    expect(page.metaDescription.length).toBeGreaterThanOrEqual(110);
    expect(page.metaDescription.length).toBeLessThanOrEqual(160);
  });

  it("uses the verified airport address", () => {
    const terminal = AIRPORTS["western-sydney"].terminals[0];
    expect(terminal.address).toContain("40 Nancy Drive, Luddenham NSW 2745");
    expect(page.metaDescription).toContain("40 Nancy Drive, Luddenham");
    expect(page.structuredData?.areaServed).toMatchObject({
      iataCode: "WSI",
      address: { streetAddress: "40 Nancy Drive", postalCode: "2745" },
    });
  });

  it("opens the booking widget on Western Sydney Airport", () => {
    expect(page.preset).toMatchObject({ airportDirection: "pickup", airport: "western-sydney" });
  });

  it("renders measured trips and FAQs with real figures", () => {
    const routes = Object.values(wsiDistances.routes);
    expect(page.trips?.rows).toHaveLength(routes.length);
    for (const route of routes) {
      expect(route.km).toBeGreaterThan(0);
      expect(route.offPeakMin).toBeGreaterThan(0);
      expect(route.peakMin).toBeGreaterThan(0);
    }
    expect(page.faqs?.length).toBeGreaterThanOrEqual(4);
    for (const faq of page.faqs ?? []) {
      expect(faq.answer).not.toMatch(/undefined|NaN|\{/);
    }
  });

  it("never uses another brand's name", () => {
    expect(JSON.stringify(page)).not.toMatch(/Silver Cab|Silver Service/i);
  });

  it("is linked from the sitemap, services hub, footer and Sydney Airport page", () => {
    const urls = sitemap().map((entry) => entry.url);
    expect(urls).toContain(`https://northernsilvertaxisydney.com.au${page.slug}`);
    expect(serviceCards.map((card) => card.href)).toContain(page.slug);
    expect(serviceLinks.map((link) => link.href)).toContain(page.slug);
    expect(airportTaxi.related.map((link) => link.href)).toContain(page.slug);
  });
});
