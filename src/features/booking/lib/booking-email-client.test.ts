import { describe, expect, it, vi } from "vitest";
import { createBookingEmailClientResolver } from "../../../../functions/src/booking-email-client";

function setup(airportTaxiKey = "airport-test-key", sharedKey = "shared-test-key") {
  const readSharedKey = vi.fn(() => sharedKey);
  const readAirportTaxiKey = vi.fn(() => airportTaxiKey);
  const createClient = vi.fn((apiKey: string) => ({ apiKey }));
  const resolve = createBookingEmailClientResolver({ readSharedKey, readAirportTaxiKey, createClient });
  return { resolve, readSharedKey, readAirportTaxiKey, createClient };
}

describe("booking email credential routing", () => {
  it("uses the dedicated domain credential for Airport Taxi", () => {
    const fixture = setup();
    expect(fixture.resolve("airport_taxi").apiKey).toBe("airport-test-key");
    expect(fixture.readSharedKey).not.toHaveBeenCalled();
  });

  it.each(["northern_silver_taxi", "silver_cab", undefined, "unknown"])(
    "preserves shared email delivery for %s bookings",
    (websiteId) => {
      const fixture = setup();
      expect(fixture.resolve(websiteId).apiKey).toBe("shared-test-key");
      expect(fixture.readAirportTaxiKey).not.toHaveBeenCalled();
    },
  );

  it("keeps both clients separate regardless of the first brand served", () => {
    const fixture = setup();
    const shared = fixture.resolve("silver_cab");
    const airport = fixture.resolve("airport_taxi");
    expect(airport).not.toBe(shared);
    expect(fixture.resolve("northern_silver_taxi")).toBe(shared);
    expect(fixture.resolve("airport_taxi")).toBe(airport);
    expect(fixture.createClient).toHaveBeenCalledTimes(2);
  });

  it("fails clearly if the dedicated key is missing instead of using an unauthorized sender", () => {
    const fixture = setup(" ");
    expect(() => fixture.resolve("airport_taxi")).toThrow("Airport Taxi Resend API key is not configured");
    expect(fixture.readSharedKey).not.toHaveBeenCalled();
    expect(fixture.createClient).not.toHaveBeenCalled();
    expect(fixture.resolve("silver_cab").apiKey).toBe("shared-test-key");
  });
});
