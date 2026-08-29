export const SHORT_TRIP_12_KM_METERS = 12_000;
export const LONG_DISTANCE_20_KM_METERS = 20_000;
export const LONG_DISTANCE_35_KM_METERS = 35_000;
export const LONG_DISTANCE_60_KM_METERS = 60_000;
export const FARE_ESTIMATE_VERSION = "fare_estimate_v1" as const;

const DEFAULT_VEHICLE_NAME = "Sedan";
const BABY_SEAT_SURCHARGE_CENTS = 1_200;
const EXTRA_PASSENGER_FARE_RATIO = 0.1;
const BASIS_POINTS_PER_WHOLE = 10_000;
const SERVICE_PRICE_MULTIPLIERS: Record<string, number> = {
  Sedan: 0.9,
  Premium: 1.17,
  Maxi: 1.26,
  "Wheelchair accessible taxi": 2.34,
  "11 seater": 1.8,
  Standard: 0.9,
  "Wheel chair": 2.34,
  "11 seeter": 1.8,
};
const INCLUDED_PASSENGERS_BY_VEHICLE: Record<string, number> = {
  Maxi: 4,
  "11 seater": 8,
  "11 seeter": 8,
};

export type FareDistanceBand =
  | "under_12_km"
  | "up_to_20_km"
  | "over_20_to_35_km"
  | "over_35_to_60_km"
  | "over_60_km";
export type FareAirportDirection = "pickup" | "dropoff" | null;

export interface FarePricingConfig {
  under12FareMultiplier: number;
  over20FareMultiplier: number;
  over35FareMultiplier: number;
  over60FareMultiplier: number;
  standardMinimumFare: number;
  airportPickupMinimumFare: number;
  airportDropoffMinimumFare: number;
  eveningSurchargePercent: number;
  airportPickupToll: number;
}

