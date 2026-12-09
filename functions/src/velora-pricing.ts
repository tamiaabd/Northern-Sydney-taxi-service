export const VELORA_FARE_COLLECTION = "privateFareSettings";
export const VELORA_FARE_DOCUMENT = "fare_velora";

export interface VeloraFareConfig {
  fareMultiplier: number;
  eveningPricingEnabled: boolean;
  eveningSurchargePercent: number;
  eveningStartTime: string;
  eveningEndTime: string;
  airportPickupToll: number;
}

export const DEFAULT_VELORA_FARE: VeloraFareConfig = {
  fareMultiplier: 1,
  eveningPricingEnabled: true,
  eveningSurchargePercent: 20,
  eveningStartTime: "18:00",
  eveningEndTime: "06:00",
  airportPickupToll: 6.25,
};

export const VELORA_VEHICLE_CAPACITY: Readonly<Record<string, number>> = {
  Sedan: 4,
  Premium: 4,
  Maxi: 7,
  "Wheelchair accessible taxi": 7,
  "11 seater": 11,
};

const vehicleMultipliers: Readonly<Record<string, number>> = {
  Sedan: 0.9,
  Premium: 1.17,
  Maxi: 1.26,
  "Wheelchair accessible taxi": 2.34,
  "11 seater": 1.8,
};

const includedPassengers: Readonly<Partial<Record<string, number>>> = { Maxi: 4, "11 seater": 8 };

function minutes(time: string) {
  const [hours, mins] = time.split(":").map(Number);
  return hours * 60 + mins;
}

export function calculateVeloraFare(input: {
  distanceKm: number;
  vehicle: string;
  passengerCount: number;
  babySeat: boolean;
  airportDirection: "pickup" | "dropoff" | null;
  airportTerminalId: string | null;
  minuteOfDay: number;
  config: VeloraFareConfig;
}) {
  const { config, airportDirection, minuteOfDay } = input;
  // Preserve Velora's fixed-fare calculation for dispatch estimates.
  const distanceFare = Math.round((12.4 + input.distanceKm * 3.35 + 5.75) * 1.08);
  const vehicleFare = Math.round(distanceFare * vehicleMultipliers[input.vehicle]);
  const included = includedPassengers[input.vehicle] ?? input.passengerCount;
  const extraPassengerFare = Math.round(Math.max(0, input.passengerCount - included) * distanceFare * 0.1);
  const adjustedFare = Math.round((vehicleFare + extraPassengerFare + (input.babySeat ? 12 : 0)) * config.fareMultiplier);
  const minimum = airportDirection === "pickup" ? 45 : airportDirection === "dropoff" ? 40 : 30;
  const fareAfterMinimum = Math.max(adjustedFare, minimum);
  const start = minutes(config.eveningStartTime);
  const end = minutes(config.eveningEndTime);
  const inWindow = start < end ? minuteOfDay >= start && minuteOfDay < end : minuteOfDay >= start || minuteOfDay < end;
  const eveningPricingApplied = config.eveningPricingEnabled && inWindow;
  const eveningSurcharge = eveningPricingApplied ? Math.round(fareAfterMinimum * config.eveningSurchargePercent / 100) : 0;
  const airportTollCents = airportDirection === "pickup" ? Math.round(config.airportPickupToll * 100) : 0;

  return {
    calculatedFareCents: adjustedFare * 100,
    applicableMinimumFareCents: minimum * 100,
    minimumAdjustmentCents: (fareAfterMinimum - adjustedFare) * 100,
    eveningSurchargeCents: eveningSurcharge * 100,
    airportPickupTollCents: airportTollCents,
    finalFareCents: (fareAfterMinimum + eveningSurcharge) * 100 + airportTollCents,
    airportDirection,
    airportTerminalId: airportDirection ? input.airportTerminalId : null,
    eveningPricingApplied,
    eveningSurchargePercent: eveningPricingApplied ? config.eveningSurchargePercent : 0,
    eveningStartTime: eveningPricingApplied ? config.eveningStartTime : null,
    eveningEndTime: eveningPricingApplied ? config.eveningEndTime : null,
    appliedFareMultiplier: config.fareMultiplier,
  };
}

export type VeloraFareBreakdown = ReturnType<typeof calculateVeloraFare>;
