import { describe, expect, it } from "vitest";
import { calculateVeloraFare, DEFAULT_VELORA_FARE } from "../../../../functions/src/velora-pricing";

describe("Velora dispatch pricing", () => {
  const pickup = {
    distanceKm: 1,
    vehicle: "Premium",
    passengerCount: 2,
    babySeat: true,
    airportDirection: "pickup" as const,
    airportTerminalId: "t1-international",
    config: DEFAULT_VELORA_FARE,
  };

  it("applies the pickup minimum, night surcharge and toll in cents", () => {
    expect(calculateVeloraFare({ ...pickup, minuteOfDay: 60 })).toMatchObject({
      applicableMinimumFareCents: 4500,
      eveningSurchargeCents: 900,
      airportPickupTollCents: 625,
      finalFareCents: 6025,
    });
    expect(calculateVeloraFare({ ...pickup, minuteOfDay: 360 }).finalFareCents).toBe(5125);
  });

  it("uses the Velora vehicle and additional passenger rates", () => {
    const trip = { ...pickup, distanceKm: 20, airportDirection: null, airportTerminalId: null, minuteOfDay: 720, babySeat: false };
    const four = calculateVeloraFare({ ...trip, vehicle: "Maxi", passengerCount: 4 });
    const six = calculateVeloraFare({ ...trip, vehicle: "Maxi", passengerCount: 6 });
    expect(six.finalFareCents - four.finalFareCents).toBe(1800);
  });
});
