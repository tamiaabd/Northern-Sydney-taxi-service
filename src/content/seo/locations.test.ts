import { describe, expect, it } from "vitest";
import sitemap from "@/app/sitemap";
import distances from "@/content/seo/location-distances.json";
import {
  LOCATION_PAGES,
  REGIONS,
  SUBURBS,
  fillTripTokens,
  getTrip,
  locationPath,
  suburbMetaTitle,
  tripOrigins,
  type SuburbPage,
} from "@/content/seo/locations";

const titleOf = (page: (typeof LOCATION_PAGES)[number]) =>
  page.kind === "suburb" ? suburbMetaTitle(page) : page.metaTitle;

/** The copy that is supposed to be unique to one suburb page. */
function uniqueCopy(page: SuburbPage): string {
  return [
    page.heroDescription,
    ...page.intro,
    ...page.pickups.flatMap((pickup) => [pickup.name, pickup.note]),
    ...page.faqs.flatMap((faq) => [faq.question, faq.answer]),
  ].join(" ");
}

function trigrams(text: string): Set<string> {
  const words = text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
  const grams = new Set<string>();
  for (let i = 0; i + 2 < words.length; i += 1) {
    grams.add(words.slice(i, i + 3).join(" "));
  }
  return grams;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  let shared = 0;
  for (const gram of a) if (b.has(gram)) shared += 1;
  return shared / (a.size + b.size - shared);
}

describe("location pages", () => {
  it("has unique slugs across regions and suburbs", () => {
    const slugs = LOCATION_PAGES.map((page) => page.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("gives every page a unique title of at most 60 characters", () => {
    const titles = LOCATION_PAGES.map(titleOf);
    expect(new Set(titles).size).toBe(titles.length);
    for (const title of titles) expect(title.length, title).toBeLessThanOrEqual(60);
  });

  it("gives every page a unique meta description of 110–160 characters", () => {
    const descriptions = LOCATION_PAGES.map((page) => page.metaDescription);
    expect(new Set(descriptions).size).toBe(descriptions.length);
    for (const description of descriptions) {
      expect(description.length, description).toBeGreaterThanOrEqual(110);
      expect(description.length, description).toBeLessThanOrEqual(160);
    }
  });

  it("gives every suburb enough place-specific content", () => {
    for (const page of SUBURBS) {
      expect(page.intro.length, page.slug).toBeGreaterThanOrEqual(2);
      expect(page.pickups.length, page.slug).toBeGreaterThanOrEqual(3);
      expect(page.faqs.length, page.slug).toBeGreaterThanOrEqual(2);
      expect(page.trips.length, page.slug).toBeGreaterThanOrEqual(2);
      expect(page.nearby, page.slug).not.toContain(page.name);
    }
  });

  it("keeps suburb pages from being near-duplicates of each other (doorway pages)", () => {
    const grams = SUBURBS.map((page) => ({ slug: page.slug, grams: trigrams(uniqueCopy(page)) }));
    for (let i = 0; i < grams.length; i += 1) {
      for (let j = i + 1; j < grams.length; j += 1) {
        const similarity = jaccard(grams[i].grams, grams[j].grams);
        expect(similarity, `${grams[i].slug} vs ${grams[j].slug}`).toBeLessThan(0.15);
      }
    }
  });

  it("lists every suburb page in its own region's coverage list", () => {
    for (const page of SUBURBS) {
      const region = REGIONS.find((candidate) => candidate.slug === page.region);
      expect(region?.areas, page.slug).toContain(page.name);
    }
  });

  it("gives each page either a postcode or at least three town centres, never both", () => {
    for (const page of SUBURBS) {
      expect(Boolean(page.postcode) !== Boolean(page.centres), page.slug).toBe(true);
      if (page.postcode) expect(page.postcode, page.slug).toMatch(/^2\d{3}$/);
      if (page.centres) expect(page.centres.length, page.slug).toBeGreaterThanOrEqual(3);
    }
  });

  it("has measured trip figures for every origin and destination shown", () => {
    for (const page of SUBURBS) {
      for (const origin of tripOrigins(page)) {
        for (const destination of page.trips) {
          const trip = getTrip(origin.slug, destination);
          expect(trip.km, `${origin.slug} -> ${destination}`).toBeGreaterThan(0);
        }
      }
    }
    // The distance script and the content must list the same origins.
    const origins = new Set(SUBURBS.flatMap((page) => tripOrigins(page).map((origin) => origin.slug)));
    expect(Object.keys(distances.routes).sort()).toEqual([...origins].sort());
  });

  it("resolves every trip token in FAQ answers", () => {
    for (const page of SUBURBS) {
      for (const faq of page.faqs) {
        expect(fillTripTokens(page, faq.answer), page.slug).not.toMatch(/[{}]/);
      }
    }
  });

  it("never uses another brand's name", () => {
    const copy = JSON.stringify(LOCATION_PAGES);
    expect(copy).not.toMatch(/Silver Cab|Silver Service/i);
  });
});

describe("sitemap", () => {
  const urls = sitemap().map((entry) => entry.url);

  it("has no duplicate URLs", () => {
    expect(new Set(urls).size).toBe(urls.length);
  });

  it("includes the locations hub and every location page", () => {
    expect(urls).toContain("https://northernsilvertaxisydney.com.au/locations");
    for (const page of LOCATION_PAGES) {
      expect(urls).toContain(`https://northernsilvertaxisydney.com.au${locationPath(page.slug)}`);
    }
  });

  it("never lists admin or utility pages", () => {
    for (const url of urls) expect(url).not.toMatch(/\/(admin|booking-thanks|website)(\/|$)/);
  });
});
