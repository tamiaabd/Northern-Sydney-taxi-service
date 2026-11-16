import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import sitemap from "@/app/sitemap";
import { generateStaticParams, generateMetadata } from "@/app/hotels/[slug]/page";
import { HOTEL_AREAS, HOTELS, getHotel, hotelAddress, hotelFaqs, hotelMetaDescription, hotelMetaTitle, hotelPath } from "@/content/seo/hotels";
import { getLocationPage } from "@/content/seo/locations";

describe("hotel destination guides", () => {
  it("exports every hotel once, with matching canonical metadata and sitemap entries", async () => {
    const urls = sitemap().map((entry) => entry.url);
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls).toContain("https://northernsilvertaxisydney.com.au/hotels");
    expect(generateStaticParams()).toHaveLength(HOTELS.length);
    expect(new Set(HOTELS.map((hotel) => hotel.slug)).size).toBe(HOTELS.length);
    expect(new Set(HOTELS.map(hotelMetaTitle)).size).toBe(HOTELS.length);
    expect(new Set(HOTELS.map(hotelMetaDescription)).size).toBe(HOTELS.length);
    for (const hotel of HOTELS) {
      const path = hotelPath(hotel.slug);
      expect(hotel.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(generateStaticParams()).toContainEqual({ slug: hotel.slug });
      expect(urls).toContain(`https://northernsilvertaxisydney.com.au${path}`);
      const metadata = await generateMetadata({ params: Promise.resolve({ slug: hotel.slug }) });
      expect(new URL(String(metadata.alternates?.canonical), "https://northernsilvertaxisydney.com.au").href)
        .toBe(`https://northernsilvertaxisydney.com.au${path}`);
      expect(metadata.title).toBe(hotelMetaTitle(hotel));
      expect(hotelMetaTitle(hotel).length).toBeLessThanOrEqual(60);
      expect(hotelMetaDescription(hotel).length).toBeLessThanOrEqual(160);
    }
    expect(getHotel("unresearched-hotel")).toBeUndefined();
    expect(await generateMetadata({ params: Promise.resolve({ slug: "unresearched-hotel" }) })).toEqual({});
  });

  it("provides source-backed addresses, distinct arrival guidance and valid area links", () => {
    for (const area of HOTEL_AREAS) {
      expect(getLocationPage(area.locationSlug), area.slug).toBeDefined();
      expect(HOTELS.some((hotel) => hotel.area === area.slug), area.slug).toBe(true);
    }
    for (const hotel of HOTELS) {
      expect(HOTEL_AREAS.some((area) => area.slug === hotel.area), hotel.slug).toBe(true);
      expect(hotel.postcode).toMatch(/^2\d{3}$/);
      expect(new URL(hotel.sourceUrl).protocol).toBe("https:");
      expect(hotelAddress(hotel)).toContain(hotel.street);
      expect(hotel.landmarks.length).toBeGreaterThanOrEqual(3);
      expect(hotelFaqs(hotel)[0]).toEqual({ question: hotel.arrivalQuestion, answer: hotel.arrivalAnswer });
    }
    for (const field of ["context", "pickupNote", "arrivalQuestion", "arrivalAnswer"] as const) {
      expect(new Set(HOTELS.map((hotel) => hotel[field])).size, field).toBe(HOTELS.length);
    }
  });

  it("keeps hotel-specific guidance from becoming name-swapped duplicate pages", () => {
    const copy = HOTELS.map((hotel) => {
      const words = [hotel.context, hotel.pickupNote, hotel.arrivalQuestion, hotel.arrivalAnswer]
        .join(" ").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
      const grams = new Set(words.slice(0, -2).map((_, index) => words.slice(index, index + 3).join(" ")));
      return { slug: hotel.slug, grams };
    });
    for (let i = 0; i < copy.length; i += 1) {
      for (let j = i + 1; j < copy.length; j += 1) {
        const shared = [...copy[i].grams].filter((gram) => copy[j].grams.has(gram)).length;
        const similarity = shared / (copy[i].grams.size + copy[j].grams.size - shared);
        expect(similarity, `${copy[i].slug} vs ${copy[j].slug}`).toBeLessThan(0.15);
      }
    }
  });

  it("preserves important driveway details and distinguishes easily confused properties", () => {
    expect(getHotel("the-fullerton-hotel-sydney")?.pickupNote).toContain("159 Pitt Street");
    expect(getHotel("hilton-sydney")?.pickupNote).toContain("Pitt Street");
    expect(getHotel("meriton-suites-church-street-parramatta")?.pickupNote).toContain("Dirrabarri Lane");
    expect(getHotel("intercontinental-sydney")?.street).toBe("16 Phillip Street");
    expect(getHotel("ibis-sydney-airport")?.street).not.toBe(getHotel("ibis-budget-sydney-airport")?.street);
    expect(getHotel("elysium-manly")?.formerNames).toContain("Manly Pacific");
    expect(getHotel("intercontinental-sydney-coogee-beach")?.formerNames).toContain("Crowne Plaza Sydney Coogee Beach");
  });

  it("retains Google query provenance for every hotel without inventing volumes", () => {
    const research = JSON.parse(readFileSync("docs/research/sydney-hotel-google-suggestions.json", "utf8")) as {
      results: { hotelSlug: string; url: string; query: string; suggestions: string[]; error?: string }[];
    };
    for (const hotel of HOTELS) {
      const queries = research.results.filter((result) => result.hotelSlug === hotel.slug);
      expect(queries.length, hotel.slug).toBeGreaterThanOrEqual(2);
      for (const query of queries) {
        expect(new URL(query.url).hostname).toBe("suggestqueries.google.com");
        expect(query.query).not.toBe("");
        expect(query.error, hotel.slug).toBeUndefined();
        expect(Array.isArray(query.suggestions)).toBe(true);
      }
    }
    const csv = readFileSync("docs/research/sydney-hotel-keywords.csv", "utf8");
    expect(csv).toContain("observed_google_autocomplete");
    expect(csv).toContain("proposed_not_volume_validated");
    expect(csv).toContain("monthly_search_volume");
  });
});
