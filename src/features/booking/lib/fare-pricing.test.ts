import { describe, expect, it } from "vitest";
import {
  DEFAULT_FARE_CONFIG,
  isEveningFareActive,
  isMinuteInFareWindow,
  normalizeFareConfig,
  normalizeMinimumFare,
  parseSydneyDateTimeLocal,
  toSydneyDateTimeLocalValue,
} from "./fare-config";
import {
  deriveAirportDirection,
  isActiveAirportTerminalId,
  isRecognizedAirportLocation,
} from "./airport-fare";
import {
  calculateFareBreakdown,
  isOnlinePaymentAvailable,
  ONLINE_AUTHORIZATION_MAX_MS,
} from "../store/booking-store";
import type { Location } from "../types/booking";
import { normalizeCompanyContent } from "../../company-content/content";
import {
  calculateFareAmounts,
  calculateCumulativeRefundAllocation,
  calculateFareEstimateRange,
  calculateOnlinePaymentAmounts,
  getDistanceAdjustment,
} from "../../../../functions/src/fare-pricing";

const cityPickup: Location = {
  id: "city",
  label: "Sydney CBD",
  address: "Sydney NSW, Australia",
  lat: -33.8688,
  lng: 151.2093,
};
const cityDestination: Location = {
  id: "north-sydney",
  label: "North Sydney",
  address: "North Sydney NSW, Australia",
  lat: -33.839,
  lng: 151.207,
};
const airport: Location = {
  id: "sydney-airport",
  label: "Sydney Airport",
  address: "Sydney Airport, Mascot NSW, Australia",
  lat: -33.9399,
  lng: 151.1753,
};
// A geocoded WSI terminal: Google returns a place id, so only the coordinates identify it.
const westernSydneyAirport: Location = {
  id: "google-place-wsi",
  label: "Western Sydney International Airport",
  address: "Western Sydney International Airport, 40 Nancy Drive, Luddenham NSW 2745, Australia",
  lat: -33.887206,
  lng: 150.7199018,
};
const penrith: Location = {
  id: "penrith",
  label: "Penrith",
  address: "Penrith NSW 2750, Australia",
  lat: -33.7507,
  lng: 150.6877,
};

function minimumFare(
  pickup: Location,
  destination: Location,
  scheduledAt = "2026-07-19T12:00",
) {
  return calculateFareBreakdown({
    pickup,
    destination,
    fixedPrice: true,
    routeDistanceKm: 0,
    vehicle: "Sedan",
    passengerCount: 1,
    luggage: 0,
    babySeat: false,
    fareConfig: DEFAULT_FARE_CONFIG,
    bookingType: "later",
    scheduledAt,
    airportTerminalId: null,
  });
}

