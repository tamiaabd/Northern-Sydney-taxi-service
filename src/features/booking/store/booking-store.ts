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
  type FareConfig,
  isEveningFareActive,
  normalizeFareConfig,
  parseSydneyDateTimeLocal,
  toSydneyDateTimeLocalValue,
} from "@/features/booking/lib/fare-config";
import {
  calculateFareAmounts,
  calculateFareEstimateRange,
} from "../../../../functions/src/fare-pricing";
import { deriveAirportDirection } from "@/features/booking/lib/airport-fare";
import type { AirportId } from "@/features/booking/lib/locations";
import {
  getPersistedCountry,
  isIncompleteAustralianNumber,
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
// The booking form is a single step; kept as a constant so step clamping stays explicit.
const FINAL_STEP = 1;
export const ONLINE_AUTHORIZATION_MAX_MS = 6 * 24 * 60 * 60 * 1000;
const DEFAULT_SCHEDULE_BUFFER_MS = 5 * 60 * 1000;
const MAX_BOOKING_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;
// Pickup + up to this many destinations (final + intermediate stops) per trip.
export const MAX_DESTINATIONS_TOTAL = 5;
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

interface FareCalculationInput {
  pickup: Location | null;
  destination: Location | null;
  fixedPrice: boolean;
  routeDistanceKm: number | null;
  routeDistanceMeters?: number | null;
  vehicle: string;
  passengerCount: PassengerCount;
  luggage: LuggageCount;
  babySeat: boolean;
  fareConfig: FareConfig;
  bookingType: BookingType;
  scheduledAt: string;
  isReturn?: boolean;
  airportTerminalId: string | null;
}

export function calculateFareBreakdown({
  pickup,
  destination,
  fixedPrice,
  routeDistanceKm,
  routeDistanceMeters,
  vehicle,
  passengerCount,
  luggage,
  babySeat,
  fareConfig,
  bookingType,
  scheduledAt,
  isReturn = false,
  airportTerminalId,
}: FareCalculationInput): FareBreakdown | null {
  // Luggage is a pricing input reserved by the existing booking model, but it
  // currently carries no surcharge.
  void luggage;

  const resolvedDistanceMeters =
    routeDistanceMeters ?? (routeDistanceKm === null ? null : Math.round(routeDistanceKm * 1_000));
  if (!pickup || !destination || resolvedDistanceMeters === null) {
    return null;
  }
  const airportDirection = deriveAirportDirection(pickup, destination);
  const eveningPricingApplied = isEveningFareActive(
    fareConfig,
    bookingType,
    scheduledAt,
  );
  const calculated = calculateFareAmounts(
    {
      distanceMeters: resolvedDistanceMeters,
      fixedPrice,
      vehicle,
      passengerCount,
      babySeat,
      airportDirection,
      eveningPricingApplied,
    },
    fareConfig,
  );
  const tripMultiplier = isReturn ? 2 : 1;
  const oneWayFareCents = calculated.finalFareCents;
  const tripFare = {
    ...calculated,
    calculatedFareCents: calculated.calculatedFareCents * tripMultiplier,
    applicableMinimumFareCents: calculated.applicableMinimumFareCents * tripMultiplier,
    minimumAdjustmentCents: calculated.minimumAdjustmentCents * tripMultiplier,
    eveningSurchargeCents: calculated.eveningSurchargeCents * tripMultiplier,
    airportPickupTollCents: calculated.airportPickupTollCents * tripMultiplier,
    finalFareCents: oneWayFareCents * tripMultiplier,
  };
  const estimate = calculateFareEstimateRange(tripFare.finalFareCents);

  return {
    ...tripFare,
    oneWayFareCents,
    tripMultiplier,
    rideFareCents: tripFare.finalFareCents,
    ...estimate,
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

export function getDefaultScheduledAt(now = new Date()) {
  return toSydneyDateTimeLocalValue(
    new Date(now.getTime() + DEFAULT_SCHEDULE_BUFFER_MS),
  );
}

interface BookingState {
  step: number;
  pickup: Location | null;
  destination: Location | null;
  stops: StopSlot[];
  bookingType: BookingType;
  scheduledAt: string;
  isReturn: boolean;
  returnScheduledAt: string;
  returnPickup: Location | null;
  returnDestination: Location | null;
  returnRouteCustomized: boolean;
  fixedPrice: boolean;
  paymentMethod: PaymentMethod;
  fare: number;
  routeDistanceKm: number | null;
  routeDistanceMeters: number | null;
  routeDurationText: string | null;
  vehicle: string;
  vehicleToRestore: string | null;
  passengerCount: PassengerCount;
  luggage: LuggageCount;
  bookFullVehicle: boolean;
  babySeat: boolean;
  fareConfig: FareConfig;
  contact: ContactDetails;
  notes: string;
  legalAccepted: boolean;
  submittedBooking: BookingCheckoutResult | null;
  airportMode: boolean;
  airportDirection: AirportDirection;
  airportId: AirportId;
  airportTerminalId: string | null;
  flightNumber: string;
  stepAdvanceAttempt: number;
  setStep: (step: number) => void;
  nextStep: () => void;
  previousStep: () => void;
  bumpStepAdvanceAttempt: () => void;
  setPickup: (location: Location | null) => void;
  setDestination: (location: Location | null) => void;
  addDestination: () => void;
  updateStop: (key: string, location: Location | null) => void;
  removeStop: (key: string) => void;
  setBookingType: (bookingType: BookingType) => void;
  setScheduledAt: (scheduledAt: string) => void;
  setIsReturn: (isReturn: boolean) => void;
  setReturnScheduledAt: (scheduledAt: string) => void;
  setReturnPickup: (location: Location | null) => void;
  setReturnDestination: (location: Location | null) => void;
  resetReturnRoute: () => void;
  setAirportMode: (airportMode: boolean) => void;
  setAirportDirection: (airportDirection: AirportDirection) => void;
  setAirportId: (airportId: AirportId) => void;
  setAirportTerminalId: (airportTerminalId: string | null) => void;
  setFlightNumber: (flightNumber: string) => void;
  setFixedPrice: (fixedPrice: boolean) => void;
  setPaymentMethod: (paymentMethod: PaymentMethod) => void;
  setVehicle: (vehicle: string) => void;
  setPassengerCount: (passengerCount: PassengerCount) => void;
  setLuggage: (luggage: LuggageCount) => void;
  setBookFullVehicle: (bookFullVehicle: boolean) => void;
  setBabySeat: (babySeat: boolean) => void;
  setFareConfig: (fareConfig: FareConfig) => void;
  refreshFare: () => void;
  setContact: (contact: Partial<ContactDetails>) => void;
  setNotes: (notes: string) => void;
  setLegalAccepted: (legalAccepted: boolean) => void;
  setRouteMetrics: (
    distanceMeters: number | null,
    distanceKm: number | null,
    durationText: string | null,
  ) => void;
  setSubmittedBooking: (submittedBooking: BookingCheckoutResult) => void;
  setSubmittedBookingSnapshot: (
    status: BookingStatus,
    paymentStatus?: BookingPaymentStatus,
  ) => void;
  clearSubmittedBooking: () => void;
  /** Resets the trip form but keeps `submittedBooking` for the confirmation page. */
  clearBookingForm: () => void;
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
    routeDistanceMeters: state.routeDistanceMeters,
    vehicle: state.vehicle,
    passengerCount: state.passengerCount,
    luggage: state.luggage,
    babySeat: state.babySeat,
    fareConfig: state.fareConfig,
    bookingType: state.bookingType,
    scheduledAt: state.scheduledAt,
    isReturn: state.isReturn,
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

export function isTripOnlinePaymentAvailable(
  bookingType: BookingType,
  scheduledAt: string,
  isReturn: boolean,
  returnScheduledAt: string,
  now = Date.now(),
) {
  if (!isOnlinePaymentAvailable(bookingType, scheduledAt, now)) {
    return false;
  }

  if (!isReturn) {
    return true;
  }

  const returnTime = parseSydneyDateTimeLocal(returnScheduledAt);
  return Boolean(
    returnTime &&
      returnTime.getTime() >= now &&
      returnTime.getTime() <= now + ONLINE_AUTHORIZATION_MAX_MS,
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
  | "legalAccepted"
  | "pickup"
  | "paymentMethod"
  | "routeDistanceKm"
  | "scheduledAt"
  | "isReturn"
  | "returnScheduledAt"
  | "returnPickup"
  | "returnDestination"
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
  | "isReturn"
  | "returnScheduledAt"
  | "returnPickup"
  | "returnDestination"
  | "returnRouteCustomized"
  | "fixedPrice"
  | "paymentMethod"
  | "fare"
  | "routeDistanceKm"
  | "routeDistanceMeters"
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
  isReturn: false,
  returnScheduledAt: "",
  returnPickup: null,
  returnDestination: null,
  returnRouteCustomized: false,
  fixedPrice: true,
  paymentMethod: "pay_to_driver",
  fare: 0,
  routeDistanceKm: null,
  routeDistanceMeters: null,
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
      fareConfig: DEFAULT_FARE_CONFIG,
      airportMode: false,
      airportDirection: "pickup" as AirportDirection,
      airportId: "sydney" as AirportId,
      airportTerminalId: null,
      flightNumber: "",
      stepAdvanceAttempt: 0,
      setStep: (step) => set({ step: Math.min(FINAL_STEP, Math.max(1, step)) }),
      nextStep: () => set((state) => ({ step: Math.min(FINAL_STEP, state.step + 1) })),
      previousStep: () => set((state) => ({ step: Math.max(1, state.step - 1) })),
      bumpStepAdvanceAttempt: () =>
        set((state) => ({ stepAdvanceAttempt: state.stepAdvanceAttempt + 1 })),
      setPickup: (pickup) =>
        set((state) => ({
          pickup,
          ...(state.isReturn && !state.returnRouteCustomized ? { returnDestination: pickup } : {}),
          routeDistanceKm: null,
          routeDistanceMeters: null,
          routeDurationText: null,
          fare: calculateFareForState(state, { pickup, routeDistanceKm: null, routeDistanceMeters: null }),
        })),
      setDestination: (destination) =>
        set((state) => ({
          destination,
          ...(state.isReturn && !state.returnRouteCustomized ? { returnPickup: destination } : {}),
          routeDistanceKm: null,
          routeDistanceMeters: null,
          routeDurationText: null,
          fare: calculateFareForState(state, { destination, routeDistanceKm: null, routeDistanceMeters: null }),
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
            ...(state.isReturn && !state.returnRouteCustomized ? { returnPickup: null } : {}),
            routeDistanceKm: null,
            routeDistanceMeters: null,
            routeDurationText: null,
            fare: calculateFareForState(state, {
              destination: null,
              routeDistanceKm: null,
              routeDistanceMeters: null,
            }),
          };
        }),
      updateStop: (key, location) =>
        set((state) => ({
          stops: state.stops.map((slot) =>
            slot.key === key ? { ...slot, location } : slot,
          ),
          routeDistanceKm: null,
          routeDistanceMeters: null,
          routeDurationText: null,
          fare: calculateFareForState(state, { routeDistanceKm: null, routeDistanceMeters: null }),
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
            routeDistanceMeters: null,
            routeDurationText: null,
            fare: calculateFareForState(state, { routeDistanceKm: null, routeDistanceMeters: null }),
          };
        }),
      setBookingType: (bookingType) =>
        set((state) => {
          const scheduledAt =
            bookingType === "later" && !state.scheduledAt
              ? getDefaultScheduledAt()
              : state.scheduledAt;

          return {
            bookingType,
            scheduledAt,
            fare: calculateFareForState(state, { bookingType, scheduledAt }),
          };
        }),
      setScheduledAt: (scheduledAt) =>
        set((state) => ({
          scheduledAt,
          fare: calculateFareForState(state, { scheduledAt }),
        })),
      setIsReturn: (isReturn) =>
        set((state) => ({
          isReturn,
          returnScheduledAt: isReturn ? state.returnScheduledAt : "",
          returnPickup: isReturn ? state.destination : null,
          returnDestination: isReturn ? state.pickup : null,
          returnRouteCustomized: false,
          fare: calculateFareForState(state, { isReturn }),
        })),
      setReturnScheduledAt: (returnScheduledAt) => set({ returnScheduledAt }),
      setReturnPickup: (returnPickup) =>
        set({ returnPickup, returnRouteCustomized: true }),
      setReturnDestination: (returnDestination) =>
        set({ returnDestination, returnRouteCustomized: true }),
      resetReturnRoute: () =>
        set((state) => ({
          returnPickup: state.destination,
          returnDestination: state.pickup,
          returnRouteCustomized: false,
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
      setAirportId: (airportId) => set({ airportId }),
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
      setFareConfig: (fareConfig) =>
        set((state) => {
          const normalized = normalizeFareConfig(fareConfig as unknown as Record<string, unknown>);

          return {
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
      setRouteMetrics: (distanceMeters, distanceKm, durationText) =>
        set((state) => ({
          routeDistanceMeters: distanceMeters,
          routeDistanceKm: distanceKm,
          routeDurationText: durationText,
          fare: calculateFareForState(state, {
            routeDistanceMeters: distanceMeters,
            routeDistanceKm: distanceKm,
          }),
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
      clearBookingForm: () =>
        set((state) => ({
          ...initialState,
          contact: { ...DEFAULT_CONTACT },
          submittedBooking: state.submittedBooking,
          fareConfig: state.fareConfig,
          airportMode: false,
          airportDirection: "pickup",
          airportId: "sydney",
          airportTerminalId: null,
          flightNumber: "",
          stepAdvanceAttempt: 0,
        })),
      resetBooking: () =>
        set((state) => ({
          ...initialState,
          contact: { ...DEFAULT_CONTACT },
          fareConfig: state.fareConfig,
          airportMode: false,
          airportDirection: "pickup",
          airportId: "sydney",
          airportTerminalId: null,
          flightNumber: "",
          stepAdvanceAttempt: 0,
        })),
    }),
    {
      name: "silver-taxi-sydney-booking-state",
      version: 24,
      migrate: (persistedState) => {
        const state = persistedState as Partial<BookingSnapshot> | undefined;
        const contact = state?.contact as Partial<ContactDetails> | undefined;
        const submittedBooking = state?.submittedBooking as BookingCheckoutResult | undefined;
        const pickup = state?.pickup ?? null;
        const destination = state?.destination ?? null;
        const isReturn = state?.isReturn === true;
        const returnRouteCustomized = isReturn && state?.returnRouteCustomized === true;
        const returnPickup = isReturn
          ? (returnRouteCustomized ? state?.returnPickup ?? null : destination)
          : null;
        const returnDestination = isReturn
          ? (returnRouteCustomized ? state?.returnDestination ?? null : pickup)
          : null;
        const stops = Array.isArray(state?.stops) ? state.stops.filter(isValidStopSlot) : [];
        const fixedPrice = true;
        const routeDistanceKm = state?.routeDistanceKm ?? null;
        const routeDistanceMeters = state?.routeDistanceMeters ?? (
          routeDistanceKm === null ? null : Math.round(routeDistanceKm * 1_000)
        );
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
          isReturn,
          returnScheduledAt: isReturn ? state?.returnScheduledAt ?? "" : "",
          returnPickup,
          returnDestination,
          returnRouteCustomized,
          fixedPrice,
          paymentMethod,
          fare: calculateFare({
            pickup,
            destination,
            fixedPrice,
            routeDistanceKm,
            routeDistanceMeters,
            vehicle,
            passengerCount,
            luggage,
            babySeat,
            fareConfig: DEFAULT_FARE_CONFIG,
            bookingType: state?.bookingType ?? initialState.bookingType,
            scheduledAt: state?.scheduledAt ?? "",
            isReturn,
            airportTerminalId: null,
          }),
          fareConfig: DEFAULT_FARE_CONFIG,
          routeDistanceKm,
          routeDistanceMeters,
          routeDurationText: state?.routeDurationText ?? null,
          vehicle,
          vehicleToRestore: vehicleSelection.vehicleToRestore,
          passengerCount,
          luggage,
          bookFullVehicle: false,
          babySeat,
          contact: migratedContact,
          notes: "",
          legalAccepted: false,
          submittedBooking: submittedBooking?.bookingId
            ? {
                ...submittedBooking,
                paymentMethod: submittedBooking.paymentMethod ?? paymentMethod,
              }
            : null,
          // The form used to have two steps; every stored step now lands on the only one.
          step: 1,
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
          isReturn,
          returnScheduledAt,
          returnPickup,
          returnDestination,
          returnRouteCustomized,
          fixedPrice,
          paymentMethod,
          fare,
          routeDistanceKm,
          routeDistanceMeters,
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
          isReturn,
          returnScheduledAt,
          returnPickup,
          returnDestination,
          returnRouteCustomized,
          fixedPrice,
          paymentMethod,
          fare,
          routeDistanceKm,
          routeDistanceMeters,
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

export function getStepValidity(state: BookingValidationState) {
  return getStepIssues(state).length === 0;
}

export function getStepIssues(state: BookingValidationState) {
  const hasLocations = Boolean(state.pickup && state.destination);
  const hasEmptyStop = state.stops.some((slot) => slot.location === null);
  const hasRoute = hasLocations && !hasEmptyStop && state.routeDistanceKm !== null;
  const hasTime = state.bookingType === "now" || Boolean(state.scheduledAt);
  const hasLegal = state.legalAccepted;
  const issues: string[] = [];
  const now = Date.now();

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
    issues.push("You can change your pickup time at any time.");
  }

  if (state.bookingType === "later" && state.scheduledAt) {
    const when = parseSydneyDateTimeLocal(state.scheduledAt);
    if (!when) {
      issues.push("Enter a valid pickup date and time.");
    } else if (when.getTime() < now) {
      issues.push("Pickup time can't be in the past.");
    }
  }

  if (state.isReturn) {
    const returnTime = parseSydneyDateTimeLocal(state.returnScheduledAt);
    const outboundTime =
      state.bookingType === "later" ? parseSydneyDateTimeLocal(state.scheduledAt) : null;

    if (!state.returnScheduledAt) {
      issues.push("Choose a return date and time.");
    } else if (!returnTime) {
      issues.push("Enter a valid return date and time.");
    } else if (returnTime.getTime() <= (outboundTime?.getTime() ?? now)) {
      issues.push("Return time must be after the outbound pickup.");
    } else if (returnTime.getTime() > now + MAX_BOOKING_WINDOW_MS) {
      issues.push("Return time must be within the next 90 days.");
    }

    if (!state.returnPickup) {
      issues.push("Add a return pickup location.");
    }
    if (!state.returnDestination) {
      issues.push("Add a return destination.");
    }
  }

  if (!state.contact.name.trim()) {
    issues.push("Enter the passenger name.");
  }

  if (!state.contact.phone.trim()) {
    issues.push("Enter a contact number.");
  } else if (isIncompleteAustralianNumber(state.contact.phone, state.contact.countryIso)) {
    issues.push("Check the contact number. It looks incomplete.");
  }

  if (
    state.contact.email?.trim() &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(state.contact.email.trim())
  ) {
    issues.push("Enter a valid email address.");
  }

  if (!hasLegal) {
    issues.push("Accept the collection statement, privacy notice, fare policy, and terms.");
  }

  if (
    state.paymentMethod === "online" &&
    !isTripOnlinePaymentAvailable(
      state.bookingType,
      state.scheduledAt,
      state.isReturn,
      state.returnScheduledAt,
    )
  ) {
    issues.push(
      "Online card authorization is available only when the complete trip is within the next 6 days. Choose pay to driver or Cabcharge.",
    );
  }

  return issues;
}