export interface FarePricingInput {
  distanceMeters: number;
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

export interface FareEstimateRange {
  estimateLowerCents: number;
  estimateUpperCents: number;
  estimateVersion: typeof FARE_ESTIMATE_VERSION;
}

export interface OnlinePaymentAmounts {
  rideFareCents: number;
  onlinePaymentSurchargePercent: number;
  onlinePaymentSurchargeCents: number;
  paymentTotalCents: number;
}

export interface RefundAllocation {
  rideFareRefundCents: number;
  surchargeRefundCents: number;
  grossRefundCents: number;
  cumulativeRideFareRefundCents: number;
  cumulativeSurchargeRefundCents: number;
  remainingRideFareCents: number;
  remainingSurchargeCents: number;
}

function estimateFareForDistanceCents(distanceMeters: number, fixedPrice: boolean) {
  const distanceKm = Math.max(0, Math.round(distanceMeters)) / 1_000;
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
  if (!includedPassengers) return 0;

  const extraPassengers = Math.max(0, passengerCount - includedPassengers);
  return Math.round(extraPassengers * baseDistanceFareCents * EXTRA_PASSENGER_FARE_RATIO);
}

export function getDistanceAdjustment(
  distanceMeters: number,
  config: Pick<
    FarePricingConfig,
    | "under12FareMultiplier"
    | "over20FareMultiplier"
    | "over35FareMultiplier"
    | "over60FareMultiplier"
  >,
): { distanceBand: FareDistanceBand; appliedFareMultiplier: number } {
  const metres = Math.max(0, Math.round(distanceMeters));

  if (metres < SHORT_TRIP_12_KM_METERS) {
    return { distanceBand: "under_12_km", appliedFareMultiplier: config.under12FareMultiplier };
  }
  if (metres <= LONG_DISTANCE_20_KM_METERS) {
    return { distanceBand: "up_to_20_km", appliedFareMultiplier: 1 };
  }
  if (metres <= LONG_DISTANCE_35_KM_METERS) {
    return { distanceBand: "over_20_to_35_km", appliedFareMultiplier: config.over20FareMultiplier };
  }
  if (metres <= LONG_DISTANCE_60_KM_METERS) {
    return { distanceBand: "over_35_to_60_km", appliedFareMultiplier: config.over35FareMultiplier };
  }
  return { distanceBand: "over_60_km", appliedFareMultiplier: config.over60FareMultiplier };
}

export function calculateFareAmounts(
  input: FarePricingInput,
  config: FarePricingConfig,
): FarePricingResult {
  const distanceFareCents = estimateFareForDistanceCents(input.distanceMeters, input.fixedPrice);
  const baseFareCents = Math.round(distanceFareCents * getServicePriceMultiplier(input.vehicle));
  const extraPassengerSurchargeCents = getExtraPassengerSurchargeCents(
    input.vehicle,
    input.passengerCount,
    distanceFareCents,
  );
  const babySeatSurchargeCents = input.babySeat ? BABY_SEAT_SURCHARGE_CENTS : 0;
  const { distanceBand, appliedFareMultiplier } = getDistanceAdjustment(input.distanceMeters, config);
  const adjustedFareCents = Math.round(
    (baseFareCents + extraPassengerSurchargeCents + babySeatSurchargeCents) * appliedFareMultiplier,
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
    finalFareCents: fareAfterMinimumCents + eveningSurchargeCents + airportPickupTollCents,
    distanceBand,
    appliedFareMultiplier,
  };
}

export function calculateFareEstimateRange(rideFareCents: number): FareEstimateRange {
  const exactFareCents = Math.max(0, Math.round(rideFareCents));
  const incrementCents = exactFareCents < 5_000 ? 100 : 500;
  const rawLowerCents = Math.floor((exactFareCents * 9_500) / BASIS_POINTS_PER_WHOLE);
  const rawUpperCents = Math.ceil((exactFareCents * 10_500) / BASIS_POINTS_PER_WHOLE);

  return {
    estimateLowerCents: Math.floor(rawLowerCents / incrementCents) * incrementCents,
    estimateUpperCents: Math.ceil(rawUpperCents / incrementCents) * incrementCents,
    estimateVersion: FARE_ESTIMATE_VERSION,
  };
}

export function calculateOnlinePaymentAmounts(
  rideFareCents: number,
  surchargeEligible: boolean,
  surchargeEnabled: boolean,
  surchargePercent: number,
): OnlinePaymentAmounts {
  const normalizedRideFareCents = Math.max(0, Math.round(rideFareCents));
  const appliedPercent =
    surchargeEligible && surchargeEnabled ? Math.max(0, Math.min(5, surchargePercent)) : 0;
  const onlinePaymentSurchargeCents = Math.round(
    (normalizedRideFareCents * appliedPercent) / 100,
  );

  return {
    rideFareCents: normalizedRideFareCents,
    onlinePaymentSurchargePercent: appliedPercent,
    onlinePaymentSurchargeCents,
    paymentTotalCents: normalizedRideFareCents + onlinePaymentSurchargeCents,
  };
}

export function calculateCumulativeRefundAllocation(input: {
  originalRideFareCents: number;
  originalSurchargeCents: number;
  surchargePercent: number;
  previousRideFareRefundCents: number;
  previousSurchargeRefundCents: number;
  requestedRideFareRefundCents: number;
  fullRefund: boolean;
}): RefundAllocation {
  const originalRideFareCents = Math.max(0, Math.round(input.originalRideFareCents));
  const originalSurchargeCents = Math.max(0, Math.round(input.originalSurchargeCents));
  const previousRideFareRefundCents = Math.max(
    0,
    Math.round(input.previousRideFareRefundCents),
  );
  const previousSurchargeRefundCents = Math.max(
    0,
    Math.round(input.previousSurchargeRefundCents),
  );
  const remainingRideFareBeforeRefund = Math.max(
    0,
    originalRideFareCents - previousRideFareRefundCents,
  );
  const rideFareRefundCents = input.fullRefund
    ? remainingRideFareBeforeRefund
    : Math.round(input.requestedRideFareRefundCents);
  if (rideFareRefundCents <= 0 || rideFareRefundCents > remainingRideFareBeforeRefund) {
    throw new RangeError("Refund exceeds the remaining ride fare.");
  }

  const cumulativeRideFareRefundCents = previousRideFareRefundCents + rideFareRefundCents;
  const cumulativeSurchargeRefundCents =
    cumulativeRideFareRefundCents === originalRideFareCents
      ? originalSurchargeCents
      : Math.min(
          originalSurchargeCents,
          Math.round((cumulativeRideFareRefundCents * input.surchargePercent) / 100),
        );
  const surchargeRefundCents = Math.max(
    0,
    cumulativeSurchargeRefundCents - previousSurchargeRefundCents,
  );

  return {
    rideFareRefundCents,
    surchargeRefundCents,
    grossRefundCents: rideFareRefundCents + surchargeRefundCents,
    cumulativeRideFareRefundCents,
    cumulativeSurchargeRefundCents,
    remainingRideFareCents: originalRideFareCents - cumulativeRideFareRefundCents,
    remainingSurchargeCents: originalSurchargeCents - cumulativeSurchargeRefundCents,
  };
}