describe("fare minimums and night percentage", () => {
  it("does not add a surcharge solely because a booking is scheduled for later", () => {
    const daytimeConfig = {
      ...DEFAULT_FARE_CONFIG,
      eveningPricingEnabled: false,
    };
    const sharedInputs = {
      pickup: cityPickup,
      destination: cityDestination,
      fixedPrice: true,
      routeDistanceKm: 10,
      vehicle: "Sedan",
      passengerCount: 1 as const,
      luggage: 0 as const,
      babySeat: false,
      fareConfig: daytimeConfig,
      scheduledAt: "2026-07-19T12:00",
      airportTerminalId: null,
    };

    const nowFare = calculateFareBreakdown({ ...sharedInputs, bookingType: "now" });
    const laterFare = calculateFareBreakdown({ ...sharedInputs, bookingType: "later" });

    expect(laterFare?.finalFareCents).toBe(nowFare?.finalFareCents);
  });

  it("enforces the standard, airport pickup, and airport drop-off daytime minimums", () => {
    expect(minimumFare(cityPickup, cityDestination)?.finalFareCents).toBe(3800);
    // Airport pickup adds the default $6.25 toll on top of the $45 minimum.
    expect(minimumFare(airport, cityDestination)?.finalFareCents).toBe(5125);
    expect(minimumFare(cityPickup, airport)?.finalFareCents).toBe(4000);
  });

  it("adds the default 20% once after each applicable minimum", () => {
    expect(minimumFare(cityPickup, cityDestination, "2026-07-19T20:00")?.finalFareCents).toBe(
      4560,
    );
    // Airport pickup: $45 minimum + 20% night ($9) + $6.25 toll = $60.25.
    expect(minimumFare(airport, cityDestination, "2026-07-19T20:00")?.finalFareCents).toBe(
      6025,
    );
    expect(minimumFare(cityPickup, airport, "2026-07-19T20:00")?.finalFareCents).toBe(
      4800,
    );
  });

  it("applies the airport pickup toll only to pickups, not drop-offs or city trips", () => {
    expect(minimumFare(airport, cityDestination)?.airportPickupTollCents).toBe(625);
    expect(minimumFare(cityPickup, airport)?.airportPickupTollCents).toBe(0);
    expect(minimumFare(cityPickup, cityDestination)?.airportPickupTollCents).toBe(0);
  });

  it("uses pickup when both endpoints are recognized as airport locations", () => {
    expect(deriveAirportDirection(airport, airport)).toBe("pickup");
    expect(deriveAirportDirection(airport, westernSydneyAirport)).toBe("pickup");
    expect(deriveAirportDirection(westernSydneyAirport, airport)).toBe("pickup");
  });

  it("gives Western Sydney Airport the same airport minimums and pickup toll", () => {
    expect(minimumFare(westernSydneyAirport, penrith)?.finalFareCents).toBe(5125);
    expect(minimumFare(westernSydneyAirport, penrith)?.airportPickupTollCents).toBe(625);
    expect(minimumFare(penrith, westernSydneyAirport)?.finalFareCents).toBe(4000);
    expect(minimumFare(penrith, westernSydneyAirport)?.airportPickupTollCents).toBe(0);
  });

  it("recognizes WSI by terminal id, preset id and coordinates, but not the nearby suburbs", () => {
    expect(isActiveAirportTerminalId("wsi-terminal")).toBe(true);
    expect(isActiveAirportTerminalId("t1-international")).toBe(true);
    expect(isActiveAirportTerminalId("wsi-t2")).toBe(false);
    expect(
      isRecognizedAirportLocation({ ...penrith, id: "terminal-wsi-terminal" }),
    ).toBe(true);
    expect(
      isRecognizedAirportLocation({ ...penrith, id: "western-sydney-airport" }),
    ).toBe(true);
    expect(isRecognizedAirportLocation(westernSydneyAirport)).toBe(true);
    // Luddenham Public School, in the village ~2.7 km west of the terminal.
    expect(
      isRecognizedAirportLocation({ ...penrith, id: "luddenham", lat: -33.8811407, lng: 150.6918408 }),
    ).toBe(false);
    expect(isRecognizedAirportLocation(penrith)).toBe(false);
  });
});

