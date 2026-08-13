export type BookingType = "now" | "later";

export type PassengerCount = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;

export type LuggageCount = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type LocationKind = "pickup" | "destination";

export type LocationSource = "places" | "map" | "preset" | "manual" | "current";

export type PaymentMethod = "online" | "pay_to_driver" | "cabcharge";

export type CallBookingPaymentType = "cash" | "card" | "cabcharge";

export type BookingStatus =
  | "payment_pending"
  | "pending"
  | "accepted"
  | "rejected"
  | "completed"
  | "cancelled"
  | "tomorrow"
  | "future";

export type DispatchBookingStatus = Exclude<BookingStatus, "payment_pending">;

export type BookingPaymentStatus =
  | "checkout_created"
  | "authorized"
  | "expired"
  | "authorization_cancelled"
  | "capturing"
  | "captured"
  | "capture_failed"
  | "payment_failed"
  | "pay_to_driver";

export type BookingCurrency = "AUD";

export type PricingVersion = "v1" | "v2" | "v3";

export type BookingSource = "call_booking";

export type RouteMetricsStatus = "calculated" | "unavailable";

export type AirportDirection = "pickup" | "dropoff";
export type FareDistanceBand = "up_to_12_km" | "over_12_km";

export interface FareBreakdown {
  calculatedFareCents: number;
  applicableMinimumFareCents: number;
  minimumAdjustmentCents: number;
  eveningSurchargeCents: number;
  airportPickupTollCents: number;
  finalFareCents: number;
  distanceBand?: FareDistanceBand;
  appliedFareMultiplier?: number;
  airportDirection: AirportDirection | null;
  airportTerminalId: string | null;
  eveningPricingApplied: boolean;
  eveningSurchargePercent: number;
  eveningStartTime: string | null;
  eveningEndTime: string | null;
  pricingTimezone: "Australia/Sydney";
  pricedForTimestamp?: unknown;
}

export interface Location {
  id: string;
  address: string;
  label: string;
  lat: number;
  lng: number;
  placeId?: string;
  source?: LocationSource;
}

export interface ContactDetails {
  name: string;
  countryIso?: string;
  countryCode: string;
  phone: string;
  phoneE164?: string;
  email: string;
}

export interface RouteMetrics {
  distanceKm: number | null;
  durationText: string | null;
}

export interface BookingRequestPayload {
  analyticsSessionId?: string;
  pickup: Location;
  destination: Location;
  stops: Location[];
  bookingType: BookingType;
  scheduledAt: string | null;
  fixedPrice: boolean;
  paymentMethod: PaymentMethod;
  vehicle: string;
  passengerCount: PassengerCount;
  luggage: LuggageCount;
  bookFullVehicle: boolean;
  babySeat: boolean;
  airportDirection: AirportDirection | null;
  airportTerminalId: string | null;
  clientEstimatedFareCents?: number;
  contact: ContactDetails;
  notes: string;
  legalAccepted: boolean;
}

export interface BookingCheckoutResult {
  bookingId: string;
  displayId?: string;
  checkoutUrl?: string;
  cancelToken?: string;
  status: BookingStatus;
  paymentStatus: BookingPaymentStatus;
  paymentMethod: PaymentMethod;
  fare: number;
  currency: BookingCurrency;
  routeDistanceKm: number;
  routeDurationText: string | null;
  fareBreakdown?: FareBreakdown;
}

export interface BookingStatusSnapshot {
  bookingId: string;
  status: BookingStatus;
  paymentStatus?: BookingPaymentStatus;
  updatedAt?: unknown;
}

export interface BookingRecord extends BookingRequestPayload {
  id: string;
  displayId?: string;
  bookingSource?: BookingSource;
  isReturn?: boolean;
  callBookingPaymentType?: CallBookingPaymentType;
  routeMetricsStatus?: RouteMetricsStatus;
  riderPhone?: string;
  riderAssignedAt?: unknown;
  riderAssignedByUid?: string;
  riderAssignmentRequestId?: string;
  taxiNumber?: string;
  taxiNumberUpdatedAt?: unknown;
  taxiNumberUpdatedByUid?: string;
  taxiUpdateRequestId?: string;
  taxiUpdateEmailRequestId?: string;
  status: BookingStatus;
  paymentStatus?: BookingPaymentStatus;
  fare: number;
  currency: BookingCurrency;
  routeDistanceKm: number;
  routeDurationText: string | null;
  pricingVersion: PricingVersion;
  fareBreakdown?: FareBreakdown;
  stripeCheckoutSessionId?: string | null;
  stripePaymentIntentId?: string | null;
  amountCents?: number;
  captureDeadline?: unknown;
  authorizedAt?: unknown;
  capturedAt?: unknown;
  authorizationCancelledAt?: unknown;
  checkoutExpiredAt?: unknown;
  captureError?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface BookingStatusUpdateResult {
  bookingId: string;
  status: BookingStatus;
  paymentStatus: BookingPaymentStatus;
  smsNotification?: "queued" | "already_exists" | "skipped_invalid_phone";
}

export interface AssignBookingRiderPayload {
  bookingId: string;
  riderPhone: string;
  requestId: string;
}

export interface AssignBookingRiderResult {
  bookingId: string;
  riderPhone: string;
  smsNotification: "queued" | "already_exists" | "unchanged";
  jobId?: string;
}

export interface UpdateBookingTaxiPayload {
  bookingId: string;
  taxiNumber: string;
  requestId: string;
}

export interface UpdateBookingTaxiResult {
  bookingId: string;
  taxiNumber: string;
  delivery:
    | "sms_queued"
    | "sms_already_exists"
    | "email_sent"
    | "email_already_exists"
    | "no_recipient"
    | "unchanged";
  jobId?: string;
}

export interface BookingCancelResult {
  bookingId: string;
  status: BookingStatus;
  paymentStatus: BookingPaymentStatus;
}
