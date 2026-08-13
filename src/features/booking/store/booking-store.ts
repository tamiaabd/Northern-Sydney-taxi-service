"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  BookingCheckoutResult,
  BookingPaymentStatus,
  BookingStatus,
  BookingType,
  ContactDetails,
  FareBreakdown,
  Location,
  LuggageCount,
  PassengerCount,
  PaymentMethod,
  AirportDirection,
} from "@/features/booking/types/booking";
import {
  DEFAULT_FARE_CONFIG,
  DEFAULT_FARE_MULTIPLIER,
  SHORT_TRIP_MAX_DISTANCE_KM,
  type FareConfig,
  isEveningFareActive,
  normalizeFareConfig,
  normalizeFareMultiplier,
  parseSydneyDateTimeLocal,
} from "@/features/booking/lib/fare-config";
import { deriveAirportDirection } from "@/features/booking/lib/airport-fare";
import {
  getPersistedCountry,
  normalizeContactPhone,
} from "@/features/booking/lib/phone-number";

const DEFAULT_CONTACT: ContactDetails = {
  name: "",
  countryIso: "AU",
  countryCode: "+61",
  phone: "",
  email: "",
};

// An added (intermediate) destination field. `key` is a stable client-side id used as the
// React key so add/remove of a middle field never reattaches the wrong uncontrolled input.
// `location` is null until the user resolves the field to a place.
export interface StopSlot {
  key: string;
  location: Location | null;
}

function newStopKey() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `stop-${Math.random().toString(36).slice(2)}`;
}

function isValidStopSlot(value: unknown): value is StopSlot {
  if (!value || typeof value !== "object") {
    return false;
  }

  const slot = value as Partial<StopSlot>;

  return typeof slot.key === "string" && (slot.location === null || typeof slot.location === "object");
}

const VEHICLE_NAME = "Sedan";
const MAXI_VEHICLE_NAME = "Maxi";
export const WHEELCHAIR_VEHICLE_NAME = "Wheelchair accessible taxi";
const ELEVEN_SEATER_VEHICLE_NAME = "11 seater";
const LEGACY_WHEELCHAIR_VEHICLE_NAME = "Wheel chair";
const LEGACY_ELEVEN_SEATER_NAME = "11 seeter";
const LEGACY_STANDARD_VEHICLE_NAME = "Standard";
const FINAL_STEP = 4;
export const ONLINE_AUTHORIZATION_MAX_MS = 6 * 24 * 60 * 60 * 1000;
// Pickup + up to this many destinations (final + intermediate stops) per trip.
export const MAX_DESTINATIONS_TOTAL = 5;
const BABY_SEAT_SURCHARGE_CENTS = 1_200;
const DEFAULT_PASSENGER_COUNT: PassengerCount = 1;
const DEFAULT_LUGGAGE_COUNT: LuggageCount = 0;
// Per-vehicle multipliers applied to the route distance fare. Sedan is the reduced baseline;
// Maxi is 40% above Sedan and 11 seater is 2x Sedan.
const SEDAN_SERVICE_PRICE_MULTIPLIER = 0.9;
const PREMIUM_SERVICE_PRICE_MULTIPLIER = 1.17; // 1.30 reduced 10%
const MAXI_SERVICE_PRICE_MULTIPLIER = 1.26; // 1.4 x Sedan
const ELEVEN_SEATER_SERVICE_PRICE_MULTIPLIER = 1.8; // 2 x Sedan
const WHEELCHAIR_SERVICE_PRICE_MULTIPLIER = 2.34; // 2.60 reduced 10%
const SERVICE_PRICE_MULTIPLIERS: Record<string, number> = {
  Sedan: SEDAN_SERVICE_PRICE_MULTIPLIER,
  Premium: PREMIUM_SERVICE_PRICE_MULTIPLIER,
  Maxi: MAXI_SERVICE_PRICE_MULTIPLIER,
  [WHEELCHAIR_VEHICLE_NAME]: WHEELCHAIR_SERVICE_PRICE_MULTIPLIER,
  "11 seater": ELEVEN_SEATER_SERVICE_PRICE_MULTIPLIER,
  "Wheel chair": WHEELCHAIR_SERVICE_PRICE_MULTIPLIER, // legacy alias
};
const INCLUDED_PASSENGERS_BY_VEHICLE: Record<string, number> = {
  [MAXI_VEHICLE_NAME]: 4,
  [ELEVEN_SEATER_VEHICLE_NAME]: 8,
};
const EXTRA_PASSENGER_FARE_RATIO = 0.1;