describe("distance-based fare adjustment and cent precision", () => {
  const adjustableFareConfig = {
    ...DEFAULT_FARE_CONFIG,
    under12FareMultiplier: 0.65,
    over20FareMultiplier: 0.8,
    over35FareMultiplier: 1.2,
    over60FareMultiplier: 1.5,
    standardMinimumFare: 0,
    airportPickupMinimumFare: 0,
    airportDropoffMinimumFare: 0,
    eveningPricingEnabled: false,
  };

  function fareAtDistance(routeDistanceMeters: number) {
    return calculateFareBreakdown({
      pickup: cityPickup,
      destination: cityDestination,
      fixedPrice: true,
      routeDistanceKm: routeDistanceMeters / 1_000,
      routeDistanceMeters,
      vehicle: "Sedan",
      passengerCount: 1,
      luggage: 0,
      babySeat: false,
      fareConfig: adjustableFareConfig,
      bookingType: "later",
      scheduledAt: "2026-07-19T12:00",
      airportTerminalId: null,
    });
  }

  it.each([
    [11_999, "under_12_km", 0.65],
    [12_000, "up_to_20_km", 1],
    [20_000, "up_to_20_km", 1],
    [20_001, "over_20_to_35_km", 0.8],
    [35_000, "over_20_to_35_km", 0.8],
    [35_001, "over_35_to_60_km", 1.2],
    [60_000, "over_35_to_60_km", 1.2],
    [60_001, "over_60_km", 1.5],
  ] as const)("uses exactly one distance adjustment at %i metres", (metres, band, multiplier) => {
    expect(fareAtDistance(metres)).toMatchObject({
      distanceBand: band,
      appliedFareMultiplier: multiplier,
    });
    expect(getDistanceAdjustment(metres, adjustableFareConfig)).toEqual({
      distanceBand: band,
      appliedFareMultiplier: multiplier,
    });
  });

  it("keeps calculated fares to cents instead of rounding to whole dollars", () => {
    const fare = calculateFareBreakdown({
      pickup: cityPickup,
      destination: cityDestination,
      fixedPrice: true,
      routeDistanceKm: 12.3,
      routeDistanceMeters: 12_300,
      vehicle: "Sedan",
      passengerCount: 1,
      luggage: 0,
      babySeat: false,
      fareConfig: {
        ...adjustableFareConfig,
        over20FareMultiplier: 1,
      },
      bookingType: "later",
      scheduledAt: "2026-07-19T12:00",
      airportTerminalId: null,
    });

    expect(fare?.calculatedFareCents).toBe(5769);
    expect(fare?.finalFareCents).toBe(5769);
  });

  it("uses independently configured minimum fares with cent precision", () => {
    const fareConfig = {
      ...DEFAULT_FARE_CONFIG,
      standardMinimumFare: 38.55,
      airportPickupMinimumFare: 45.25,
      airportDropoffMinimumFare: 40.75,
      eveningPricingEnabled: false,
    };
    const withMinimum = (pickup: Location, destination: Location) =>
      calculateFareBreakdown({
        pickup,
        destination,
        fixedPrice: true,
        routeDistanceKm: 0,
        vehicle: "Sedan",
        passengerCount: 1,
        luggage: 0,
        babySeat: false,
        fareConfig,
        bookingType: "later",
        scheduledAt: "2026-07-19T12:00",
        airportTerminalId: null,
      });

    expect(withMinimum(cityPickup, cityDestination)?.finalFareCents).toBe(3855);
    expect(withMinimum(airport, cityDestination)?.finalFareCents).toBe(5150);
    expect(withMinimum(cityPickup, airport)?.finalFareCents).toBe(4075);
  });

  it("normalizes legacy settings without requiring a backfill", () => {
    const legacy = normalizeFareConfig({ fareMultiplier: 1.2 });

    expect(legacy.under12FareMultiplier).toBe(1);
    expect(legacy.over20FareMultiplier).toBe(1.2);
    expect(legacy.over35FareMultiplier).toBe(1.2);
    expect(legacy.over60FareMultiplier).toBe(1.2);
    expect(legacy.standardMinimumFare).toBe(38);
    expect(legacy.airportPickupMinimumFare).toBe(45);
    expect(legacy.airportDropoffMinimumFare).toBe(40);
  });

  it("normalizes valid and invalid under-12 multipliers safely", () => {
    expect(normalizeFareConfig({ under12FareMultiplier: 0.75 }).under12FareMultiplier).toBe(0.75);
    expect(normalizeFareConfig({ under12FareMultiplier: "invalid" }).under12FareMultiplier).toBe(1);
    expect(normalizeFareConfig({ under12FareMultiplier: 2 }).under12FareMultiplier).toBe(1.5);
  });

  it("defaults the surcharge to 5% and clamps it to the legal configuration maximum", () => {
    expect(normalizeFareConfig({}).onlinePaymentSurchargePercent).toBe(5);
    expect(normalizeFareConfig({ onlinePaymentSurchargePercent: 8 }).onlinePaymentSurchargePercent)
      .toBe(5);
    expect(normalizeFareConfig({ onlinePaymentSurchargePercent: -1 }).onlinePaymentSurchargePercent)
      .toBe(0);
    expect(normalizeFareConfig({ onlinePaymentSurchargeEnabled: false }).onlinePaymentSurchargeEnabled)
      .toBe(false);
  });

  it("normalizes editable minimums to cents within the Admin range", () => {
    expect(normalizeMinimumFare(38.456, 38)).toBe(38.46);
    expect(normalizeMinimumFare(-1, 38)).toBe(0);
    expect(normalizeMinimumFare(1_001, 38)).toBe(1_000);
  });

  it("matches the authoritative server calculation for the same decimal route", () => {
    const fareConfig = {
      ...DEFAULT_FARE_CONFIG,
      over20FareMultiplier: 1.15,
      over35FareMultiplier: 0.85,
    };
    const clientFare = calculateFareBreakdown({
      pickup: airport,
      destination: cityDestination,
      fixedPrice: true,
      routeDistanceKm: 12.3,
      vehicle: "Maxi",
      passengerCount: 5,
      luggage: 0,
      babySeat: true,
      fareConfig,
      bookingType: "later",
      scheduledAt: "2026-07-19T20:00",
      airportTerminalId: "t1-international",
    });
    const serverFare = calculateFareAmounts(
      {
        distanceMeters: 12_300,
        fixedPrice: true,
        vehicle: "Maxi",
        passengerCount: 5,
        babySeat: true,
        airportDirection: "pickup",
        eveningPricingApplied: true,
      },
      fareConfig,
    );

    expect(clientFare).toMatchObject(serverFare);
  });

  it("keeps the WSI terminal id and matches the server for a Western Sydney Airport pickup", () => {
    const clientFare = calculateFareBreakdown({
      pickup: westernSydneyAirport,
      destination: penrith,
      fixedPrice: true,
      routeDistanceKm: 21.4,
      vehicle: "Sedan",
      passengerCount: 2,
      luggage: 2,
      babySeat: false,
      fareConfig: DEFAULT_FARE_CONFIG,
      bookingType: "later",
      scheduledAt: "2026-11-03T10:00",
      airportTerminalId: "wsi-terminal",
    });
    const serverFare = calculateFareAmounts(
      {
        distanceMeters: 21_400,
        fixedPrice: true,
        vehicle: "Sedan",
        passengerCount: 2,
        babySeat: false,
        airportDirection: "pickup",
        eveningPricingApplied: false,
      },
      DEFAULT_FARE_CONFIG,
    );

    expect(clientFare).toMatchObject(serverFare);
    expect(clientFare?.airportDirection).toBe("pickup");
    expect(clientFare?.airportTerminalId).toBe("wsi-terminal");
  });
});

