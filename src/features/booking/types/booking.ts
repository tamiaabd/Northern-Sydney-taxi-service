import type { VeloraFareBreakdown } from "../../../../functions/src/velora-pricing";
import type { WebsiteId } from "@/features/websites/websites";

export type BookingType = "now" | "later";

export type PassengerCount = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;

export type LuggageCount = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type LocationKind = "pickup" | "destination";

export type LocationSource = "places" | "map" | "preset" | "manual" | "current";

export type PaymentMethod = "online" | "pay_to_driver" | "pay_card_to_driver" | "cabcharge";
export type OnlinePaymentType = "stripe_card";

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
  | "pay_to_driver"
  // Return job of a card-paid return trip: the outbound booking holds the payment.
  | "paid_with_outbound";

/** Which job of a split return booking a record is; unset for one-way bookings. */
export type TripLeg = "outbound" | "return";

export type BookingCurrency = "AUD";

export type PricingVersion = "v1" | "v2" | "v3" | "v4";

export type BookingSource = "call_booking";

export type RouteMetricsStatus = "calculated" | "unavailable";

export type AirportDirection = "pickup" | "dropoff";
export type FareDistanceBand =
  | "up_to_12_km"
  | "over_12_km"
  | "under_12_km"
  | "up_to_20_km"
  | "over_20_to_35_km"
  | "over_35_to_60_km"
  | "over_60_km";