function normalizeVehicleName(vehicle: string) {
  if (vehicle === LEGACY_WHEELCHAIR_VEHICLE_NAME) {
    return WHEELCHAIR_VEHICLE_NAME;
  }

  if (vehicle === LEGACY_ELEVEN_SEATER_NAME) {
    return ELEVEN_SEATER_VEHICLE_NAME;
  }

  if (vehicle === LEGACY_STANDARD_VEHICLE_NAME) {
    return VEHICLE_NAME;
  }

  return vehicle;
}

function getExtraPassengerSurcharge(
  vehicle: string,
  passengerCount: PassengerCount,
  baseDistanceFareCents: number,
) {
  const includedPassengers = INCLUDED_PASSENGERS_BY_VEHICLE[vehicle];

  if (!includedPassengers) {
    return 0;
  }

  const extraPassengers = Math.max(0, passengerCount - includedPassengers);

  return Math.round(extraPassengers * baseDistanceFareCents * EXTRA_PASSENGER_FARE_RATIO);
}

export function getDisallowedVehicles(passengerCount: PassengerCount): readonly string[] {
  if (passengerCount >= 8) {
    return [VEHICLE_NAME, "Premium", MAXI_VEHICLE_NAME, WHEELCHAIR_VEHICLE_NAME];
  }

  if (passengerCount >= 5) {
    return [VEHICLE_NAME, "Premium"];
  }

  return [];
}

function getFallbackVehicleForPassengerCount(passengerCount: PassengerCount) {
  return passengerCount >= 8 ? ELEVEN_SEATER_VEHICLE_NAME : MAXI_VEHICLE_NAME;
}

function isVehicleAllowedForPassengerCount(vehicle: string, passengerCount: PassengerCount) {
  return !getDisallowedVehicles(passengerCount).includes(vehicle);
}

function resolveVehicleSelectionForPassengerCount(
  vehicle: string,
  passengerCount: PassengerCount,
  vehicleToRestore: string | null,
) {
  if (vehicleToRestore) {
    if (isVehicleAllowedForPassengerCount(vehicleToRestore, passengerCount)) {
      return { vehicle: vehicleToRestore, vehicleToRestore: null };
    }

    return {
      vehicle: getFallbackVehicleForPassengerCount(passengerCount),
      vehicleToRestore,
    };
  }

  if (isVehicleAllowedForPassengerCount(vehicle, passengerCount)) {
    return { vehicle, vehicleToRestore: null };
  }

  return {
    vehicle: getFallbackVehicleForPassengerCount(passengerCount),
    vehicleToRestore: vehicle,
  };
}

function normalizePassengerCount(value: unknown): PassengerCount {
  return value === 1 ||
    value === 2 ||
    value === 3 ||
    value === 4 ||
    value === 5 ||
    value === 6 ||
    value === 7 ||
    value === 8 ||
    value === 9 ||
    value === 10 ||
    value === 11
    ? value
    : DEFAULT_PASSENGER_COUNT;
}

function normalizeLuggage(value: unknown): LuggageCount {
  return value === 0 ||
    value === 1 ||
    value === 2 ||
    value === 3 ||
    value === 4 ||
    value === 5 ||
    value === 6 ||
    value === 7
    ? value
    : DEFAULT_LUGGAGE_COUNT;
}

function estimateFareForDistance(distanceKm: number, fixedPrice: boolean) {
  const baseFare = 12.4;
  const premiumKmRate = 3.35;
  const bookingFee = fixedPrice ? 5.75 : 3.2;
  const fixedPriceBuffer = fixedPrice ? 1.08 : 1;

  return Math.round(
    (baseFare + distanceKm * premiumKmRate + bookingFee) * fixedPriceBuffer * 100,
  );
}

