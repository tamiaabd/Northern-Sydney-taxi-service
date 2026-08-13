export const SHORT_TRIP_MAX_DISTANCE_KM = 12;

const DEFAULT_VEHICLE_NAME = "Sedan";
const BABY_SEAT_SURCHARGE_CENTS = 1_200;
const EXTRA_PASSENGER_FARE_RATIO = 0.1;
const SERVICE_PRICE_MULTIPLIERS: Record<string, number> = {
  Sedan: 0.9,
  Premium: 1.17,
  Maxi: 1.26,
  "Wheelchair accessible taxi": 2.34,
  "11 seater": 1.8,
  // Legacy aliases kept so in-flight clients resolve to the same prices.
  Standard: 0.9,
  "Wheel chair": 2.34,
  "11 seeter": 1.8,
};
const INCLUDED_PASSENGERS_BY_VEHICLE: Record<string, number> = {
  Maxi: 4,
  "11 seater": 8,
  "11 seeter": 8,
};

export type FareDistanceBand = "up_to_12_km" | "over_12_km";
export type FareAirportDirection = "pickup" | "dropoff" | null;

export interface FarePricingConfig {
  fareMultiplier: number;
  shortTripFareMultiplier: number;
  standardMinimumFare: number;
  airportPickupMinimumFare: number;
  airportDropoffMinimumFare: number;
  eveningSurchargePercent: number;
  airportPickupToll: number;
}

export interface FarePricingInput {
  distanceKm: number;
  fixedPrice: boolean;
  vehicle: string;
  passengerCount: number;
  babySeat: boolean;
  airportDirection: FareAirportDirection;
  eveningPricingApplied: boolean;
}

export interface FarePricingResult {
  calculatedFareCents: number;
  applicableMinimumFareCents: number;
  minimumAdjustmentCents: number;
  eveningSurchargeCents: number;
  airportPickupTollCents: number;
  finalFareCents: number;
  distanceBand: FareDistanceBand;
  appliedFareMultiplier: number;
}

function estimateFareForDistanceCents(distanceKm: number, fixedPrice: boolean) {
  const baseFare = 12.4;
  const premiumKmRate = 3.35;
  const bookingFee = fixedPrice ? 5.75 : 3.2;
  const fixedPriceBuffer = fixedPrice ? 1.08 : 1;

  return Math.round(
    (baseFare + distanceKm * premiumKmRate + bookingFee) * fixedPriceBuffer * 100,
  );
}

function getServicePriceMultiplier(vehicle: string) {
  return SERVICE_PRICE_MULTIPLIERS[vehicle] ?? SERVICE_PRICE_MULTIPLIERS[DEFAULT_VEHICLE_NAME];
}

function getExtraPassengerSurchargeCents(
  vehicle: string,
  passengerCount: number,
  baseDistanceFareCents: number,
) {
  const includedPassengers = INCLUDED_PASSENGERS_BY_VEHICLE[vehicle];

  if (!includedPassengers) {
    return 0;
  }

  const extraPassengers = Math.max(0, passengerCount - includedPassengers);
  return Math.round(extraPassengers * baseDistanceFareCents * EXTRA_PASSENGER_FARE_RATIO);
}

export function calculateFareAmounts(
  input: FarePricingInput,
  config: FarePricingConfig,
): FarePricingResult {
  const distanceFareCents = estimateFareForDistanceCents(input.distanceKm, input.fixedPrice);
  const baseFareCents = Math.round(
    distanceFareCents * getServicePriceMultiplier(input.vehicle),
  );
  const extraPassengerSurchargeCents = getExtraPassengerSurchargeCents(
    input.vehicle,
    input.passengerCount,
    distanceFareCents,
  );
  const babySeatSurchargeCents = input.babySeat ? BABY_SEAT_SURCHARGE_CENTS : 0;
  const distanceBand: FareDistanceBand =
    input.distanceKm <= SHORT_TRIP_MAX_DISTANCE_KM ? "up_to_12_km" : "over_12_km";
  const appliedFareMultiplier =
    distanceBand === "up_to_12_km"
      ? config.shortTripFareMultiplier
      : config.fareMultiplier;
  const adjustedFareCents = Math.round(
    (baseFareCents + extraPassengerSurchargeCents + babySeatSurchargeCents) *
      appliedFareMultiplier,
  );
  const applicableMinimumFareCents = Math.round(
    (input.airportDirection === "pickup"
      ? config.airportPickupMinimumFare
      : input.airportDirection === "dropoff"
        ? config.airportDropoffMinimumFare
        : config.standardMinimumFare) * 100,
  );
  const fareAfterMinimumCents = Math.max(adjustedFareCents, applicableMinimumFareCents);
  const eveningSurchargeCents = input.eveningPricingApplied
    ? Math.round((fareAfterMinimumCents * config.eveningSurchargePercent) / 100)
    : 0;
  const airportPickupTollCents =
    input.airportDirection === "pickup" ? Math.round(config.airportPickupToll * 100) : 0;

  return {
    calculatedFareCents: adjustedFareCents,
    applicableMinimumFareCents,
    minimumAdjustmentCents: Math.max(0, applicableMinimumFareCents - adjustedFareCents),
    eveningSurchargeCents,
    airportPickupTollCents,
    finalFareCents:
      fareAfterMinimumCents + eveningSurchargeCents + airportPickupTollCents,
    distanceBand,
    appliedFareMultiplier,
  };
}
