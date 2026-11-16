import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_WEBSITE_ID,
  UNSPECIFIED_WEBSITE_LABEL,
  WEBSITES,
  WEBSITE_IDS,
  WEBSITE_TAGGING_CUTOFF_MS,
  getFareDocumentId,
  getWebsiteLabel,
  isWebsiteId,
  resolveWebsiteId,
  resolveWebsiteLabel,
} from "./websites";

const browserSourceUrl = new URL("./websites.ts", import.meta.url);
const functionsSourceUrl = new URL("../../../functions/src/websites.ts", import.meta.url);

describe("website registry", () => {
  it("maps each website id to its label", () => {
    expect(WEBSITES.northern_silver_taxi.label).toBe("Northern Silver Taxi");
    expect(WEBSITES.silver_cab.label).toBe("Silver Cab Sydney");
    expect(WEBSITES.airport_taxi.label).toBe("Airport Taxi");
  });

  it("keeps Northern on the legacy fare document so its live pricing is never migrated", () => {
    expect(getFareDocumentId("northern_silver_taxi")).toBe("fare");
  });

  it("gives every other website its own fare document", () => {
    const documentIds = WEBSITE_IDS.map(getFareDocumentId);

    expect(getFareDocumentId("silver_cab")).toBe("fare_silver_cab");
    expect(getFareDocumentId("airport_taxi")).toBe("fare_airport_taxi");
    // Editing one website must be unable to touch another's prices.
    expect(new Set(documentIds).size).toBe(WEBSITE_IDS.length);
  });

  it("recognises only known website ids", () => {
    expect(isWebsiteId("silver_cab")).toBe(true);
    expect(isWebsiteId("northern_silver_taxi")).toBe(true);
    expect(isWebsiteId("northern")).toBe(false);
    expect(isWebsiteId("")).toBe(false);
    expect(isWebsiteId(null)).toBe(false);
    expect(isWebsiteId(undefined)).toBe(false);
    expect(isWebsiteId(42)).toBe(false);
    expect(isWebsiteId({ id: "silver_cab" })).toBe(false);
  });

  it("never echoes an untrusted value into a label", () => {
    expect(getWebsiteLabel("silver_cab")).toBe("Silver Cab Sydney");
    expect(getWebsiteLabel("<script>alert(1)</script>")).toBe(UNSPECIFIED_WEBSITE_LABEL);
    expect(getWebsiteLabel(undefined)).toBe(UNSPECIFIED_WEBSITE_LABEL);
  });
});

describe("classifying records that carry no websiteId", () => {
  const cutoff = Date.parse("2026-09-08T06:30:00Z"); // Test fixture, not a deployment date.

  it("preserves explicit valid tags regardless of timestamp or cutoff", () => {
    for (const timestamp of [null, NaN, -Infinity, cutoff - 1, cutoff, cutoff + 1]) {
      expect(resolveWebsiteId("silver_cab", timestamp, cutoff)).toBe("silver_cab");
      expect(resolveWebsiteId("northern_silver_taxi", timestamp, NaN)).toBe(DEFAULT_WEBSITE_ID);
    }
  });

  it("keeps missing tags Unspecified even before a supplied cutoff", () => {
    expect(resolveWebsiteId(undefined, cutoff - 1, cutoff)).toBeNull();
    expect(resolveWebsiteId(undefined, cutoff, cutoff)).toBeNull();
    expect(resolveWebsiteId(undefined, cutoff + 1, cutoff)).toBeNull();
  });

  it("never treats invalid stored tags as missing", () => {
    for (const value of [null, "", "northern", 42, {}, false]) {
      expect(resolveWebsiteId(value, cutoff - 1, cutoff)).toBeNull();
    }
  });

  it("does not infer origin from missing or nonfinite timestamps", () => {
    for (const timestamp of [null, NaN, Infinity, -Infinity, -8.64e15 - 1, 8.64e15 + 1]) {
      expect(resolveWebsiteId(undefined, timestamp, cutoff)).toBeNull();
    }
    expect(resolveWebsiteLabel(undefined, null)).toBe(UNSPECIFIED_WEBSITE_LABEL);
  });

  it("does not infer origin until a cutoff has been confirmed", () => {
    expect(resolveWebsiteId(undefined, cutoff - 1, NaN)).toBeNull();
    if (!Number.isFinite(WEBSITE_TAGGING_CUTOFF_MS)) {
      expect(resolveWebsiteId(undefined, cutoff - 1)).toBeNull();
    }
  });
});

describe("browser and functions copies", () => {
  it("stay identical apart from their sync headers", async () => {
    const [browserSource, functionsSource] = await Promise.all([
      readFile(browserSourceUrl, "utf8"),
      readFile(functionsSourceUrl, "utf8"),
    ]);

    // The two packages cannot import from each other, so the values are
    // duplicated. Everything below the header comment must match, or the client
    // and the server could disagree about which fares a website uses.
    //
    // Line endings are normalized: git checkout settings can rewrite them, and
    // that is not a real divergence.
    const normalizeLineEndings = (source: string) =>
      source.split(String.fromCharCode(13)).join("");
    const body = (source: string) =>
      normalizeLineEndings(source.slice(source.indexOf("export const WEBSITE_IDS")));

    expect(body(browserSource)).toBe(body(functionsSource));
    expect(body(browserSource).length).toBeGreaterThan(0);
  });
});