function getServicePriceMultiplier(vehicle: string) {
  return SERVICE_PRICE_MULTIPLIERS[vehicle] ?? SERVICE_PRICE_MULTIPLIERS[VEHICLE_NAME];
}

interface FareCalculationInput {
  pickup: Location | null;
  destination: Location | null;
  fixedPrice: boolean;
  routeDistanceKm: number | null;
  vehicle: string;
  passengerCount: PassengerCount;
  luggage: LuggageCount;
  babySeat: boolean;
  fareConfig: FareConfig;
  bookingType: BookingType;
  scheduledAt: string;
  airportTerminalId: string | null;
}

export function calculateFareBreakdown({
  pickup,
  destination,
  fixedPrice,
  routeDistanceKm,
  vehicle,
  passengerCount,
  luggage,
  babySeat,
  fareConfig,
  bookingType,
  scheduledAt,
  airportTerminalId,
}: FareCalculationInput): FareBreakdown | null {
  // Luggage is a pricing input reserved by the existing booking model, but it
  // currently carries no surcharge.
  void luggage;

  if (!pickup || !destination || routeDistanceKm === null) {
    return null;
  }

  const distanceFareCents = estimateFareForDistance(routeDistanceKm, fixedPrice);
  const baseFareCents = Math.round(
    distanceFareCents * getServicePriceMultiplier(vehicle),
  );
  const extraPassengerSurchargeCents = getExtraPassengerSurcharge(
    vehicle,
    passengerCount,
    distanceFareCents,
  );
  const babySeatSurchargeCents = babySeat ? BABY_SEAT_SURCHARGE_CENTS : 0;
  const distanceBand =
    routeDistanceKm <= SHORT_TRIP_MAX_DISTANCE_KM ? "up_to_12_km" : "over_12_km";
  const appliedFareMultiplier =
    distanceBand === "up_to_12_km"
      ? fareConfig.shortTripFareMultiplier
      : fareConfig.fareMultiplier;
  const adjustedFareCents = Math.round(
    (baseFareCents + extraPassengerSurchargeCents + babySeatSurchargeCents) *
      appliedFareMultiplier,
  );
  const airportDirection = deriveAirportDirection(pickup, destination);
  const applicableMinimumFareCents = Math.round(
    (airportDirection === "pickup"
      ? fareConfig.airportPickupMinimumFare
      : airportDirection === "dropoff"
        ? fareConfig.airportDropoffMinimumFare
        : fareConfig.standardMinimumFare) * 100,
  );
  const fareAfterMinimumCents = Math.max(applicableMinimumFareCents, adjustedFareCents);
  const eveningPricingApplied = isEveningFareActive(
    fareConfig,
    bookingType,
    scheduledAt,
  );
  const eveningSurchargeCents = eveningPricingApplied
    ? Math.round((fareAfterMinimumCents * fareConfig.eveningSurchargePercent) / 100)
    : 0;
  const airportPickupTollCents =
    airportDirection === "pickup"
      ? Math.round(fareConfig.airportPickupToll * 100)
      : 0;
  const finalFareCents =
    fareAfterMinimumCents + eveningSurchargeCents + airportPickupTollCents;

  return {
    calculatedFareCents: adjustedFareCents,
    applicableMinimumFareCents,
    minimumAdjustmentCents: Math.max(0, applicableMinimumFareCents - adjustedFareCents),
    eveningSurchargeCents,
    airportPickupTollCents,
    finalFareCents,
    distanceBand,
    appliedFareMultiplier,
    airportDirection,
    airportTerminalId: airportDirection ? airportTerminalId : null,
    eveningPricingApplied,
    eveningSurchargePercent: eveningPricingApplied ? fareConfig.eveningSurchargePercent : 0,
    eveningStartTime: eveningPricingApplied ? fareConfig.eveningStartTime : null,
    eveningEndTime: eveningPricingApplied ? fareConfig.eveningEndTime : null,
    pricingTimezone: "Australia/Sydney",
  };
}

function calculateFare(input: FareCalculationInput) {
  return (calculateFareBreakdown(input)?.finalFareCents ?? 0) / 100;
}

