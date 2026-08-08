import { describe, expect, it } from "vitest";
import {
  buildFunnel,
  boundedSubmittedEnvelopeCount,
  browserEventDocumentId,
  calculateDataQualityStatus,
  changePercent,
  getSydneyDateRanges,
  hasAnalyticsPermission,
  parseBrowserEvent,
  operationalEventDocumentId,
  percent,
  toSydneyDate,
} from "../../../functions/src/analytics";
import { classifyLandingCategory, isAnalyticsSessionExpired } from "./client";
import { getGoogleConsentSettings } from "../../lib/google-ads";
import { defaultCompanyContent, normalizeCompanyContent } from "../company-content/content";

const now = new Date("2026-07-21T03:00:00.000Z");
const eventId = "b12c4c72-5772-4a20-a625-1767e0f44239";

describe("Sydney analytics dates", () => {
  it("uses Sydney calendar dates across the daylight-saving end", () => {
    expect(toSydneyDate(new Date("2026-04-04T15:30:00.000Z"))).toBe("2026-04-05");
    expect(toSydneyDate(new Date("2026-04-04T16:30:00.000Z"))).toBe("2026-04-05");
  });

  it("uses Sydney calendar dates across the daylight-saving start", () => {
    expect(toSydneyDate(new Date("2026-10-03T15:59:00.000Z"))).toBe("2026-10-04");
    expect(toSydneyDate(new Date("2026-10-03T16:01:00.000Z"))).toBe("2026-10-04");
  });

  it.each([7, 30, 90] as const)("creates an inclusive %s-day range and equal previous range", (days) => {
    const range = getSydneyDateRanges(days, now);
    expect(range.endDate).toBe("2026-07-21");
    expect(range.previousEndDate < range.startDate).toBe(true);
  });
});

describe("strict event privacy", () => {
  const validVisit = {
    schemaVersion: 2,
    eventId,
    type: "website_visited",
    occurredAt: now.toISOString(),
    acquisition: {
      source: "direct",
      campaign: "not_applicable",
      landingCategory: "homepage",
    },
  };

  it("accepts only safe categorical acquisition", () => {
    expect(parseBrowserEvent(validVisit, now).type).toBe("website_visited");
  });

  it("counts parseable rejected envelopes within the ingestion bound", () => {
    expect(boundedSubmittedEnvelopeCount({ events: [{}, {}, {}] })).toBe(3);
    expect(boundedSubmittedEnvelopeCount({ events: Array.from({ length: 50 }, () => ({})) })).toBe(20);
    expect(boundedSubmittedEnvelopeCount("unparseable")).toBe(1);
  });

  it.each(["name", "phone", "pickupAddress", "url", "query", "gclid", "notes"])(
    "rejects prohibited or unknown %s fields",
    (field) => {
      expect(() => parseBrowserEvent({ ...validVisit, [field]: "private" }, now)).toThrow(
        "Unknown field",
      );
    },
  );

  it("rejects arbitrary campaigns, landing values, and event types", () => {
    expect(() =>
      parseBrowserEvent(
        { ...validVisit, acquisition: { ...validVisit.acquisition, campaign: "user-input" } },
        now,
      ),
    ).toThrow("Invalid acquisition category");
    expect(() =>
      parseBrowserEvent(
        { ...validVisit, acquisition: { ...validVisit.acquisition, landingCategory: "/secret" } },
        now,
      ),
    ).toThrow("Invalid acquisition category");
    expect(() => parseBrowserEvent({ ...validVisit, type: "booking_submitted" }, now)).toThrow(
      "Invalid event type",
    );
  });

  it("enforces timestamp skew and funnel metadata", () => {
    expect(() =>
      parseBrowserEvent(
        { ...validVisit, occurredAt: new Date(now.getTime() - 24 * 60 * 60 * 1000 - 1).toISOString() },
        now,
      ),
    ).toThrow("accepted window");
    expect(() =>
      parseBrowserEvent(
        { ...validVisit, occurredAt: new Date(now.getTime() + 5 * 60 * 1000 + 1).toISOString() },
        now,
      ),
    ).toThrow("accepted window");
    expect(() =>
      parseBrowserEvent(
        {
          schemaVersion: 2,
          eventId,
          type: "funnel_step_viewed",
          occurredAt: now.toISOString(),
          scope: "allWebsite",
          stepKey: "contact_details",
        },
        now,
      ),
    ).toThrow("Funnel metadata");
    expect(() =>
      parseBrowserEvent({ ...validVisit, scope: "taxiBookings" }, now),
    ).toThrow("Website visit metadata");
  });
});