describe("dynamic fare estimates and online surcharge", () => {
  it.each([
    [2_000, 1_900, 2_100],
    [3_800, 3_600, 4_000],
    [4_999, 4_700, 5_300],
    [5_000, 4_500, 5_500],
    [9_840, 9_000, 10_500],
    [22_000, 20_500, 23_500],
  ])("creates a clean outward-rounded range for %i cents", (fare, lower, upper) => {
    const estimate = calculateFareEstimateRange(fare);
    expect(estimate).toMatchObject({ estimateLowerCents: lower, estimateUpperCents: upper });
    expect(estimate.estimateLowerCents).toBeLessThanOrEqual(fare);
    expect(estimate.estimateUpperCents).toBeGreaterThanOrEqual(fare);
  });

  it("rounds a 5% eligible online card surcharge once to the nearest cent", () => {
    expect(calculateOnlinePaymentAmounts(10_372, true, true, 5)).toEqual({
      rideFareCents: 10_372,
      onlinePaymentSurchargePercent: 5,
      onlinePaymentSurchargeCents: 519,
      paymentTotalCents: 10_891,
    });
    expect(calculateOnlinePaymentAmounts(10_372, false, true, 5).paymentTotalCents).toBe(10_372);
  });

  it("allocates repeated partial refunds from cumulative surcharge targets", () => {
    const first = calculateCumulativeRefundAllocation({
      originalRideFareCents: 10_372,
      originalSurchargeCents: 519,
      surchargePercent: 5,
      previousRideFareRefundCents: 0,
      previousSurchargeRefundCents: 0,
      requestedRideFareRefundCents: 3_333,
      fullRefund: false,
    });
    expect(first).toMatchObject({
      rideFareRefundCents: 3_333,
      surchargeRefundCents: 167,
      grossRefundCents: 3_500,
    });
    const second = calculateCumulativeRefundAllocation({
      originalRideFareCents: 10_372,
      originalSurchargeCents: 519,
      surchargePercent: 5,
      previousRideFareRefundCents: first.cumulativeRideFareRefundCents,
      previousSurchargeRefundCents: first.cumulativeSurchargeRefundCents,
      requestedRideFareRefundCents: 3_333,
      fullRefund: false,
    });
    expect(second.surchargeRefundCents).toBe(166);
    const final = calculateCumulativeRefundAllocation({
      originalRideFareCents: 10_372,
      originalSurchargeCents: 519,
      surchargePercent: 5,
      previousRideFareRefundCents: second.cumulativeRideFareRefundCents,
      previousSurchargeRefundCents: second.cumulativeSurchargeRefundCents,
      requestedRideFareRefundCents: 0,
      fullRefund: true,
    });
    expect(final.remainingRideFareCents).toBe(0);
    expect(final.remainingSurchargeCents).toBe(0);
    expect(first.surchargeRefundCents + second.surchargeRefundCents + final.surchargeRefundCents)
      .toBe(519);
  });
});