interface BookingState {
  step: number;
  pickup: Location | null;
  destination: Location | null;
  stops: StopSlot[];
  bookingType: BookingType;
  scheduledAt: string;
  fixedPrice: boolean;
  paymentMethod: PaymentMethod;
  fare: number;
  routeDistanceKm: number | null;
  routeDurationText: string | null;
  vehicle: string;
  vehicleToRestore: string | null;
  passengerCount: PassengerCount;
  luggage: LuggageCount;
  bookFullVehicle: boolean;
  babySeat: boolean;
  fareMultiplier: number;
  fareConfig: FareConfig;
  contact: ContactDetails;
  notes: string;
  legalAccepted: boolean;
  submittedBooking: BookingCheckoutResult | null;
  airportMode: boolean;
  airportDirection: AirportDirection;
  airportTerminalId: string | null;
  flightNumber: string;
  setStep: (step: number) => void;
  nextStep: () => void;
  previousStep: () => void;
  setPickup: (location: Location | null) => void;
  setDestination: (location: Location | null) => void;
  addDestination: () => void;
  updateStop: (key: string, location: Location | null) => void;
  removeStop: (key: string) => void;
  setBookingType: (bookingType: BookingType) => void;
  setScheduledAt: (scheduledAt: string) => void;
  setAirportMode: (airportMode: boolean) => void;
  setAirportDirection: (airportDirection: AirportDirection) => void;
  setAirportTerminalId: (airportTerminalId: string | null) => void;
  setFlightNumber: (flightNumber: string) => void;
  setFixedPrice: (fixedPrice: boolean) => void;
  setPaymentMethod: (paymentMethod: PaymentMethod) => void;
  setVehicle: (vehicle: string) => void;
  setPassengerCount: (passengerCount: PassengerCount) => void;
  setLuggage: (luggage: LuggageCount) => void;
  setBookFullVehicle: (bookFullVehicle: boolean) => void;
  setBabySeat: (babySeat: boolean) => void;
  setFareMultiplier: (fareMultiplier: number) => void;
  setFareConfig: (fareConfig: FareConfig) => void;
  refreshFare: () => void;
  setContact: (contact: Partial<ContactDetails>) => void;
  setNotes: (notes: string) => void;
  setLegalAccepted: (legalAccepted: boolean) => void;
  setRouteMetrics: (distanceKm: number | null, durationText: string | null) => void;
  setSubmittedBooking: (submittedBooking: BookingCheckoutResult) => void;
  setSubmittedBookingSnapshot: (
    status: BookingStatus,
    paymentStatus?: BookingPaymentStatus,
  ) => void;
  clearSubmittedBooking: () => void;
  resetBooking: () => void;
}

function calculateFareForState(
  state: BookingState,
  overrides: Partial<FareCalculationInput> = {},
) {
  return calculateFare({
    pickup: state.pickup,
    destination: state.destination,
    fixedPrice: state.fixedPrice,
    routeDistanceKm: state.routeDistanceKm,
    vehicle: state.vehicle,
    passengerCount: state.passengerCount,
    luggage: state.luggage,
    babySeat: state.babySeat,
    fareConfig: state.fareConfig,
    bookingType: state.bookingType,
    scheduledAt: state.scheduledAt,
    airportTerminalId: state.airportTerminalId,
    ...overrides,
  });
}

export function isOnlinePaymentAvailable(
  bookingType: BookingType,
  scheduledAt: string,
  now = Date.now(),
) {
  if (bookingType === "now") {
    return true;
  }

  const scheduled = parseSydneyDateTimeLocal(scheduledAt);
  return Boolean(
    scheduled &&
      scheduled.getTime() >= now &&
      scheduled.getTime() <= now + ONLINE_AUTHORIZATION_MAX_MS,
  );
}

type BookingValidationState = Pick<
  BookingState,
  | "airportMode"
  | "airportDirection"
  | "airportTerminalId"
  | "bookingType"
  | "contact"
  | "destination"
  | "flightNumber"
  | "legalAccepted"
  | "pickup"
  | "paymentMethod"
  | "routeDistanceKm"
  | "scheduledAt"
  | "step"
  | "stops"
>;