describe("conversion, funnel, and health rules", () => {
  it("uses event-level and operational deterministic idempotency keys", () => {
    const session = "41638059-675c-4f1e-8738-fdc02ace627f";
    expect(browserEventDocumentId(session, eventId)).toBe(
      browserEventDocumentId(session, eventId),
    );
    expect(browserEventDocumentId(session, eventId)).not.toBe(
      browserEventDocumentId(session, "bd67aff0-6149-469c-9998-a531cea3e41e"),
    );
    expect(operationalEventDocumentId("taxi:one:online_payment_captured")).toBe(
      operationalEventDocumentId("taxi:one:online_payment_captured"),
    );
    expect(operationalEventDocumentId("taxi:one:refund:re_1")).not.toBe(
      operationalEventDocumentId("taxi:one:refund:re_2"),
    );
  });

  it("returns zero for an empty conversion denominator", () => {
    expect(percent(12, 0)).toBe(0);
    expect(percent(1, 4)).toBe(25);
    expect(changePercent(12, 0)).toBeNull();
    expect(changePercent(12, 10)).toBe(20);
  });

  it("never returns a negative funnel drop-off and flags incomplete tracking", () => {
    const funnel = buildFunnel({ service_activated: 2, form_started: 5 });
    expect(funnel[1].dropOff).toBe(0);
    expect(funnel[1].incompleteTracking).toBe(true);
  });

  it("uses limited-traffic, rejection, heartbeat, and enabled thresholds", () => {
    expect(
      calculateDataQualityStatus({
        ingestionEnabled: true,
        reportingEnabled: true,
        heartbeatAgeMinutes: 30,
        acceptedEvents: 18,
        rejectedEvents: 1,
        reconciliationDriftRuns: 0,
      }),
    ).toMatchObject({ status: "Healthy", limitedTraffic: true });
    expect(
      calculateDataQualityStatus({
        ingestionEnabled: true,
        reportingEnabled: true,
        heartbeatAgeMinutes: 5,
        acceptedEvents: 98,
        rejectedEvents: 2,
        reconciliationDriftRuns: 0,
      }).status,
    ).toBe("Warning");
    expect(
      calculateDataQualityStatus({
        ingestionEnabled: true,
        reportingEnabled: true,
        heartbeatAgeMinutes: 31,
        acceptedEvents: 20,
        rejectedEvents: 0,
        reconciliationDriftRuns: 0,
      }).status,
    ).toBe("Warning");
    expect(
      calculateDataQualityStatus({
        ingestionEnabled: true,
        reportingEnabled: true,
        heartbeatAgeMinutes: 5,
        acceptedEvents: 18,
        rejectedEvents: 2,
        reconciliationDriftRuns: 0,
      }).status,
    ).toBe("Problem");
    expect(
      calculateDataQualityStatus({
        ingestionEnabled: true,
        reportingEnabled: true,
        heartbeatAgeMinutes: null,
        acceptedEvents: 20,
        rejectedEvents: 0,
        reconciliationDriftRuns: 0,
      }).status,
    ).toBe("Problem");
    expect(
      calculateDataQualityStatus({
        ingestionEnabled: false,
        reportingEnabled: true,
        heartbeatAgeMinutes: 5,
        acceptedEvents: 0,
        rejectedEvents: 0,
        reconciliationDriftRuns: 0,
      }).status,
    ).toBe("Problem");
  });
});

describe("consent, session, and fixed categories", () => {
  it("allows legacy admin view access but restricts technical details", () => {
    expect(hasAnalyticsPermission("admin", undefined, "analytics.view")).toBe(true);
    expect(hasAnalyticsPermission("admin", undefined, "analytics.technical")).toBe(false);
    expect(hasAnalyticsPermission("admin", ["analytics.view"], "analytics.view")).toBe(true);
    expect(hasAnalyticsPermission("admin", [], "analytics.view")).toBe(false);
    expect(hasAnalyticsPermission("super_admin", [], "analytics.technical")).toBe(true);
  });

  it("keeps analytics and advertising consent separate with the required dependency", () => {
    expect(getGoogleConsentSettings({ analytics: true, advertising: false })).toEqual({
      analytics_storage: "granted",
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
    });
    expect(getGoogleConsentSettings({ analytics: false, advertising: true })).toMatchObject({
      analytics_storage: "denied",
      ad_storage: "denied",
    });
  });

  it("rotates after 30 minutes and retains only fixed landing categories", () => {
    expect(isAnalyticsSessionExpired(0, 30 * 60 * 1000)).toBe(false);
    expect(isAnalyticsSessionExpired(0, 30 * 60 * 1000 + 1)).toBe(true);
    expect(classifyLandingCategory("/privacy-policy")).toBe("legal");
    expect(classifyLandingCategory("/anything/private?query=1")).toBe("other");
  });

  it("forces mandatory analytics disclosure over older managed policy content", () => {
    const content = normalizeCompanyContent({
      pages: {
        privacy: { sections: [{ id: "analytics-measurement", heading: "Old", body: "Old" }] },
        cookies: { sections: [{ id: "analytics-storage", heading: "Old", body: "Old" }] },
      },
    });
    const privacy = content.pages.privacy.sections.find((section) => section.id === "analytics-measurement");
    const cookies = content.pages.cookies.sections.find((section) => section.id === "analytics-storage");
    expect(privacy).toEqual(
      defaultCompanyContent.pages.privacy.sections.find(
        (section) => section.id === "analytics-measurement",
      ),
    );
    expect(cookies).toEqual(
      defaultCompanyContent.pages.cookies.sections.find(
        (section) => section.id === "analytics-storage",
      ),
    );
  });
});
