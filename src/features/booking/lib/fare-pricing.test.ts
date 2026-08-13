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
  isRecognizedSydneyAirportLocation,
} from "./airport-fare";
import {
  calculateFareBreakdown,
  isOnlinePaymentAvailable,
  ONLINE_AUTHORIZATION_MAX_MS,
} from "../store/booking-store";
import type { Location } from "../types/booking";
import { normalizeCompanyContent } from "../../company-content/content";
import { calculateFareAmounts } from "../../../../functions/src/fare-pricing";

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
  });
});

describe("distance-based fare adjustment and cent precision", () => {
  const adjustableFareConfig = {
    ...DEFAULT_FARE_CONFIG,
    fareMultiplier: 1.5,
    shortTripFareMultiplier: 0.5,
    standardMinimumFare: 0,
    airportPickupMinimumFare: 0,
    airportDropoffMinimumFare: 0,
    eveningPricingEnabled: false,
  };

  function fareAtDistance(routeDistanceKm: number) {
    return calculateFareBreakdown({
      pickup: cityPickup,
      destination: cityDestination,
      fixedPrice: true,
      routeDistanceKm,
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

  it("uses the short-trip adjustment through exactly 12.0 km", () => {
    expect(fareAtDistance(11.9)).toMatchObject({
      distanceBand: "up_to_12_km",
      appliedFareMultiplier: 0.5,
    });
    expect(fareAtDistance(12)).toMatchObject({
      distanceBand: "up_to_12_km",
      appliedFareMultiplier: 0.5,
    });
  });

  it("uses only the long-trip adjustment immediately above 12.0 km", () => {
    const fare = fareAtDistance(12.0001);

    expect(fare).toMatchObject({
      distanceBand: "over_12_km",
      appliedFareMultiplier: 1.5,
    });
    expect(fare?.finalFareCents).toBe(fare?.calculatedFareCents);
  });

  it("keeps calculated fares to cents instead of rounding to whole dollars", () => {
    const fare = calculateFareBreakdown({
      pickup: cityPickup,
      destination: cityDestination,
      fixedPrice: true,
      routeDistanceKm: 12.3,
      vehicle: "Sedan",
      passengerCount: 1,
      luggage: 0,
      babySeat: false,
      fareConfig: {
        ...adjustableFareConfig,
        fareMultiplier: 1,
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

    expect(legacy.shortTripFareMultiplier).toBe(1.2);
    expect(legacy.standardMinimumFare).toBe(38);
    expect(legacy.airportPickupMinimumFare).toBe(45);
    expect(legacy.airportDropoffMinimumFare).toBe(40);
  });

  it("normalizes editable minimums to cents within the Admin range", () => {
    expect(normalizeMinimumFare(38.456, 38)).toBe(38.46);
    expect(normalizeMinimumFare(-1, 38)).toBe(0);
    expect(normalizeMinimumFare(1_001, 38)).toBe(1_000);
  });

  it("matches the authoritative server calculation for the same decimal route", () => {
    const fareConfig = {
      ...DEFAULT_FARE_CONFIG,
      fareMultiplier: 1.15,
      shortTripFareMultiplier: 0.85,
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
        distanceKm: 12.3,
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
      isRecognizedSydneyAirportLocation({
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
      .toContain("12.0 km");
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