describe("night window and Sydney time", () => {
  it("includes the start, excludes the end, and supports overnight windows", () => {
    expect(isMinuteInFareWindow(17 * 60 + 59, "18:00", "06:00")).toBe(false);
    expect(isMinuteInFareWindow(18 * 60, "18:00", "06:00")).toBe(true);
    expect(isMinuteInFareWindow(5 * 60 + 59, "18:00", "06:00")).toBe(true);
    expect(isMinuteInFareWindow(6 * 60, "18:00", "06:00")).toBe(false);
  });

  it("uses a scheduled Sydney wall-clock value without the device timezone", () => {
    expect(
      isEveningFareActive(DEFAULT_FARE_CONFIG, "later", "2026-07-19T18:00"),
    ).toBe(true);
    const instant = parseSydneyDateTimeLocal("2026-07-19T18:00");
    expect(instant).not.toBeNull();
    expect(toSydneyDateTimeLocalValue(instant!)).toBe("2026-07-19T18:00");
  });

  it("does not classify airport-like free text without a recognized location", () => {
    expect(
      isRecognizedAirportLocation({
        ...cityPickup,
        id: "manual-airport-hotel",
        label: "Sydney Airport Hotel",
        address: "Sydney Airport Hotel",
      }),
    ).toBe(false);
  });
});

describe("policy and payment transparency safeguards", () => {
  it("replaces a stored legacy fare section and supplies the new policy pages", () => {
    const content = normalizeCompanyContent({
      pages: {
        terms: {
          sections: [
            {
              id: "fares-payment",
              heading: "Old fare policy",
              body: "Only an old minimum applies.",
            },
          ],
        },
      },
    });

    const fareTerms = content.pages.terms.sections.find(
      (section) => section.id === "fares-payment",
    );
    expect(fareTerms?.body).toContain("$45");
    expect(fareTerms?.body).toContain("$38");
    expect(content.pages.fare.sections.find((section) => section.id === "fare-calculation")?.body)
      .toContain("20,000 metres");
    expect(content.pages.fare.sections.length).toBeGreaterThan(0);
    expect(content.pages.payment.sections.length).toBeGreaterThan(0);
    expect(content.pages.cookies.sections.length).toBeGreaterThan(0);
  });

  it("limits online authorization to pickups within six days", () => {
    const now = Date.UTC(2026, 6, 19, 0, 0);
    const withinWindow = toSydneyDateTimeLocalValue(
      new Date(now + ONLINE_AUTHORIZATION_MAX_MS - 60_000),
    );
    const outsideWindow = toSydneyDateTimeLocalValue(
      new Date(now + ONLINE_AUTHORIZATION_MAX_MS + 24 * 60 * 60 * 1000),
    );

    expect(isOnlinePaymentAvailable("later", withinWindow, now)).toBe(true);
    expect(isOnlinePaymentAvailable("later", outsideWindow, now)).toBe(false);
  });
});