export interface FareBreakdown {
  calculatedFareCents: number;
  applicableMinimumFareCents: number;
  minimumAdjustmentCents: number;
  eveningSurchargeCents: number;
  airportPickupTollCents: number;
  finalFareCents: number;
  oneWayFareCents?: number;
  tripMultiplier?: 1 | 2;
  rideFareCents?: number;
  estimateLowerCents?: number;
  estimateUpperCents?: number;
  estimateVersion?: "fare_estimate_v1";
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

export interface ReturnTripDetails {
  scheduledAt: string;
  pickup: Location;
  destination: Location;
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
  distanceMeters: number | null;
  distanceKm: number | null;
  durationText: string | null;
}

export interface BookingRequestPayload {
  submissionFlow?: "quick";
  /**
   * Which website the booking was made on. Selects the fare settings and the
   * Stripe return URL, and labels the booking in the shared admin portal.
   *
   * Required so a new submission path cannot forget to tag itself. The server
   * re-validates it against its own list and never treats it as authorization.
   */
  websiteId: WebsiteId;
  analyticsSessionId?: string;
  pickup: Location;
  destination: Location;
  stops: Location[];
  bookingType: BookingType;
  scheduledAt: string | null;
  isReturn: boolean;
  returnTrip: ReturnTripDetails | null;
  fixedPrice: boolean;
  paymentMethod: PaymentMethod;
  onlinePaymentType?: OnlinePaymentType | null;
  vehicle: string;
  passengerCount: PassengerCount;
  luggage: LuggageCount;
  bookFullVehicle: boolean;
  babySeat: boolean;
  airportDirection: AirportDirection | null;
  airportTerminalId: string | null;
  clientEstimatedFareCents?: number;
  acknowledgedPricingFingerprint?: string;
  acknowledgedPaymentTotalCents?: number;
  checkoutAttemptId?: string;
  contact: ContactDetails;
  notes: string;
  legalAccepted: boolean;
}

export interface BookingCheckoutResult {
  submissionFlow?: "quick";
  contactDetailsSaved?: boolean;
  contactNotificationPending?: boolean;
  contactSubmission?: { requestId: string; contact: ContactDetails };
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
  routeDistanceMeters?: number;
  routeDurationText: string | null;
  fareBreakdown?: FareBreakdown;
  rideFareCents?: number;
  estimateLowerCents?: number;
  estimateUpperCents?: number;
  onlinePaymentSurchargePercent?: number;
  onlinePaymentSurchargeCents?: number;
  paymentTotalCents?: number;
  rideFareRefundedCents?: number;
  onlinePaymentSurchargeRefundedCents?: number;
  grossRefundedCents?: number;
  remainingRideFareCents?: number;
  remainingOnlinePaymentSurchargeCents?: number;
  unallocatedRefundCents?: number;
  refundReconciliationRequired?: boolean;
}

export interface BookingPricingPreview {
  estimateLowerCents: number;
  estimateUpperCents: number;
  estimateVersion: "fare_estimate_v1";
  rideFareCents: number;
  onlinePaymentSurchargePercent: number;
  onlinePaymentSurchargeCents: number;
  paymentTotalCents: number;
  routeDistanceMeters: number;
  routeDistanceKm: number;
  routeDurationText: string | null;
  pricingVersion: "v4";
  pricingFingerprint: string;
  onlinePaymentAvailable: boolean;
  onlinePaymentUnavailableReason?: string;
  fareBreakdown: FareBreakdown;
}

export interface BookingStatusSnapshot {
  displayId?: string;
  websiteId?: WebsiteId;
  etaMinutes?: number;
  etaUpdatedAt?: unknown;
  estimatedArrivalAt?: unknown;
  bookingId: string;
  status: BookingStatus;
  paymentStatus?: BookingPaymentStatus;
  updatedAt?: unknown;
}

// `websiteId` is omitted and redeclared as optional: a new submission must carry
// one, but records stored before the shared admin rollout have none.
export interface BookingRecord
  extends Omit<BookingRequestPayload, "websiteId" | "isReturn" | "returnTrip"> {
  /**
   * Use `resolveWebsiteId` rather than reading this directly, so untagged
   * records are not silently attributed to a website.
   */
  websiteId?: WebsiteId;
  id: string;
  displayId?: string;
  bookingSource?: BookingSource;
  isReturn?: boolean;
  returnTrip?: ReturnTripDetails | null;
  /** A return trip is dispatched as two linked jobs; see functions/src/return-jobs.ts. */
  tripLeg?: TripLeg;
  linkedBookingId?: string;
  linkedDisplayId?: string;
  /** This job's one-way fare for the driver; `fare` stays what the customer pays. */
  jobFareCents?: number;
  callBookingPaymentType?: CallBookingPaymentType;
  routeMetricsStatus?: RouteMetricsStatus;
  etaMinutes?: number;
  etaUpdatedAt?: unknown;
  etaUpdateRequestId?: string;
  etaEmailStatus?: "sent" | "pending" | "not_available" | "not_requested";
  estimatedArrivalAt?: unknown;
  contactDetailsSaved?: boolean;
  riderPhone?: string;
  riderAssignedAt?: unknown;
  riderAssignedByUid?: string;
  riderAssignmentRequestId?: string;
  taxiNumber?: string;
  taxiNumberUpdatedAt?: unknown;
  taxiNumberUpdatedByUid?: string;
  taxiUpdateRequestId?: string;
  taxiUpdateEmailRequestId?: string;
  /** The latest customer email and its result. */
  lastCustomerEmail?: LastCustomerEmail;
  /** Set when an admin replaces the original quote; `fare` is then the agreed price. */
  fareEditedAt?: unknown;
  lastEditedAt?: unknown;
  status: BookingStatus;
  paymentStatus?: BookingPaymentStatus;
  fare: number;
  currency: BookingCurrency;
  routeDistanceKm: number;
  routeDistanceMeters?: number;
  routeDurationText: string | null;
  pricingVersion: PricingVersion;
  fareBreakdown?: FareBreakdown;
  veloraFareBreakdown?: VeloraFareBreakdown;
  stripeCheckoutSessionId?: string | null;
  stripePaymentIntentId?: string | null;
  amountCents?: number;
  rideFareCents?: number;
  estimateLowerCents?: number;
  estimateUpperCents?: number;
  estimateVersion?: "fare_estimate_v1";
  onlinePaymentSurchargePercent?: number;
  onlinePaymentSurchargeCents?: number;
  paymentTotalCents?: number;
  captureDeadline?: unknown;
  rideFareRefundedCents?: number;
  onlinePaymentSurchargeRefundedCents?: number;
  grossRefundedCents?: number;
  remainingRideFareCents?: number;
  remainingOnlinePaymentSurchargeCents?: number;
  unallocatedRefundCents?: number;
  refundReconciliationRequired?: boolean;
  authorizedAt?: unknown;
  capturedAt?: unknown;
  authorizationCancelledAt?: unknown;
  checkoutExpiredAt?: unknown;
  captureError?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface LastCustomerEmail {
  kind: string;
  subject: string;
  to: string;
  status: "sent" | "failed";
  at?: unknown;
}

/** What happened to the optional customer email of an admin action. */
export type EmailNotification = "sent" | "failed" | "no_email" | "not_requested";

export interface BookingRecipientChannels {
  email: boolean;
  sms: boolean;
}

export interface BookingRecipient {
  id: string;
  name: string;
  email: string | null;
  phoneE164: string | null;
  channels: BookingRecipientChannels;
  websiteIds: WebsiteId[];
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdByUid?: string;
  updatedByUid?: string;
}

export interface BookingRecipientInput {
  name: string;
  email: string;
  phone: string;
  channels: BookingRecipientChannels;
  websiteIds: WebsiteId[];
  active: boolean;
}

export interface BookingRecipientMutationResult {
  recipientId: string;
}

export interface UpdateBookingRecipientPayload extends BookingRecipientInput {
  recipientId: string;
}

export interface DeleteBookingRecipientPayload {
  recipientId: string;
}

export interface BookingStatusUpdateResult {
  bookingId: string;
  status: BookingStatus;
  paymentStatus: BookingPaymentStatus;
  smsNotification?: "queued" | "already_exists" | "skipped_invalid_phone" | "not_requested";
  emailNotification?: EmailNotification;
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
  sendSms: boolean;
  sendEmail: boolean;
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
    | "no_notification"
    | "unchanged";
  jobId?: string;
  emailNotification?: EmailNotification;
}

export type BookingEditChannelStatus = "queued" | "not_requested" | "not_available";

export interface UpdateBookingDetailsPayload {
  bookingId: string;
  requestId: string;
  contact: { name: string; phone: string; email: string };
  pickup: Location;
  destination: Location;
  stops: Location[];
  bookingType: BookingType;
  scheduledAt: string | null;
  vehicle: string;
  passengerCount: PassengerCount;
  luggage: LuggageCount;
  babySeat: boolean;
  notes: string;
  callBookingPaymentType: CallBookingPaymentType | null;
  fareCents: number;
  routeDistanceKm: number | null;
  routeDurationText: string | null;
  notify: { sms: boolean; email: boolean; rider: boolean };
}

export interface UpdateBookingDetailsResult {
  bookingId: string;
  changed: string[];
  smsNotification: BookingEditChannelStatus;
  riderSmsNotification: BookingEditChannelStatus;
  emailNotification: EmailNotification;
}

export interface BookingCancelResult {
  bookingId: string;
  status: BookingStatus;
  paymentStatus: BookingPaymentStatus;
}

export interface RefundBookingPaymentResult {
  rideFareRefundCents: number;
  surchargeRefundCents: number;
  grossRefundCents: number;
  stripeRefundId: string;
  status: string;
}

export interface TrackingUpdateResult {
  bookingId: string;
  contactDetailsSaved?: boolean;
  estimatedArrivalAtMs: number | null;
  emailStatus: "sent" | "pending" | "not_available" | "not_requested";
  smsStatus: "queued" | "not_available" | "not_requested";
}