type BookingSnapshot = Pick<
  BookingState,
  | "step"
  | "pickup"
  | "destination"
  | "stops"
  | "bookingType"
  | "scheduledAt"
  | "fixedPrice"
  | "paymentMethod"
  | "fare"
  | "routeDistanceKm"
  | "routeDurationText"
  | "vehicle"
  | "vehicleToRestore"
  | "passengerCount"
  | "luggage"
  | "bookFullVehicle"
  | "babySeat"
  | "contact"
  | "notes"
  | "legalAccepted"
  | "submittedBooking"
>;

const initialState: BookingSnapshot = {
  step: 1,
  pickup: null,
  destination: null,
  stops: [],
  bookingType: "now" as BookingType,
  scheduledAt: "",
  fixedPrice: true,
  paymentMethod: "pay_to_driver",
  fare: 0,
  routeDistanceKm: null,
  routeDurationText: null,
  vehicle: VEHICLE_NAME,
  vehicleToRestore: null,
  passengerCount: DEFAULT_PASSENGER_COUNT,
  luggage: DEFAULT_LUGGAGE_COUNT,
  bookFullVehicle: false,
  babySeat: false,
  contact: DEFAULT_CONTACT,
  notes: "",
  legalAccepted: false,
  submittedBooking: null,
};

