// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

const ingested = vi.hoisted(() => [] as Array<Record<string, unknown>>);

vi.mock("@/lib/firebase", () => ({ getClientFunctions: () => ({}) }));
vi.mock("firebase/functions", () => ({
  httpsCallable:
    () =>
    async (payload: { events: Array<{ eventId: string }> }) => {
      ingested.push(payload as unknown as Record<string, unknown>);
      return {
        data: {
          accepted: payload.events.length,
          rejected: 0,
          duplicateBatch: false,
          acceptedEventIds: payload.events.map((event) => event.eventId),
          duplicateEventIds: [],
          rejectedEventIds: [],
        },
      };
    },
}));

import {
  getStoredMeasurementConsent,
  resetMeasurementConsent,
  setMeasurementConsent,
} from "@/lib/google-ads";
import {
  getAnalyticsSessionIdForBooking,
  trackWebsiteVisit,
} from "./client";

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState({}, "", "/");
  window.gtag = vi.fn();
  ingested.length = 0;
});

describe("versioned measurement consent", () => {
  it("does not treat the old advertising choice as v2 analytics consent", () => {
    window.localStorage.setItem("nst-ad-consent", "accepted");
    expect(getStoredMeasurementConsent()).toBeNull();
    expect(getAnalyticsSessionIdForBooking()).toBeUndefined();
    trackWebsiteVisit();
    expect(window.sessionStorage.length).toBe(0);
  });

  it("creates a random session only after analytics consent", () => {
    expect(getAnalyticsSessionIdForBooking()).toBeUndefined();
    setMeasurementConsent(true, false);
    const sessionId = getAnalyticsSessionIdForBooking();
    expect(sessionId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(getStoredMeasurementConsent()).toMatchObject({
      analytics: true,
      advertising: false,
    });
  });

  it("clears the session and queue immediately on reset", () => {
    setMeasurementConsent(true, true);
    getAnalyticsSessionIdForBooking();
    window.sessionStorage.setItem("nst-analytics-queue-v2", "[{}]");
    resetMeasurementConsent();
    expect(window.sessionStorage.getItem("nst-analytics-session-v2")).toBeNull();
    expect(window.sessionStorage.getItem("nst-analytics-queue-v2")).toBeNull();
    expect(getStoredMeasurementConsent()).toBeNull();
  });

  it("sends only classified acquisition after consent and discards unsafe values", async () => {
    window.history.replaceState(
      {},
      "",
      "/contact-us?gclid=private-click-id&utm_campaign=arbitrary-private-value",
    );
    setMeasurementConsent(true, false);
    trackWebsiteVisit();
    await vi.waitFor(() => expect(ingested.length).toBe(1));
    const serialized = JSON.stringify(ingested[0]);
    expect(serialized).not.toContain("private-click-id");
    expect(serialized).not.toContain("arbitrary-private-value");
    expect(serialized).not.toContain("contact-us");
    expect(serialized).toContain('"source":"google_ads"');
    expect(serialized).toContain('"campaign":"campaign_not_provided"');
    expect(serialized).toContain('"landingCategory":"contact"');
  });
});