export const useBookingStore = create<BookingState>()(
  persist(
    (set) => ({
      ...initialState,
      fareMultiplier: DEFAULT_FARE_MULTIPLIER,
      fareConfig: DEFAULT_FARE_CONFIG,
      airportMode: false,
      airportDirection: "pickup" as AirportDirection,
      airportTerminalId: null,
      flightNumber: "",
      setStep: (step) => set({ step: Math.min(FINAL_STEP, Math.max(1, step)) }),
      nextStep: () => set((state) => ({ step: Math.min(FINAL_STEP, state.step + 1) })),
      previousStep: () => set((state) => ({ step: Math.max(1, state.step - 1) })),
      setPickup: (pickup) =>
        set((state) => ({
          pickup,
          routeDistanceKm: null,
          routeDurationText: null,
          fare: calculateFareForState(state, { pickup, routeDistanceKm: null }),
        })),
      setDestination: (destination) =>
        set((state) => ({
          destination,
          routeDistanceKm: null,
          routeDurationText: null,
          fare: calculateFareForState(state, { destination, routeDistanceKm: null }),
        })),
      // The current final destination becomes the last stop and a fresh empty final field is
      // opened, so the newly added field is where the trip now ends.
      addDestination: () =>
        set((state) => {
          if (!state.destination || state.stops.length >= MAX_DESTINATIONS_TOTAL - 1) {
            return {};
          }

          return {
            stops: [...state.stops, { key: newStopKey(), location: state.destination }],
            destination: null,
            routeDistanceKm: null,
            routeDurationText: null,
            fare: calculateFareForState(state, {
              destination: null,
              routeDistanceKm: null,
            }),
          };
        }),
      updateStop: (key, location) =>
        set((state) => ({
          stops: state.stops.map((slot) =>
            slot.key === key ? { ...slot, location } : slot,
          ),
          routeDistanceKm: null,
          routeDurationText: null,
          fare: calculateFareForState(state, { routeDistanceKm: null }),
        })),
      removeStop: (key) =>
        set((state) => {
          const stops = state.stops.filter((slot) => slot.key !== key);

          if (stops.length === state.stops.length) {
            return {};
          }

          return {
            stops,
            routeDistanceKm: null,
            routeDurationText: null,
            fare: calculateFareForState(state, { routeDistanceKm: null }),
          };
        }),
      setBookingType: (bookingType) =>
        set((state) => ({
          bookingType,
          fare: calculateFareForState(state, { bookingType }),
        })),
      setScheduledAt: (scheduledAt) =>
        set((state) => ({
          scheduledAt,
          fare: calculateFareForState(state, { scheduledAt }),
        })),
      setAirportMode: (airportMode) =>
        set((state) => ({
          airportMode,
          fare: calculateFareForState(state),
        })),
      setAirportDirection: (airportDirection) =>
        set((state) => ({
          airportDirection,
          fare: calculateFareForState(state),
        })),
      setAirportTerminalId: (airportTerminalId) =>
        set((state) => ({
          airportTerminalId,
          fare: calculateFareForState(state, { airportTerminalId }),
        })),
      setFlightNumber: (flightNumber) => set({ flightNumber: flightNumber.slice(0, 40) }),
      setPaymentMethod: (paymentMethod) => set({ paymentMethod }),
      setFixedPrice: (fixedPrice) =>
        set((state) => ({
          fixedPrice,
          fare: calculateFareForState(state, { fixedPrice }),
        })),
      setVehicle: (vehicle) =>
        set((state) => {
          if (getDisallowedVehicles(state.passengerCount).includes(vehicle)) {
            return {};
          }

          return {
            vehicle,
            vehicleToRestore: null,
            fare: calculateFareForState(state, { vehicle }),
          };
        }),
      setPassengerCount: (passengerCount) =>
        set((state) => {
          const vehicleSelection = resolveVehicleSelectionForPassengerCount(
            state.vehicle,
            passengerCount,
            state.vehicleToRestore,
          );

          return {
            passengerCount,
            vehicle: vehicleSelection.vehicle,
            vehicleToRestore: vehicleSelection.vehicleToRestore,
            bookFullVehicle: false,
            fare: calculateFareForState(state, {
              vehicle: vehicleSelection.vehicle,
              passengerCount,
            }),
          };
        }),
      setLuggage: (luggage) =>
        set((state) => ({
          luggage,
          fare: calculateFareForState(state, { luggage }),
        })),
      setBookFullVehicle: (bookFullVehicle) =>
        set((state) => {
          const passengerCount = bookFullVehicle ? 4 : state.passengerCount;
          const vehicleSelection = resolveVehicleSelectionForPassengerCount(
            state.vehicle,
            passengerCount,
            state.vehicleToRestore,
          );

          return {
            bookFullVehicle,
            passengerCount,
            vehicle: vehicleSelection.vehicle,
            vehicleToRestore: vehicleSelection.vehicleToRestore,
            fare: calculateFareForState(state, {
              vehicle: vehicleSelection.vehicle,
              passengerCount,
            }),
          };
        }),
      setBabySeat: (babySeat) =>
        set((state) => ({
          babySeat,
          fare: calculateFareForState(state, { babySeat }),
        })),
      setFareMultiplier: (fareMultiplier) =>
        set((state) => {
          const normalized = normalizeFareMultiplier(fareMultiplier);

          return {
            fareMultiplier: normalized,
            fareConfig: {
              ...state.fareConfig,
              fareMultiplier: normalized,
            },
            fare: calculateFareForState(state, {
              fareConfig: {
                ...state.fareConfig,
                fareMultiplier: normalized,
              },
            }),
          };
        }),
      setFareConfig: (fareConfig) =>
        set((state) => {
          const normalized = normalizeFareConfig(fareConfig as unknown as Record<string, unknown>);

          return {
            fareMultiplier: normalized.fareMultiplier,
            fareConfig: normalized,
            fare: calculateFareForState(state, { fareConfig: normalized }),
          };
        }),
      refreshFare: () =>
        set((state) => ({
          fare: calculateFareForState(state),
        })),
      setContact: (contact) =>
        set((state) => ({
          contact: {
            ...state.contact,
            ...contact,
          },
        })),
      setNotes: (notes) => set({ notes: notes.slice(0, 320) }),
      setLegalAccepted: (legalAccepted) => set({ legalAccepted }),
      setRouteMetrics: (distanceKm, durationText) =>
        set((state) => ({
          routeDistanceKm: distanceKm,
          routeDurationText: durationText,
          fare: calculateFareForState(state, { routeDistanceKm: distanceKm }),
        })),
      setSubmittedBooking: (submittedBooking) => set({ submittedBooking }),
      setSubmittedBookingSnapshot: (status, paymentStatus) =>
        set((state) => ({
          submittedBooking: state.submittedBooking
            ? {
                ...state.submittedBooking,
                status,
                paymentStatus: paymentStatus ?? state.submittedBooking.paymentStatus,
              }
            : null,
        })),
      clearSubmittedBooking: () => set({ submittedBooking: null }),
      resetBooking: () =>
        set((state) => ({
          ...initialState,
          contact: { ...DEFAULT_CONTACT },
          fareMultiplier: state.fareMultiplier,
          fareConfig: state.fareConfig,
          airportMode: false,
          airportDirection: "pickup",
          airportTerminalId: null,
          flightNumber: "",
        })),
    }),
    {
      name: "silver-taxi-sydney-booking-state",
      version: 18,
      migrate: (persistedState) => {
        const state = persistedState as Partial<BookingSnapshot> | undefined;
        const contact = state?.contact as Partial<ContactDetails> | undefined;
        const submittedBooking = state?.submittedBooking as BookingCheckoutResult | undefined;
        const pickup = state?.pickup ?? null;
        const destination = state?.destination ?? null;
        const stops = Array.isArray(state?.stops) ? state.stops.filter(isValidStopSlot) : [];
        const fixedPrice = state?.fixedPrice ?? initialState.fixedPrice;
        const routeDistanceKm = state?.routeDistanceKm ?? null;
        const passengerCount = normalizePassengerCount(state?.passengerCount);
        const luggage = normalizeLuggage(state?.luggage);
        const babySeat = Boolean(state?.babySeat);
        const persistedVehicleRaw =
          typeof state?.vehicle === "string" ? normalizeVehicleName(state.vehicle) : VEHICLE_NAME;
        const persistedVehicle =
          persistedVehicleRaw in SERVICE_PRICE_MULTIPLIERS ? persistedVehicleRaw : VEHICLE_NAME;
        const persistedVehicleToRestoreRaw =
          typeof state?.vehicleToRestore === "string"
            ? normalizeVehicleName(state.vehicleToRestore)
            : null;
        const persistedVehicleToRestore =
          persistedVehicleToRestoreRaw && persistedVehicleToRestoreRaw in SERVICE_PRICE_MULTIPLIERS
            ? persistedVehicleToRestoreRaw
            : null;
        const vehicleSelection = resolveVehicleSelectionForPassengerCount(
          persistedVehicle,
          passengerCount,
          persistedVehicleToRestore,
        );
        const vehicle = vehicleSelection.vehicle;
        const paymentMethod =
          state?.paymentMethod === "online" || state?.paymentMethod === "cabcharge"
            ? state.paymentMethod
            : initialState.paymentMethod;
        const migratedContact: ContactDetails = {
          ...DEFAULT_CONTACT,
          ...contact,
          countryIso: getPersistedCountry(contact?.countryIso, contact?.countryCode),
          phoneE164: undefined,
        };
        const migratedPhone = normalizeContactPhone(migratedContact);

        if (migratedPhone.status === "valid") {
          migratedContact.countryIso = migratedPhone.countryIso;
          migratedContact.countryCode = migratedPhone.countryCode;
          migratedContact.phone = migratedPhone.phone;
          migratedContact.phoneE164 = migratedPhone.e164;
        }

        return {
          ...initialState,
          pickup,
          destination,
          stops,
          bookingType: state?.bookingType ?? initialState.bookingType,
          scheduledAt: state?.scheduledAt ?? "",
          fixedPrice,
          paymentMethod,
          fare: calculateFare({
            pickup,
            destination,
            fixedPrice,
            routeDistanceKm,
            vehicle,
            passengerCount,
            luggage,
            babySeat,
            fareConfig: DEFAULT_FARE_CONFIG,
            bookingType: state?.bookingType ?? initialState.bookingType,
            scheduledAt: state?.scheduledAt ?? "",
            airportTerminalId: null,
          }),
          fareMultiplier: DEFAULT_FARE_MULTIPLIER,
          fareConfig: DEFAULT_FARE_CONFIG,
          routeDistanceKm,
          routeDurationText: state?.routeDurationText ?? null,
          vehicle,
          vehicleToRestore: vehicleSelection.vehicleToRestore,
          passengerCount,
          luggage,
          bookFullVehicle: false,
          babySeat,
          contact: migratedContact,
          notes: state?.notes ?? "",
          legalAccepted: state?.legalAccepted ?? false,
          submittedBooking: submittedBooking?.bookingId
            ? {
                ...submittedBooking,
                paymentMethod: submittedBooking.paymentMethod ?? paymentMethod,
              }
            : null,
          step: Math.min(FINAL_STEP, Math.max(1, Number(state?.step) || 1)),
        };
      },
      partialize: (state) => {
        const {
          step,
          pickup,
          destination,
          stops,
          bookingType,
          scheduledAt,
          fixedPrice,
          paymentMethod,
          fare,
          routeDistanceKm,
          routeDurationText,
          vehicle,
          vehicleToRestore,
          passengerCount,
          luggage,
          bookFullVehicle,
          babySeat,
          contact,
          notes,
          legalAccepted,
          submittedBooking,
        } = state;

        return {
          step,
          pickup,
          destination,
          stops,
          bookingType,
          scheduledAt,
          fixedPrice,
          paymentMethod,
          fare,
          routeDistanceKm,
          routeDurationText,
          vehicle,
          vehicleToRestore,
          passengerCount,
          luggage,
          bookFullVehicle,
          babySeat,
          contact,
          notes,
          legalAccepted,
          submittedBooking,
        };
      },
    },
  ),
);

export function getStepValidity(state: BookingValidationState, step = state.step) {
  return getStepIssues(state, step).length === 0;
}

export function getStepIssues(state: BookingValidationState, step = state.step) {
  const hasLocations = Boolean(state.pickup && state.destination);
  const hasEmptyStop = state.stops.some((slot) => slot.location === null);
  const hasRoute = hasLocations && !hasEmptyStop && state.routeDistanceKm !== null;
  const hasTime = state.bookingType === "now" || Boolean(state.scheduledAt);
  const hasContact = Boolean(state.contact.name.trim() && state.contact.phone.trim());
  const hasLegal = state.legalAccepted;
  const issues: string[] = [];

  if (step === 1) {
    if (!state.pickup) {
      issues.push("Add a pickup location.");
    }

    if (!state.destination) {
      issues.push("Add a destination.");
    }

    if (hasEmptyStop) {
      issues.push("Finish or remove the empty destination.");
    }

    if (hasLocations && !hasEmptyStop && !hasRoute) {
      issues.push("Wait for Google Maps to calculate the route.");
    }

    if (!hasTime) {
      issues.push("Choose a pickup date and time.");
    }

    if (state.bookingType === "later" && state.scheduledAt) {
      const when = parseSydneyDateTimeLocal(state.scheduledAt);
      if (!when) {
        issues.push("Enter a valid pickup date and time.");
      } else if (when.getTime() < Date.now()) {
        issues.push("Pickup time can't be in the past.");
      }
    }

    if (
      state.airportMode &&
      state.airportDirection === "pickup" &&
      state.airportTerminalId &&
      !state.flightNumber.trim()
    ) {
      issues.push("Enter your flight number.");
    }

    return issues;
  }

  if (step === 2) {
    if (!state.contact.name.trim()) {
      issues.push("Enter the passenger name.");
    }

    if (!state.contact.phone.trim()) {
      issues.push("Enter a contact number.");
    }

    if (
      state.contact.email?.trim() &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(state.contact.email.trim())
    ) {
      issues.push("Enter a valid email address.");
    }

    return issues;
  }

  if (!hasLocations) {
    issues.push("Complete pickup and destination details.");
  }

  if (hasEmptyStop) {
    issues.push("Finish or remove the empty destination.");
  }

  if (hasLocations && !hasEmptyStop && !hasRoute) {
    issues.push("Wait for Google Maps to calculate the route.");
  }

  if (!hasTime) {
    issues.push("Choose a pickup date and time.");
  }

  if (!hasContact) {
    issues.push("Complete passenger contact details.");
  }

  if (!hasLegal) {
    issues.push("Accept the collection statement, privacy notice, fare policy, and terms.");
  }

  if (
    step === FINAL_STEP &&
    state.paymentMethod === "online" &&
    !isOnlinePaymentAvailable(state.bookingType, state.scheduledAt)
  ) {
    issues.push(
      "Online card authorization is available only for pickups within the next 6 days. Choose pay to driver or Cabcharge.",
    );
  }

  return issues;
}
