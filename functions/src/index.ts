import {
  calculateVeloraFare,
  DEFAULT_VELORA_FARE,
  VELORA_FARE_COLLECTION,
  VELORA_FARE_DOCUMENT,
  VELORA_VEHICLE_CAPACITY,
  type VeloraFareBreakdown,
  type VeloraFareConfig,
} from "./velora-pricing.js";
import "./runtime-options.js";
import { bookingTrackingUrl, trackingNotification } from "./arrival-notification.js";
import { bookingRequestFingerprint, checkoutAttemptKey } from "./booking-attempt.js";
import { createBookingEmailClientResolver } from "./booking-email-client.js";
import {
  FARE_QUOTE_FIELDS,
  isEditableBookingStatus,
  isFareLocked,
  isRouteChanged,
  planFareEdit,
  summarizeBookingChanges,
  type BookingEditSnapshot,
} from "./booking-edit.js";
import { getApps, initializeApp } from "firebase-admin/app";
import {
  FieldValue,
  Timestamp,
  getFirestore,
  type DocumentReference,
  type Transaction,
} from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { defineBoolean, defineSecret, defineString } from "firebase-functions/params";
import { onInit } from "firebase-functions/v2/core";
import { HttpsError, onCall, onRequest } from "firebase-functions/v2/https";
import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { Resend } from "resend";
import Stripe from "stripe";
import {
  isSupportedCountry,
  parsePhoneNumberFromString,
} from "libphonenumber-js/max";
import {
  addInitialOperationalEventsToBatch,
  getBookingAnalyticsSessionId,
  reconcileAttribution,
  recordOperationalEvent,
} from "./analytics.js";
import {
  calculateFareAmounts,
  calculateCumulativeRefundAllocation,
  calculateFareEstimateRange,
  calculateOnlinePaymentAmounts,
  type FarePricingConfig,
  type FarePricingResult,
} from "./fare-pricing.js";
import { isActiveAirportTerminalId, isRecognizedAirportLocation } from "./airports.js";
import { getWebsiteBaseUrl } from "./website-routing.js";
import {
  DEFAULT_WEBSITE_ID,
  getFareDocumentId,
  getWebsiteConfig,
  isWebsiteId,
  type WebsiteId,
} from "./websites.js";
import {
  CONTACT_MESSAGES_PER_IP_PER_HOUR,
  CONTACT_RATE_LIMIT_COLLECTION,
  MAX_MESSAGE_BODY_LENGTH,
  MAX_MESSAGE_EMAIL_LENGTH,
  MAX_MESSAGE_NAME_LENGTH,
  MAX_MESSAGE_PHONE_LENGTH,
  MAX_MESSAGE_SUBJECT_LENGTH,
  MESSAGES_COLLECTION,
  buildContactRateLimitKey,
  hasUsableReplyChannel,
  isValidContactEmail,
  normalizeSourcePage,
  type ContactMessageInput,
} from "./messages.js";
import {
  PAID_WITH_OUTBOUND,
  outboundLegFields,
  returnJobId,
  returnLegFields,
  splitReturnFareCents,
  type TripLeg,
} from "./return-jobs.js";

export {
  analyticsMaintenance,
  getAnalyticsReport,
  getRecentAnalyticsActivity,
  ingestAnalyticsBatch,
} from "./analytics.js";

const googleMapsServerApiKey = defineSecret("GOOGLE_MAPS_SERVER_API_KEY");
const stripeSecretKey = defineSecret("STRIPE_SECRET_KEY");
const stripeWebhookSecret = defineSecret("STRIPE_WEBHOOK_SECRET");
const stripeSurchargePaymentMethodConfigurationId = defineString(
  "STRIPE_SURCHARGE_PAYMENT_METHOD_CONFIGURATION_ID",
  { default: "" },
);
const onlineSurchargeOctober2026Verified = defineString(
  "ONLINE_SURCHARGE_OCTOBER_2026_VERIFIED",
  { default: "false" },
);
const resendApiKey = defineSecret("RESEND_API_KEY");
const airportTaxiResendApiKey = defineSecret("RESEND_API_KEY_AIRPORT_TAXI");
const bookingEmailSecrets = [resendApiKey, airportTaxiResendApiKey];
// Velora's Resend key stays in Velora's own Firebase project. The functions'
// runtime service account has Secret Manager Secret Accessor on that one secret.
const veloraResendSecretVersion = defineString("VELORA_RESEND_API_KEY_SECRET", {
  default: "projects/luxury-vehicle-booking/secrets/RESEND_API_KEY/versions/latest",
});

async function readVeloraResendApiKey() {
  // Local override for tests and the emulator; production reads Secret Manager.
  const localKey = process.env.RESEND_API_KEY_VELORA?.trim();
  if (localKey) return localKey;

  const { SecretManagerServiceClient } = await import("@google-cloud/secret-manager");
  const [version] = await new SecretManagerServiceClient().accessSecretVersion({
    name: veloraResendSecretVersion.value(),
  });
  return version.payload?.data?.toString() ?? "";
}
const appBaseUrl = defineString("APP_BASE_URL", { default: "https://northernsilvertaxisydney.com.au" });
// Silver Cab is hosted on its own domain. Stripe return URLs must send the
// customer back to the website they booked on, so this overrides APP_BASE_URL for
// Silver Cab bookings. Left empty, Silver Cab falls back to APP_BASE_URL.
const appBaseUrlSilverCab = defineString("APP_BASE_URL_SILVER_CAB", { default: "" });
const appBaseUrlAirportTaxi = defineString("APP_BASE_URL_AIRPORT_TAXI", { default: "https://airporttaxisydney.com" });
// Off by default so the contact form keeps working until App Check is registered
// for BOTH websites' domains. Turn it on once that is done (see the deployment
// notes) — enabling it before then would silently reject real customers.
const messagesRequireAppCheck = defineBoolean("MESSAGES_REQUIRE_APP_CHECK", { default: false });

// Browser origins allowed to call the public contact endpoint. Firebase callables
// otherwise default to allowing every origin.
const CONTACT_MESSAGE_ORIGINS = [
  "https://northernsilvertaxisydney.com.au",
  "https://www.northernsilvertaxisydney.com.au",
  "https://silver-texi.web.app",
  "https://silver-texi.firebaseapp.com",
  "https://silver-cab-sydney-2026.web.app",
  "https://silver-cab-sydney-2026.firebaseapp.com",
  "https://airporttaxisydney.com",
  "https://www.airporttaxisydney.com",
  "https://airport-taxi-844c4.web.app",
  "https://airport-taxi-844c4.firebaseapp.com",
  "https://velorachauffeurhirecars.com.au",
  "https://www.velorachauffeurhirecars.com.au",
  "https://luxury-vehicle-booking.web.app",
  "https://luxury-vehicle-booking.firebaseapp.com",
  "http://localhost:3000",
];
const resendAdminEmail = defineString("RESEND_ADMIN_EMAIL", {
  default: "silvercabsydney6@gmail.com",
});
const resendFromEmail = defineString("RESEND_FROM_EMAIL", {
  default: "Northern Silver Taxi Sydney <book@northernsilvertaxisydney.com.au>",
});
const REGION = "us-central1";
const BUSINESS_PHONE_DISPLAY = "1300 046 956";
// Websites with their own customer line; all others use the dispatch number above.
const WEBSITE_SUPPORT_PHONE_DISPLAY: Partial<Record<WebsiteId, string>> = {
  velora: "0498 374 409",
};

function getBookingSupportPhone(booking: Pick<BookingRecord, "websiteId">) {
  return WEBSITE_SUPPORT_PHONE_DISPLAY[resolveStoredWebsiteId(booking.websiteId)] ?? BUSINESS_PHONE_DISPLAY;
}
const BUSINESS_EMAIL = "book@northernsilvertaxisydney.com.au";
const BUSINESS_WEBSITE = "northernsilvertaxisydney.com.au";
const VEHICLE_NAME = "Sedan";
const CURRENCY = "AUD";
const DEFAULT_STANDARD_MINIMUM_FARE = 38;
const DEFAULT_AIRPORT_PICKUP_MINIMUM_FARE = 45;
const DEFAULT_AIRPORT_DROPOFF_MINIMUM_FARE = 40;
const MIN_MINIMUM_FARE = 0;
const MAX_MINIMUM_FARE = 1_000;
const MAX_LUGGAGE_COUNT = 7;
const BOOKING_RECIPIENTS_COLLECTION = "bookingRecipients";
const MAX_ACTIVE_BOOKING_RECIPIENTS = 25;
const MAX_BOOKING_RECIPIENT_NAME_LENGTH = 120;
const MAX_BOOKING_RECIPIENT_EMAIL_LENGTH = 254;
const ADMIN_BOOKINGS_URL = "https://silver-texi.web.app/admin/bookings";
// Pickup + up to 5 destinations per trip => at most 4 intermediate stops. Mirrors the frontend.
const MAX_STOPS = 4;
// Admin-controlled distance adjustments and minimums. Each website owns its own
// document in this collection; see `getFareDocumentId` in ./websites.ts.
const FARE_CONFIG_COLLECTION = "settings";
const DEFAULT_FARE_MULTIPLIER = 1;
const MIN_FARE_MULTIPLIER = 0.5;
const MAX_FARE_MULTIPLIER = 1.5;
const DEFAULT_EVENING_PRICING_ENABLED = true;
const DEFAULT_EVENING_SURCHARGE_PERCENT = 20;
const MIN_EVENING_SURCHARGE_PERCENT = 0;
const MAX_EVENING_SURCHARGE_PERCENT = 100;
const DEFAULT_EVENING_START_TIME = "18:00";
const DEFAULT_EVENING_END_TIME = "06:00";
const DEFAULT_AIRPORT_PICKUP_TOLL = 6.25;
const MIN_AIRPORT_PICKUP_TOLL = 0;
const MAX_AIRPORT_PICKUP_TOLL = 100;
const DEFAULT_ONLINE_PAYMENT_SURCHARGE_ENABLED = true;
const DEFAULT_ONLINE_PAYMENT_SURCHARGE_PERCENT = 5;
const MIN_ONLINE_PAYMENT_SURCHARGE_PERCENT = 0;
const MAX_ONLINE_PAYMENT_SURCHARGE_PERCENT = 5;
const AUTHORIZATION_MAX_MS = 6 * 24 * 60 * 60 * 1000;
const MAX_BOOKING_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;
const ANALYTICS_SESSION_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type BookingType = "now" | "later";
type AirportDirection = "pickup" | "dropoff";
type BookingStatus =
  | "payment_pending"
  | "pending"
  | "accepted"
  | "rejected"
  | "completed"
  | "cancelled"
  | "tomorrow"
  | "future";
type AdminBookingStatus = Exclude<BookingStatus, "payment_pending">;
type BookingPaymentStatus =
  | "checkout_created"
  | "authorized"
  | "expired"
  | "authorization_cancelled"
  | "capturing"
  | "captured"
  | "capture_failed"
  | "payment_failed"
  | "pay_to_driver"
  | typeof PAID_WITH_OUTBOUND;
type LocationSource = "places" | "map" | "preset" | "manual" | "current";
type PassengerCount = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;
type LuggageCount = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
type PaymentMethod = "online" | "pay_to_driver" | "pay_card_to_driver" | "cabcharge";
type OnlinePaymentType = "stripe_card";
type CallBookingPaymentType = "cash" | "card" | "cabcharge";
type StripeMetadata = Record<string, string>;

interface StripeCharge {
  payment_method_details?: {
    card?: {
      capture_before?: number;
    } | null;
  } | null;
}

interface StripePaymentIntent {
  id: string;
  status: string;
  metadata?: StripeMetadata | null;
  latest_charge?: string | StripeCharge | null;
  amount_received?: number;
  currency?: string;
}

interface StripeCheckoutSession {
  id: string;
  created?: number;
  status?: string;
  metadata?: StripeMetadata | null;
  payment_intent?: string | StripePaymentIntent | null;
  url?: string | null;
}

interface StripeRefund {
  id: string;
  created?: number;
  status?: string | null;
  amount?: number;
  currency?: string;
  payment_intent?: string | StripePaymentIntent | null;
  metadata?: StripeMetadata | null;
}

interface StripeWebhookEvent {
  id: string;
  type: string;
  created: number;
  data: {
    object: unknown;
  };
}

interface Location {
  id: string;
  address: string;
  label: string;
  lat: number;
  lng: number;
  placeId?: string;
  source?: LocationSource;
}

interface ReturnTripDetails {
  scheduledAt: string;
  pickup: Location;
  destination: Location;
}

interface ContactDetails {
  name: string;
  countryIso?: string;
  countryCode: string;
  phone: string;
  phoneE164?: string;
  email?: string;
}

interface BookingRequestPayload {
  submissionFlow?: "quick";
  // Which public website this booking came from. A tenant tag only: it selects
  // fares, branding, and the return URL, and never grants any privilege.
  websiteId: WebsiteId;
  pickup: Location;
  destination: Location;
  stops: Location[];
  bookingType: BookingType;
  scheduledAt: string | null;
  isReturn: boolean;
  returnTrip: ReturnTripDetails | null;
  fixedPrice: boolean;
  paymentMethod: PaymentMethod;
  onlinePaymentType: OnlinePaymentType | null;
  vehicle: string;
  passengerCount: PassengerCount;
  luggage: LuggageCount;
  bookFullVehicle: boolean;
  babySeat: boolean;
  airportDirection: AirportDirection | null;
  airportTerminalId: string | null;
  clientEstimatedFareCents: number | null;
  acknowledgedPricingFingerprint: string | null;
  acknowledgedPaymentTotalCents: number | null;
  checkoutAttemptId: string | null;
  contact: ContactDetails;
  notes: string;
  legalAccepted: boolean;
}

interface ParsedBookingRequestPayload extends BookingRequestPayload {
  analyticsSessionId?: string;
}

interface FareConfig extends FarePricingConfig {
  eveningPricingEnabled: boolean;
  eveningStartTime: string;
  eveningEndTime: string;
  onlinePaymentSurchargeEnabled: boolean;
  onlinePaymentSurchargePercent: number;
}

interface FareBreakdown extends FarePricingResult {
  oneWayFareCents: number;
  tripMultiplier: 1 | 2;
  rideFareCents: number;
  estimateLowerCents: number;
  estimateUpperCents: number;
  estimateVersion: "fare_estimate_v1";
  airportDirection: AirportDirection | null;
  airportTerminalId: string | null;
  eveningPricingApplied: boolean;
  eveningSurchargePercent: number;
  eveningStartTime: string | null;
  eveningEndTime: string | null;
  pricingTimezone: typeof BUSINESS_TIME_ZONE;
  pricedForTimestamp: Timestamp;
}

interface DirectionsResponse {
  status?: string;
  error_message?: string;
  routes?: Array<{
    legs?: Array<{
      distance?: {
        value?: number;
      };
      duration?: {
        value?: number;
        text?: string;
      };
    }>;
  }>;
}

interface RouteMetrics {
  distanceMeters: number;
  distanceKm: number;
  durationText: string | null;
}

interface UpdateBookingStatusPayload {
  bookingId: string;
  status: AdminBookingStatus;
  sendSms: boolean;
  sendEmail: boolean;
  requestId: string | null;
}

interface AssignBookingRiderPayload {
  bookingId: string;
  riderPhone: string;
  requestId: string;
}

interface UpdateBookingTaxiPayload {
  bookingId: string;
  taxiNumber: string;
  requestId: string;
  sendSms: boolean;
  sendEmail: boolean;
}

interface UpdateBookingDetailsPayload {
  bookingId: string;
  requestId: string;
  contact: Record<string, unknown>;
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

type CustomerEmailKind =
  | "booking_received"
  | "booking_status"
  | "call_booking"
  | "taxi_update"
  | "arrival_update"
  | "contact_attachment"
  | "booking_update"
  | "booking_refund"
  | "booking_cancelled";
type CustomerEmailOutcome = "sent" | "failed" | "no_email";

/** What the admin sees for the latest customer email. The body is kept only to retry a failure. */
interface LastCustomerEmail {
  kind: CustomerEmailKind;
  subject: string;
  to: string;
  status: "sent" | "failed";
  idempotencyKey: string;
  at: Timestamp;
  text?: string;
  html?: string;
}

interface CancelBookingPayload {
  bookingId: string;
  cancelToken: string;
}

interface RefundBookingPaymentPayload {
  bookingId: string;
  rideFareRefundCents: number;
  fullRefund: boolean;
  requestId: string;
  sendSms: boolean;
  sendEmail: boolean;
}

interface BookingRecord
  extends Omit<BookingRequestPayload, "isReturn" | "returnTrip"> {
  bookingSource?: "call_booking";
  contactDetailsSaved?: boolean;
  estimatedArrivalAt?: Timestamp;
  etaMinutes?: number;
  etaUpdatedAt?: Timestamp;
  etaUpdateRequestId?: string;
  isReturn?: boolean;
  returnTrip?: ReturnTripDetails | null;
  callBookingPaymentType?: CallBookingPaymentType;
  routeMetricsStatus?: "calculated" | "unavailable";
  status: BookingStatus;
  paymentStatus: BookingPaymentStatus;
  fare: number;
  currency: typeof CURRENCY;
  routeDistanceKm: number;
  routeDistanceMeters?: number;
  routeDurationText: string | null;
  pricingVersion: "v1" | "v2" | "v3" | "v4";
  fareBreakdown?: FareBreakdown;
  veloraFareBreakdown?: VeloraFareBreakdown;
  displayId: string;
  taxiNumber?: string;
  riderPhone?: string;
  riderAssignmentRequestId?: string;
  taxiUpdateRequestId?: string;
  taxiUpdateEmailRequestId?: string;
  stripeCheckoutSessionId?: string | null;
  stripePaymentIntentId?: string | null;
  customerCancelToken?: string | null;
  amountCents: number;
  rideFareCents?: number;
  estimateLowerCents?: number;
  estimateUpperCents?: number;
  estimateVersion?: "fare_estimate_v1";
  onlinePaymentSurchargePercent?: number;
  onlinePaymentSurchargeCents?: number;
  paymentTotalCents?: number;
  pricingFingerprint?: string;
  /** Set on both jobs of a split return booking; see return-jobs.ts. */
  tripLeg?: TripLeg;
  linkedBookingId?: string;
  linkedDisplayId?: string;
  /** This job's one-way fare for the driver; `fare` stays what the customer pays. */
  jobFareCents?: number;
  /** Set when an admin replaces the original quote; `fare` is then the agreed price. */
  fareEditedAt?: Timestamp;
  lastEditedAt?: Timestamp;
  lastCustomerEmail?: LastCustomerEmail;
}

interface CallBookingRequestPayload {
  websiteId: WebsiteId;
  phone: string;
  message: string;
  name: string;
  email: string;
  sendSms: boolean;
  sendEmail: boolean;
  pickup: Location;
  destination: Location;
  stops: Location[];
  vehicle: string;
  passengerCount: PassengerCount;
  luggage: LuggageCount;
  callBookingPaymentType: CallBookingPaymentType;
  isReturn: boolean;
  returnTrip: ReturnTripDetails | null;
  fareCents: number;
  taxiNumber?: string;
  instructions: string;
  bookingType: BookingType;
  scheduledAt: string | null;
  routeDistanceKm: number | null;
  routeDurationText: string | null;
}

interface BookingRecipientChannels {
  email: boolean;
  sms: boolean;
}

interface BookingRecipientRecord {
  name: string;
  email: string | null;
  phoneE164: string | null;
  channels: BookingRecipientChannels;
  websiteIds: WebsiteId[];
  active: boolean;
  createdAt?: FirebaseFirestore.FieldValue | FirebaseFirestore.Timestamp;
  updatedAt?: FirebaseFirestore.FieldValue | FirebaseFirestore.Timestamp;
  createdByUid?: string;
  updatedByUid?: string;
}

interface BookingRecipientInput extends BookingRecipientRecord {
  createdAt?: never;
  updatedAt?: never;
  createdByUid?: never;
  updatedByUid?: never;
}

type SmsJobStatus = "pending" | "sending" | "sent" | "failed";
type SmsJobType =
  | "booking_confirmation"
  | "booking_completion"
  | "booking_status"
  | "booking_refund"
  | "booking_recipient_notification"
  | "manual";

interface SmsJobRecord {
  phone: string;
  message: string;
  status: SmsJobStatus;
  type: SmsJobType;
  bookingId?: string;
  bookingDisplayId?: string;
  bookingStatus?: AdminBookingStatus;
  refundId?: string;
  purpose?: "rider_assignment" | "taxi_update" | "booking_recipient_notification" | "arrival_update" | "contact_attachment" | "booking_update" | "booking_update_rider";
  recipientId?: string;
  requestId?: string;
  createdByUid?: string | null;
  claimedByUid?: string | null;
  attempts: number;
  createdAt?: FirebaseFirestore.FieldValue;
  updatedAt?: FirebaseFirestore.FieldValue;
}

let stripeClient: Stripe.Stripe | null = null;
const getResendClient = createBookingEmailClientResolver({
  readSharedKey: () => resendApiKey.value(),
  readAirportTaxiKey: () => airportTaxiResendApiKey.value(),
  readVeloraKey: readVeloraResendApiKey,
  createClient: (apiKey) => new Resend(apiKey),
});
let cachedDb: ReturnType<typeof getFirestore> | null = null;

function getDb() {
  if (!cachedDb) {
    if (!getApps().length) {
      initializeApp();
    }

    cachedDb = getFirestore();
  }

  return cachedDb;
}

onInit(() => {
  getDb();
});

// Human-facing booking reference is generated in the operator's local time so the
// DDMMYY date and the daily order counter roll over at the right local midnight.
const BUSINESS_TIME_ZONE = "Australia/Sydney";

// Builds the DDMMYY prefix in BUSINESS_TIME_ZONE. Using Intl is DST-safe and avoids
// manual UTC-offset math (en-GB gives day/month/year, 2-digit year).
function getDisplayDatePrefix() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: BUSINESS_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("day")}${get("month")}${get("year")}`;
}

// Returns an 8-char reference: DDMMYY + a daily order counter that resets each local day.
// The counter is read-modified-written in a transaction so concurrent bookings stay ordered.
// Order is zero-padded to 2 digits (01..99) and naturally grows to 3 digits past 99/day.
async function generateDisplayBookingId(): Promise<string> {
  const datePrefix = getDisplayDatePrefix();
  const counterRef = getDb().collection("counters").doc("dailyBookingSequence");

  const seq = await getDb().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(counterRef);
    const sameDay = snapshot.exists && snapshot.get("dateKey") === datePrefix;
    const next = sameDay ? ((snapshot.get("seq") as number) ?? 0) + 1 : 1;

    transaction.set(counterRef, {
      dateKey: datePrefix,
      seq: next,
      updatedAt: FieldValue.serverTimestamp(),
    });

    return next;
  });

  return `${datePrefix}${String(seq).padStart(2, "0")}`;
}

async function reserveCheckoutAttempt(checkoutAttemptId: string, pricingFingerprint: string, requestFingerprint: string, websiteId: WebsiteId) {
  const attemptKey = checkoutAttemptKey(checkoutAttemptId);
  const attemptRef = getDb().collection("checkoutAttempts").doc(attemptKey);
  const candidateBookingRef = getDb().collection("bookings").doc();
  const candidateCancelToken = createCustomerCancelToken();
  const datePrefix = getDisplayDatePrefix();
  const counterRef = getDb().collection("counters").doc("dailyBookingSequence");

  return getDb().runTransaction(async (transaction) => {
    const attemptSnapshot = await transaction.get(attemptRef);
    if (attemptSnapshot.exists) {
      if (attemptSnapshot.get("state") === "rejected") {
        throw new HttpsError("failed-precondition", "Review the booking details before submitting again.", { bookingNotCreated: true });
      }
      if (attemptSnapshot.get("requestFingerprint") && attemptSnapshot.get("requestFingerprint") !== requestFingerprint) {
        throw new HttpsError("failed-precondition", "This request ID belongs to different booking details.");
      }
      if (attemptSnapshot.get("pricingFingerprint") !== pricingFingerprint) {
        throw new HttpsError(
          "failed-precondition",
          "This checkout attempt belongs to different pricing. Please confirm again.",
        );
      }
      return {
        attemptRef,
        bookingId: attemptSnapshot.get("bookingId") as string,
        displayId: attemptSnapshot.get("displayId") as string,
        customerCancelToken: attemptSnapshot.get("customerCancelToken") as string,
        completedResponse: attemptSnapshot.get("completedResponse") as
          | Record<string, unknown>
          | undefined,
      };
    }

    const counterSnapshot = await transaction.get(counterRef);
    const sameDay = counterSnapshot.exists && counterSnapshot.get("dateKey") === datePrefix;
    const next = sameDay ? ((counterSnapshot.get("seq") as number) ?? 0) + 1 : 1;
    const displayId = `${datePrefix}${String(next).padStart(2, "0")}`;
    transaction.set(counterRef, {
      dateKey: datePrefix,
      seq: next,
      updatedAt: FieldValue.serverTimestamp(),
    });
    transaction.create(attemptRef, {
      requestFingerprint,
      websiteId,
      checkoutAttemptId,
      bookingId: candidateBookingRef.id,
      displayId,
      customerCancelToken: candidateCancelToken,
      pricingFingerprint,
      state: "reserved",
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return {
      attemptRef,
      bookingId: candidateBookingRef.id,
      displayId,
      customerCancelToken: candidateCancelToken,
      completedResponse: undefined,
    };
  });
}

function getStripeClient() {
  if (!stripeClient) {
    const secretKey = stripeSecretKey.value();

    if (!secretKey) {
      throw new HttpsError("failed-precondition", "Stripe secret key is not configured.");
    }

    stripeClient = new Stripe(secretKey);
  }

  return stripeClient;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatBookingTime(booking: BookingRecord) {
  if (booking.bookingType === "now") {
    return "Book for now";
  }

  if (!booking.scheduledAt) {
    return "Not provided";
  }

  return booking.scheduledAt.replace("T", " ");
}

function formatReturnTime(booking: BookingRecord) {
  return booking.returnTrip?.scheduledAt
    ? booking.returnTrip.scheduledAt.replace("T", " ")
    : "Arrange with customer";
}

function getReturnTripFields(booking: BookingRecord): [string, string][] {
  const returnJobLabel = formatReturnJobTripLabel(booking);
  if (returnJobLabel) {
    return [["Trip type", returnJobLabel]];
  }

  if (!booking.isReturn) {
    return [["Trip type", "One way"]];
  }

  return [
    ["Trip type", "Return"],
    ["Return time", formatReturnTime(booking)],
    ...(booking.returnTrip
      ? ([
          ["Return pickup", booking.returnTrip.pickup.address],
          ["Return destination", booking.returnTrip.destination.address],
        ] as [string, string][])
      : []),
  ];
}

function formatMoney(amount: number, currency: string) {
  return `${amount.toFixed(2)} ${currency}`;
}

function formatVeloraCustomerFare(booking: BookingRecord) {
  return booking.websiteId === "velora" && Number.isFinite(booking.fare) && booking.fare > 0
    ? formatMoney(booking.fare, booking.currency)
    : null;
}

function formatRouteMetrics(booking: BookingRecord) {
  const distance = `${booking.routeDistanceKm.toFixed(1)} km`;

  return booking.routeDurationText ? `${distance}, ${booking.routeDurationText}` : distance;
}

function getPassengerPreference(booking: BookingRecord) {
  const parts = [
    booking.bookFullVehicle
      ? "Full vehicle"
      : `${booking.passengerCount} passenger${booking.passengerCount === 1 ? "" : "s"}`,
  ];

  if (booking.luggage > 0) {
    parts.push(`${booking.luggage} bag${booking.luggage === 1 ? "" : "s"}`);
  }

  if (booking.babySeat) {
    parts.push("baby seat");
  }

  return parts.join(", ");
}

function getPaymentMethodLabel(paymentMethod: PaymentMethod) {
  if (paymentMethod === "pay_to_driver") {
    return "Pay to driver";
  }

  if (paymentMethod === "pay_card_to_driver") {
    return "Card (pay to driver)";
  }

  if (paymentMethod === "cabcharge") {
    return "Pay with Cabcharge";
  }

  return "Online payment";
}

function getOptionalText(value: string) {
  return value.trim() || "None";
}

// Keep in sync with src/features/admin/lib/contact-phone.ts. Unverified
// numbers are stored as typed and may already include the calling code.
function formatContactPhone(contact: { countryCode?: string; phone?: string }) {
  if (!contact.phone?.trim()) return "Contact details not provided";
  const countryCode = (contact.countryCode ?? "").trim();
  let phone = (contact.phone ?? "").trim();

  const lastPlus = phone.lastIndexOf("+");
  if (lastPlus > 0) {
    phone = phone.slice(lastPlus);
  }
  if (phone.startsWith("00")) {
    phone = `+${phone.slice(2)}`;
  }

  if (!phone.startsWith("+")) {
    return [countryCode, phone].filter(Boolean).join(" ");
  }

  if (countryCode && phone.startsWith(countryCode)) {
    return [countryCode, phone.slice(countryCode.length).trim()].filter(Boolean).join(" ");
  }

  return phone;
}

function hasDispatchFare(booking: BookingRecord) {
  return booking.bookingSource === "call_booking" || Boolean(booking.fareEditedAt);
}

function formatCustomerFareEstimate(booking: BookingRecord) {
  // The customer's quote and any payment belong to the outbound booking.
  if (booking.tripLeg === "return") {
    return `Included in booking ${booking.linkedDisplayId ?? ""}`.trim();
  }

  // Phone bookings and admin-edited fares are agreed prices, not website estimates.
  if (hasDispatchFare(booking)) {
    return `$${formatMoney(booking.fare, booking.currency)}`;
  }

  if (
    typeof booking.estimateLowerCents === "number" &&
    typeof booking.estimateUpperCents === "number"
  ) {
    return `Est. $${(booking.estimateLowerCents / 100).toFixed(0)}–$${(
      booking.estimateUpperCents / 100
    ).toFixed(0)}`;
  }

  return `Historical fare record: ${formatMoney(booking.fare, booking.currency)}`;
}

function getAdminBookingEmailFields(booking: BookingRecord) {
  return [
    ["Booking ID", booking.displayId],
    ["Status", booking.status],
    ["Payment status", booking.paymentStatus],
    ["Payment method", getPaymentMethodLabel(booking.paymentMethod)],
    ...(booking.websiteId === "velora" ? [] : [["Ride fare", formatMoney(booking.fare, booking.currency)]] as [string, string][]),
    ...(booking.paymentMethod === "online" &&
    typeof booking.onlinePaymentSurchargeCents === "number" &&
    typeof booking.paymentTotalCents === "number"
      ? ([
          [
            `Online card surcharge (${booking.onlinePaymentSurchargePercent ?? 0}%)`,
            formatMoney(booking.onlinePaymentSurchargeCents / 100, booking.currency),
          ],
          [
            "Amount authorized online",
            formatMoney(booking.paymentTotalCents / 100, booking.currency),
          ],
        ] as [string, string][])
      : []),
    ["Route", formatRouteMetrics(booking)],
    ["Pickup", booking.pickup.address],
    ...(booking.stops ?? []).map((stop, index): [string, string] => [
      `Stop ${index + 1}`,
      stop.address,
    ]),
    ["Destination", booking.destination.address],
    ["Pickup time", formatBookingTime(booking)],
    ...getReturnTripFields(booking),
    ["Customer", booking.contact.name || "Contact details not provided"],
    ["Phone", formatContactPhone(booking.contact)],
    ["Email", booking.contact.email || "Contact details not provided"],
    ["Vehicle", booking.vehicle],
    ["Passengers", getPassengerPreference(booking)],
    ["Luggage", `${booking.luggage} bag${booking.luggage === 1 ? "" : "s"}`],
    ["Fixed price", booking.fixedPrice ? "Yes" : "No"],
    ["Notes", getOptionalText(booking.notes)],
  ];
}

function buildAdminBookingEmail(booking: BookingRecord) {
  const fields = getAdminBookingEmailFields(booking);
  const subject = booking.websiteId === "velora"
    ? `New Velora booking request ${booking.displayId}`
    : `New booking request ${booking.displayId} - ${formatMoney(booking.fare, booking.currency)}`;
  const text = [
    `New ${getBookingWebsite(booking).label} booking request`,
    "",
    ...fields.map(([label, value]) => `${label}: ${value}`),
  ].join("\n");
  const rows = fields
    .map(
      ([label, value]) => `
        <tr>
          <th align="left" style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:#334155;width:160px">${escapeHtml(label)}</th>
          <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:#0f172a">${escapeHtml(value)}</td>
        </tr>`,
    )
    .join("");
  const html = `
    <div style="font-family:Arial,sans-serif;line-height:1.5;color:#0f172a">
      <h1 style="font-size:20px;margin:0 0 16px">New ${escapeHtml(getBookingWebsite(booking).label)} booking request</h1>
      <table style="border-collapse:collapse;width:100%;max-width:720px;border:1px solid #e5e7eb">
        <tbody>${rows}</tbody>
      </table>
    </div>`;

  return { html, subject, text };
}

function getLegacyAdminBookingEmail(booking: BookingRecord) {
  return isPartnerWebsiteBooking(booking)
    ? getBookingWebsite(booking).email
    : resendAdminEmail.value().trim();
}

async function sendAdminBookingEmail(
  bookingId: string,
  booking: BookingRecord,
  recipientEmail: string = getLegacyAdminBookingEmail(booking),
  recipientId?: string,
) {
  const from = getCustomerEmailSender(booking, resendFromEmail.value().trim());

  if (!from || !recipientEmail) {
    throw new Error("Resend sender or admin recipient is not configured.");
  }

  const email = buildAdminBookingEmail(booking);
  const response = await (await getResendClient(booking.websiteId)).emails.send(
    {
      from,
      to: recipientEmail,
      subject: email.subject,
      text: email.text,
      html: email.html,
      tags: [
        {
          name: "booking_id",
          value: bookingId,
        },
      ],
    },
    {
      idempotencyKey: recipientId
        ? `admin-booking-${bookingId}-${recipientId}`
        : `admin-booking-${bookingId}`,
    },
  );

  if (response.error) {
    throw new Error(response.error.message);
  }

  logger.info("Admin booking email sent", {
    bookingId,
    recipientId: recipientId ?? "legacy-fallback",
    emailId: response.data?.id,
  });
}

function asStoredBookingRecipient(
  id: string,
  value: FirebaseFirestore.DocumentData,
): (BookingRecipientRecord & { id: string }) | null {
  const channels = value.channels;
  const websiteIds = Array.isArray(value.websiteIds)
    ? value.websiteIds.filter(isWebsiteId)
    : [];
  const storedEmail = typeof value.email === "string" ? value.email.trim().toLowerCase() : "";
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(storedEmail) ? storedEmail : null;
  const storedPhone = typeof value.phoneE164 === "string" ? value.phoneE164.trim() : "";
  const phoneE164 = /^\+[1-9]\d{7,14}$/.test(storedPhone) ? storedPhone : null;

  if (
    typeof value.name !== "string" ||
    value.active !== true ||
    !channels ||
    typeof channels.email !== "boolean" ||
    typeof channels.sms !== "boolean" ||
    websiteIds.length === 0
  ) {
    return null;
  }

  return {
    id,
    name: value.name,
    email,
    phoneE164,
    channels: { email: channels.email, sms: channels.sms },
    websiteIds,
    active: true,
  };
}

async function getBookingRecipients(websiteId: WebsiteId) {
  const snapshot = await getDb().collection(BOOKING_RECIPIENTS_COLLECTION).get();

  return snapshot.docs
    .map((document) => asStoredBookingRecipient(document.id, document.data()))
    .filter(
      (recipient): recipient is BookingRecipientRecord & { id: string } =>
        recipient !== null && recipient.websiteIds.includes(websiteId),
    );
}

function buildBookingRecipientSmsMessage(booking: BookingRecord) {
  const brand = getWebsiteConfig(resolveStoredWebsiteId(booking.websiteId)).label;

  return readSmsMessage(
    [
      `New ${truncateSmsField(brand, 40)} website booking`,
      `Reference: ${truncateSmsField(booking.displayId, 24)}`,
      `Pickup time: ${truncateSmsField(formatBookingTime(booking), 70)}`,
      `Pickup: ${truncateSmsField(booking.pickup.address, 160)}`,
      `Destination: ${truncateSmsField(booking.destination.address, 160)}`,
      ...(booking.websiteId === "velora" ? [] : [`Fare: ${formatMoney(booking.fare, booking.currency)}`]),
      ADMIN_BOOKINGS_URL,
    ].join("\n"),
    640,
  );
}

async function queueBookingRecipientSms(
  bookingId: string,
  booking: BookingRecord,
  recipient: BookingRecipientRecord & { id: string },
) {
  if (!recipient.phoneE164) return;

  const jobRef = getDb()
    .collection("smsJobs")
    .doc(`booking-recipient-${bookingId}-${recipient.id}`);
  const job = buildSmsJob(
    recipient.phoneE164,
    buildBookingRecipientSmsMessage(booking),
    "booking_recipient_notification",
    null,
    { id: bookingId, displayId: booking.displayId },
  );

  try {
    await jobRef.create({
      ...job,
      purpose: "booking_recipient_notification",
      recipientId: recipient.id,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  } catch (error) {
    const code = (error as { code?: string | number }).code;
    if (code === 6 || code === "already-exists") return;
    throw error;
  }
}

async function trySendLegacyAdminBookingEmail(bookingId: string, booking: BookingRecord) {
  try {
    await sendAdminBookingEmail(bookingId, booking);
  } catch (error) {
    logger.error("Admin booking email failed", {
      bookingId,
      error: error instanceof Error ? error.message : "Unknown Resend error.",
    });
  }
}

async function tryNotifyBookingRecipients(bookingId: string, booking: BookingRecord) {
  let recipients: Array<BookingRecipientRecord & { id: string }>;

  try {
    recipients = await getBookingRecipients(resolveStoredWebsiteId(booking.websiteId));
  } catch (error) {
    logger.error("Booking recipient lookup failed; using legacy email fallback", {
      bookingId,
      error: error instanceof Error ? error.message : "Unknown recipient lookup error.",
    });
    await trySendLegacyAdminBookingEmail(bookingId, booking);
    return;
  }

  const emailRecipients = recipients.filter(
    (recipient) => recipient.channels.email && Boolean(recipient.email),
  );
  const smsRecipients = recipients.filter(
    (recipient) => recipient.channels.sms && Boolean(recipient.phoneE164),
  );

  if (emailRecipients.length === 0) {
    await trySendLegacyAdminBookingEmail(bookingId, booking);
  } else {
    const emailResults = await Promise.allSettled(
      emailRecipients.map((recipient) =>
        sendAdminBookingEmail(bookingId, booking, recipient.email!, recipient.id),
      ),
    );
    emailResults.forEach((result, index) => {
      if (result.status === "rejected") {
        logger.error("Booking recipient email failed", {
          bookingId,
          recipientId: emailRecipients[index].id,
          error:
            result.reason instanceof Error ? result.reason.message : "Unknown Resend error.",
        });
      }
    });
    // The website's default inbox is the last chance for anyone to hear about this booking.
    if (emailResults.every((result) => result.status === "rejected")) {
      await trySendLegacyAdminBookingEmail(bookingId, booking);
    }
  }

  const smsResults = await Promise.allSettled(
    smsRecipients.map((recipient) => queueBookingRecipientSms(bookingId, booking, recipient)),
  );
  smsResults.forEach((result, index) => {
    if (result.status === "rejected") {
      logger.error("Booking recipient SMS queueing failed", {
        bookingId,
        recipientId: smsRecipients[index].id,
        error: result.reason instanceof Error ? result.reason.message : "Unknown SMS queue error.",
      });
    }
  });
}

function buildCustomerBookingEmail(booking: BookingRecord) {
  const partnerWebsiteBooking = isPartnerWebsiteBooking(booking);
  const brandName = partnerWebsiteBooking ? getBookingWebsite(booking).label : "Silver taxi Sydney";
  const supportEmail = partnerWebsiteBooking ? getBookingWebsite(booking).email : null;
  const stops = booking.stops ?? [];
  const subject = `Booking request received – ${booking.pickup.label} to ${booking.destination.label}${
    stops.length > 0 ? ` (+${stops.length} stop${stops.length === 1 ? "" : "s"})` : ""
  }`;
  const fareFields: [string, string][] = [];
  const veloraFare = formatVeloraCustomerFare(booking);
  if (veloraFare) fareFields.push(["Estimated fare", veloraFare]);
  if (booking.websiteId === "airport_taxi") {
    fareFields.push(["Estimated ride fare", formatCustomerFareEstimate(booking)]);
    if (
      booking.paymentMethod === "online" &&
      typeof booking.onlinePaymentSurchargeCents === "number" &&
      typeof booking.paymentTotalCents === "number"
    ) {
      fareFields.push(
        [
          `Online card surcharge (${booking.onlinePaymentSurchargePercent ?? 0}%)`,
          formatMoney(booking.onlinePaymentSurchargeCents / 100, booking.currency),
        ],
        ["Amount authorized online", formatMoney(booking.paymentTotalCents / 100, booking.currency)],
      );
    }
  }
  const fields: [string, string][] = [
    ["Booking ID", booking.displayId],
    ["Route", formatRouteMetrics(booking)],
    ["Pickup", booking.pickup.address],
    ...stops.map((stop, index): [string, string] => [`Stop ${index + 1}`, stop.address]),
    ["Destination", booking.destination.address],
    ["Pickup time", formatBookingTime(booking)],
    ...getReturnTripFields(booking),
    ["Vehicle", booking.vehicle],
    ...fareFields,
    [
      "Payment",
      booking.paymentMethod === "online"
        ? "Online (card)"
        : booking.paymentMethod === "pay_card_to_driver"
          ? "Card (pay to driver)"
          : booking.paymentMethod === "cabcharge"
          ? "Cabcharge"
          : "Pay to driver",
    ],
  ];
  const text = [
    `Hi ${booking.contact.name || "there"},`,
    "",
    `Thank you for your booking with ${brandName}.`,
    "",
    ...fields.map(([label, value]) => `${label}: ${value}`),
    "",
    "We'll be in touch with driver details closer to your pickup.",
    ...(supportEmail ? ["", `Questions? Email ${supportEmail}.`] : []),
  ].join("\n");
  const rows = fields
    .map(
      ([label, value]) => `
        <tr>
          <th align="left" style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:#334155;width:160px">${escapeHtml(label)}</th>
          <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:#0f172a">${escapeHtml(value)}</td>
        </tr>`,
    )
    .join("");
  const html = `
    <div style="font-family:Arial,sans-serif;line-height:1.5;color:#0f172a">
      <h1 style="font-size:20px;margin:0 0 8px">Booking request received</h1>
      <p style="margin:0 0 16px">Hi ${escapeHtml(booking.contact.name || "there")}, thank you for sending your request to ${escapeHtml(brandName)}.</p>
      <table style="border-collapse:collapse;width:100%;max-width:720px;border:1px solid #e5e7eb">
        <tbody>${rows}</tbody>
      </table>
      <p style="margin:16px 0 0;color:#64748b;font-size:14px">We'll be in touch with driver details closer to your pickup.</p>
      ${supportEmail ? `<p style="margin:8px 0 0;color:#64748b;font-size:14px">Questions? Email ${escapeHtml(supportEmail)}.</p>` : ""}
    </div>`;
  return { html, subject, text };
}

/** Renders an SMS body as an email, so both channels always say the same thing. */
function plainTextEmailHtml(text: string) {
  return `
    <div style="font-family:Arial,sans-serif;line-height:1.5;color:#0f172a">
      ${text
        .split("\n")
        .map((line) => `<p style="margin:0 0 2px">${escapeHtml(line) || "&nbsp;"}</p>`)
        .join("\n      ")}
    </div>`;
}

function getValidBookingEmail(booking: Pick<BookingRecord, "contact">): string | null {
  const email =
    booking.contact && typeof booking.contact.email === "string"
      ? booking.contact.email.trim()
      : "";

  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

/**
 * Every customer email goes through here. It reports the outcome instead of
 * throwing, so a Resend failure can never undo the admin action or fail a Stripe
 * webhook, and records the result on the booking for the dashboard.
 */
async function sendCustomerEmail(input: {
  bookingId: string;
  websiteId: unknown;
  to: string | null;
  kind: CustomerEmailKind;
  subject: string;
  text: string;
  html?: string;
  idempotencyKey: string;
}): Promise<CustomerEmailOutcome> {
  const { bookingId, kind, subject, text, to, idempotencyKey, websiteId } = input;
  if (!to) return "no_email";

  const html = input.html ?? plainTextEmailHtml(text);
  let status: "sent" | "failed" = "failed";

  try {
    const from = getCustomerEmailSender(
      { websiteId: websiteId as WebsiteId },
      resendFromEmail.value().trim(),
    );
    if (!from) throw new Error("Resend sender is not configured.");

    const response = await (await getResendClient(websiteId)).emails.send(
      {
        from,
        to,
        subject,
        text,
        html,
        tags: [{ name: "booking_id", value: bookingId }],
      },
      { idempotencyKey },
    );
    if (response.error) throw new Error(response.error.message);

    status = "sent";
    logger.info("Customer email sent", { bookingId, kind, emailId: response.data?.id });
  } catch (error) {
    logger.error("Customer email failed", {
      bookingId,
      kind,
      error: error instanceof Error ? error.message : "Unknown Resend error.",
    });
  }

  const lastCustomerEmail: LastCustomerEmail = {
    kind,
    subject,
    to,
    status,
    idempotencyKey,
    at: Timestamp.now(),
    ...(status === "failed" ? { text, html } : {}),
  };
  await getDb()
    .collection("bookings")
    .doc(bookingId)
    .update({ lastCustomerEmail })
    .catch((error: unknown) => {
      logger.warn("Unable to record the customer email result", {
        bookingId,
        error: error instanceof Error ? error.message : "Unknown Firestore error.",
      });
    });

  return status;
}

async function trySendCustomerBookingEmail(bookingId: string, booking: BookingRecord) {
  const to = getValidBookingEmail(booking);
  if (!to) return;

  const content = buildCustomerBookingEmail(booking);
  await sendCustomerEmail({
    bookingId,
    websiteId: booking.websiteId,
    to,
    kind: "booking_received",
    subject: content.subject,
    text: content.text,
    html: content.html,
    idempotencyKey: `customer-booking-${bookingId}`,
  });
}

const BOOKING_STATUS_EMAIL_SUBJECTS: Record<AdminBookingStatus, string> = {
  pending: "Booking received",
  accepted: "Booking confirmed",
  rejected: "Booking update",
  completed: "Thank you for travelling with us",
  cancelled: "Booking cancelled",
  tomorrow: "Booking confirmed for tomorrow",
  future: "Booking confirmed",
};

function buildBookingEmailSubject(prefix: string, booking: BookingRecord) {
  return `${prefix} – ${booking.pickup.label} to ${booking.destination.label}`;
}

/** Same text as that status's SMS; `requestId` lets an admin deliberately send it again. */
async function sendBookingStatusEmail(
  bookingId: string,
  booking: BookingRecord,
  status: AdminBookingStatus,
  requestId: string,
): Promise<CustomerEmailOutcome> {
  try {
    return await sendCustomerEmail({
      bookingId,
      websiteId: booking.websiteId,
      to: getValidBookingEmail(booking),
      kind: "booking_status",
      subject: buildBookingEmailSubject(BOOKING_STATUS_EMAIL_SUBJECTS[status], booking),
      text: buildBookingStatusMessage(booking, status, booking.taxiNumber),
      idempotencyKey: `booking-status-${bookingId}-${status}-${requestId}`,
    });
  } catch (error) {
    // The status is already saved, so an unbuildable message must not report failure.
    logger.error("Booking status email could not be built", {
      bookingId,
      status,
      error: error instanceof Error ? error.message : "Unknown message error.",
    });
    return "failed";
  }
}

function normalizeFareMultiplier(value: unknown): number {
  const numeric = typeof value === "number" ? value : Number(value);

  if (!Number.isFinite(numeric)) {
    return DEFAULT_FARE_MULTIPLIER;
  }

  return Math.min(MAX_FARE_MULTIPLIER, Math.max(MIN_FARE_MULTIPLIER, numeric));
}

function normalizeMinimumFare(value: unknown, fallback: number): number {
  const numeric = typeof value === "number" ? value : Number(value);

  if (!Number.isFinite(numeric)) {
    return fallback;
  }

  return (
    Math.round(Math.min(MAX_MINIMUM_FARE, Math.max(MIN_MINIMUM_FARE, numeric)) * 100) /
    100
  );
}

function normalizeEveningSurchargePercent(value: unknown): number {
  const numeric = typeof value === "number" ? value : Number(value);

  if (!Number.isFinite(numeric)) {
    return DEFAULT_EVENING_SURCHARGE_PERCENT;
  }

  return Math.round(
    Math.min(
      MAX_EVENING_SURCHARGE_PERCENT,
      Math.max(MIN_EVENING_SURCHARGE_PERCENT, numeric),
    ),
  );
}

function normalizeAirportPickupToll(value: unknown): number {
  const numeric = typeof value === "number" ? value : Number(value);

  if (!Number.isFinite(numeric)) {
    return DEFAULT_AIRPORT_PICKUP_TOLL;
  }

  return (
    Math.round(
      Math.min(MAX_AIRPORT_PICKUP_TOLL, Math.max(MIN_AIRPORT_PICKUP_TOLL, numeric)) * 100,
    ) / 100
  );
}

function normalizeOnlinePaymentSurchargePercent(value: unknown): number {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return DEFAULT_ONLINE_PAYMENT_SURCHARGE_PERCENT;

  return Math.round(
    Math.min(
      MAX_ONLINE_PAYMENT_SURCHARGE_PERCENT,
      Math.max(MIN_ONLINE_PAYMENT_SURCHARGE_PERCENT, numeric),
    ) * 10,
  ) / 10;
}

function isValidFareTime(value: unknown): value is string {
  return typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function normalizeFareConfig(value: Record<string, unknown> | undefined): FareConfig {
  const legacyFareMultiplier = normalizeFareMultiplier(value?.fareMultiplier);
  const eveningPricingEnabled =
    typeof value?.eveningPricingEnabled === "boolean"
      ? value.eveningPricingEnabled
      : DEFAULT_EVENING_PRICING_ENABLED;
  let eveningStartTime = isValidFareTime(value?.eveningStartTime)
    ? value.eveningStartTime
    : DEFAULT_EVENING_START_TIME;
  let eveningEndTime = isValidFareTime(value?.eveningEndTime)
    ? value.eveningEndTime
    : DEFAULT_EVENING_END_TIME;

  if (eveningPricingEnabled && eveningStartTime === eveningEndTime) {
    eveningStartTime = DEFAULT_EVENING_START_TIME;
    eveningEndTime = DEFAULT_EVENING_END_TIME;
  }

  return {
    under12FareMultiplier: normalizeFareMultiplier(value?.under12FareMultiplier),
    over20FareMultiplier: normalizeFareMultiplier(
      value?.over20FareMultiplier ?? legacyFareMultiplier,
    ),
    over35FareMultiplier: normalizeFareMultiplier(
      value?.over35FareMultiplier ?? legacyFareMultiplier,
    ),
    over60FareMultiplier: normalizeFareMultiplier(
      value?.over60FareMultiplier ?? legacyFareMultiplier,
    ),
    standardMinimumFare: normalizeMinimumFare(
      value?.standardMinimumFare,
      DEFAULT_STANDARD_MINIMUM_FARE,
    ),
    airportPickupMinimumFare: normalizeMinimumFare(
      value?.airportPickupMinimumFare,
      DEFAULT_AIRPORT_PICKUP_MINIMUM_FARE,
    ),
    airportDropoffMinimumFare: normalizeMinimumFare(
      value?.airportDropoffMinimumFare,
      DEFAULT_AIRPORT_DROPOFF_MINIMUM_FARE,
    ),
    eveningPricingEnabled,
    eveningSurchargePercent: normalizeEveningSurchargePercent(
      value?.eveningSurchargePercent,
    ),
    eveningStartTime,
    eveningEndTime,
    airportPickupToll: normalizeAirportPickupToll(value?.airportPickupToll),
    onlinePaymentSurchargeEnabled:
      typeof value?.onlinePaymentSurchargeEnabled === "boolean"
        ? value.onlinePaymentSurchargeEnabled
        : DEFAULT_ONLINE_PAYMENT_SURCHARGE_ENABLED,
    onlinePaymentSurchargePercent: normalizeOnlinePaymentSurchargePercent(
      value?.onlinePaymentSurchargePercent,
    ),
  };
}

function readFareConfigUpdate(data: unknown): FareConfig {
  const input = asObject(data, "fare settings");
  const under12FareMultiplier =
    input.under12FareMultiplier === undefined
      ? DEFAULT_FARE_MULTIPLIER
      : readNumber(
          input.under12FareMultiplier,
          "under12FareMultiplier",
          MIN_FARE_MULTIPLIER,
          MAX_FARE_MULTIPLIER,
        );
  const over20FareMultiplier = readNumber(
    input.over20FareMultiplier,
    "over20FareMultiplier",
    MIN_FARE_MULTIPLIER,
    MAX_FARE_MULTIPLIER,
  );
  const over35FareMultiplier = readNumber(
    input.over35FareMultiplier,
    "over35FareMultiplier",
    MIN_FARE_MULTIPLIER,
    MAX_FARE_MULTIPLIER,
  );
  const over60FareMultiplier = readNumber(
    input.over60FareMultiplier,
    "over60FareMultiplier",
    MIN_FARE_MULTIPLIER,
    MAX_FARE_MULTIPLIER,
  );
  const standardMinimumFare = readNumber(
    input.standardMinimumFare,
    "standardMinimumFare",
    MIN_MINIMUM_FARE,
    MAX_MINIMUM_FARE,
  );
  const airportPickupMinimumFare = readNumber(
    input.airportPickupMinimumFare,
    "airportPickupMinimumFare",
    MIN_MINIMUM_FARE,
    MAX_MINIMUM_FARE,
  );
  const airportDropoffMinimumFare = readNumber(
    input.airportDropoffMinimumFare,
    "airportDropoffMinimumFare",
    MIN_MINIMUM_FARE,
    MAX_MINIMUM_FARE,
  );
  const eveningSurchargePercent = readNumber(
    input.eveningSurchargePercent,
    "eveningSurchargePercent",
    MIN_EVENING_SURCHARGE_PERCENT,
    MAX_EVENING_SURCHARGE_PERCENT,
  );

  if (!Number.isInteger(eveningSurchargePercent)) {
    throw new HttpsError("invalid-argument", "eveningSurchargePercent must be a whole number.");
  }

  const airportPickupToll = readNumber(
    input.airportPickupToll,
    "airportPickupToll",
    MIN_AIRPORT_PICKUP_TOLL,
    MAX_AIRPORT_PICKUP_TOLL,
  );
  const onlinePaymentSurchargePercent = readNumber(
    input.onlinePaymentSurchargePercent,
    "onlinePaymentSurchargePercent",
    MIN_ONLINE_PAYMENT_SURCHARGE_PERCENT,
    MAX_ONLINE_PAYMENT_SURCHARGE_PERCENT,
  );

  if (typeof input.eveningPricingEnabled !== "boolean") {
    throw new HttpsError("invalid-argument", "eveningPricingEnabled must be true or false.");
  }
  if (typeof input.onlinePaymentSurchargeEnabled !== "boolean") {
    throw new HttpsError(
      "invalid-argument",
      "onlinePaymentSurchargeEnabled must be true or false.",
    );
  }

  if (!isValidFareTime(input.eveningStartTime) || !isValidFareTime(input.eveningEndTime)) {
    throw new HttpsError("invalid-argument", "Night pricing times must use HH:mm format.");
  }

  if (input.eveningPricingEnabled && input.eveningStartTime === input.eveningEndTime) {
    throw new HttpsError(
      "invalid-argument",
      "Night pricing start and end times must be different.",
    );
  }

  return {
    under12FareMultiplier: normalizeFareMultiplier(under12FareMultiplier),
    over20FareMultiplier: normalizeFareMultiplier(over20FareMultiplier),
    over35FareMultiplier: normalizeFareMultiplier(over35FareMultiplier),
    over60FareMultiplier: normalizeFareMultiplier(over60FareMultiplier),
    standardMinimumFare: normalizeMinimumFare(
      standardMinimumFare,
      DEFAULT_STANDARD_MINIMUM_FARE,
    ),
    airportPickupMinimumFare: normalizeMinimumFare(
      airportPickupMinimumFare,
      DEFAULT_AIRPORT_PICKUP_MINIMUM_FARE,
    ),
    airportDropoffMinimumFare: normalizeMinimumFare(
      airportDropoffMinimumFare,
      DEFAULT_AIRPORT_DROPOFF_MINIMUM_FARE,
    ),
    eveningPricingEnabled: input.eveningPricingEnabled,
    eveningSurchargePercent,
    eveningStartTime: input.eveningStartTime,
    eveningEndTime: input.eveningEndTime,
    airportPickupToll,
    onlinePaymentSurchargeEnabled: input.onlinePaymentSurchargeEnabled,
    onlinePaymentSurchargePercent: normalizeOnlinePaymentSurchargePercent(
      onlinePaymentSurchargePercent,
    ),
  };
}

async function getFareConfig(websiteId: WebsiteId): Promise<FareConfig> {
  try {
    const snapshot = await getDb()
      .collection(FARE_CONFIG_COLLECTION)
      .doc(getFareDocumentId(websiteId))
      .get();
    return normalizeFareConfig(snapshot.exists ? snapshot.data() : undefined);
  } catch {
    return normalizeFareConfig(undefined);
  }
}

function fareTimeToMinutes(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function isMinuteInFareWindow(minuteOfDay: number, startTime: string, endTime: string) {
  const start = fareTimeToMinutes(startTime);
  const end = fareTimeToMinutes(endTime);

  return start < end
    ? minuteOfDay >= start && minuteOfDay < end
    : minuteOfDay >= start || minuteOfDay < end;
}

function getSydneyMinuteOfDay(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone: BUSINESS_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hours = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  const minutes = Number(parts.find((part) => part.type === "minute")?.value ?? 0);

  return hours * 60 + minutes;
}

function getSydneyDateTimeParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: BUSINESS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";

  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
  };
}

function toSydneyDateTimeLocalValue(date: Date) {
  const parts = getSydneyDateTimeParts(date);
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

function parseSydneyDateTimeLocal(value: string) {
  const match = value.match(
    /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d)$/,
  );

  if (!match) {
    return null;
  }

  const [, year, month, day, hour, minute] = match;
  const targetWallTime = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
  );
  let instant = targetWallTime;

  for (let iteration = 0; iteration < 3; iteration += 1) {
    const parts = getSydneyDateTimeParts(new Date(instant));
    const currentWallTime = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
    );
    instant += targetWallTime - currentWallTime;
  }

  const result = new Date(instant);
  return toSydneyDateTimeLocalValue(result) === value ? result : null;
}

function getScheduledMinuteOfDay(scheduledAt: string | null) {
  const match = scheduledAt?.match(/T([01]\d|2[0-3]):([0-5]\d)/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function isEveningFareActive(config: FareConfig, payload: BookingRequestPayload) {
  if (!config.eveningPricingEnabled) {
    return false;
  }

  const minuteOfDay =
    payload.bookingType === "later"
      ? getScheduledMinuteOfDay(payload.scheduledAt)
      : getSydneyMinuteOfDay();

  return (
    minuteOfDay !== null &&
    isMinuteInFareWindow(minuteOfDay, config.eveningStartTime, config.eveningEndTime)
  );
}

function deriveAirportDirection(
  payload: Pick<BookingRequestPayload, "pickup" | "destination">,
): AirportDirection | null {
  // Pickup wins when both endpoints are airport locations, enforcing the higher minimum.
  if (isRecognizedAirportLocation(payload.pickup)) {
    return "pickup";
  }
  if (isRecognizedAirportLocation(payload.destination)) {
    return "dropoff";
  }
  return null;
}

function validateAndDeriveAirport(payload: Pick<BookingRequestPayload, "pickup" | "destination" | "airportDirection" | "airportTerminalId">) {
  if (
    payload.airportTerminalId &&
    !isActiveAirportTerminalId(payload.airportTerminalId)
  ) {
    throw new HttpsError("invalid-argument", "airportTerminalId is not recognized.");
  }

  const derivedDirection = deriveAirportDirection(payload);

  if (payload.airportTerminalId && !derivedDirection) {
    throw new HttpsError(
      "invalid-argument",
      "The selected airport terminal does not match the submitted route.",
    );
  }

  if (payload.airportDirection && payload.airportDirection !== derivedDirection) {
    throw new HttpsError(
      "invalid-argument",
      "The submitted airport direction does not match the route.",
    );
  }

  return derivedDirection;
}

function calculateFare(
  distanceMeters: number,
  payload: BookingRequestPayload,
  fareConfig: FareConfig,
  airportDirection: AirportDirection | null,
): FareBreakdown {
  const eveningPricingApplied = isEveningFareActive(fareConfig, payload);
  const amounts = calculateFareAmounts(
    {
      distanceMeters,
      fixedPrice: payload.fixedPrice,
      vehicle: payload.vehicle,
      passengerCount: payload.passengerCount,
      babySeat: payload.babySeat,
      airportDirection,
      eveningPricingApplied,
    },
    fareConfig,
  );
  const tripMultiplier = payload.isReturn ? 2 : 1;
  const oneWayFareCents = amounts.finalFareCents;
  const tripAmounts = {
    ...amounts,
    calculatedFareCents: amounts.calculatedFareCents * tripMultiplier,
    applicableMinimumFareCents: amounts.applicableMinimumFareCents * tripMultiplier,
    minimumAdjustmentCents: amounts.minimumAdjustmentCents * tripMultiplier,
    eveningSurchargeCents: amounts.eveningSurchargeCents * tripMultiplier,
    airportPickupTollCents: amounts.airportPickupTollCents * tripMultiplier,
    finalFareCents: oneWayFareCents * tripMultiplier,
  };
  const estimate = calculateFareEstimateRange(tripAmounts.finalFareCents);

  return {
    ...tripAmounts,
    oneWayFareCents,
    tripMultiplier,
    rideFareCents: tripAmounts.finalFareCents,
    ...estimate,
    airportDirection,
    airportTerminalId: airportDirection ? payload.airportTerminalId : null,
    eveningPricingApplied,
    eveningSurchargePercent: eveningPricingApplied ? fareConfig.eveningSurchargePercent : 0,
    eveningStartTime: eveningPricingApplied ? fareConfig.eveningStartTime : null,
    eveningEndTime: eveningPricingApplied ? fareConfig.eveningEndTime : null,
    pricingTimezone: BUSINESS_TIME_ZONE,
    pricedForTimestamp: Timestamp.now(),
  };
}

function asObject(value: unknown, fieldName: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new HttpsError("invalid-argument", `${fieldName} must be an object.`);
  }

  return value as Record<string, unknown>;
}

function readString(
  value: unknown,
  fieldName: string,
  maxLength: number,
  options: { required?: boolean } = {},
) {
  const required = options.required ?? true;

  if (typeof value !== "string") {
    if (!required && value === undefined) {
      return "";
    }

    throw new HttpsError("invalid-argument", `${fieldName} must be text.`);
  }

  const trimmed = value.trim();

  if (required && !trimmed) {
    throw new HttpsError("invalid-argument", `${fieldName} is required.`);
  }

  return trimmed.slice(0, maxLength);
}

/**
 * Validates a client-supplied website identifier against the server-controlled
 * enum in ./websites.ts.
 *
 * SECURITY: this constrains a tenant tag, it does not authorize anything. An
 * unrecognised value is rejected outright rather than coerced, so a caller can
 * never invent a website. The fallback exists only so records written before the
 * multi-website rollout, and any older client build, keep working.
 */
function readWebsiteId(value: unknown, fallback: WebsiteId = DEFAULT_WEBSITE_ID): WebsiteId {
  if (value === undefined || value === null) {
    return fallback;
  }

  if (!isWebsiteId(value)) {
    throw new HttpsError("invalid-argument", "websiteId is not a recognised website.");
  }

  return value;
}

/**
 * Reads a websiteId back off a stored record.
 *
 * Unlike `readWebsiteId` this never throws: a booking written before the
 * multi-website rollout has no tag, and refusing to serve it would break an
 * existing customer's checkout. Those records are all Northern.
 */
function resolveStoredWebsiteId(value: unknown): WebsiteId {
  return isWebsiteId(value) ? value : DEFAULT_WEBSITE_ID;
}

function isPartnerWebsiteBooking(booking: Pick<BookingRecord, "websiteId">): boolean {
  return resolveStoredWebsiteId(booking.websiteId) !== DEFAULT_WEBSITE_ID;
}

function getBookingWebsite(booking: Pick<BookingRecord, "websiteId">) {
  return getWebsiteConfig(resolveStoredWebsiteId(booking.websiteId));
}

function getCustomerEmailSender(booking: Pick<BookingRecord, "websiteId">, configuredFrom: string) {
  if (!isPartnerWebsiteBooking(booking)) return configuredFrom;
  const website = getBookingWebsite(booking);
  return `${website.label} <${website.email}>`;
}

function readNumber(value: unknown, fieldName: string, min: number, max: number) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new HttpsError("invalid-argument", `${fieldName} is invalid.`);
  }

  return value;
}

function readLocation(value: unknown, fieldName: string): Location {
  const sourceValues: LocationSource[] = ["places", "map", "preset", "manual", "current"];
  const input = asObject(value, fieldName);
  const source = input.source;
  const placeId =
    typeof input.placeId === "string" && input.placeId.trim()
      ? input.placeId.trim().slice(0, 180)
      : null;

  if (source !== undefined && !sourceValues.includes(source as LocationSource)) {
    throw new HttpsError("invalid-argument", `${fieldName}.source is invalid.`);
  }

  return {
    id: readString(input.id, `${fieldName}.id`, 120),
    label: readString(input.label, `${fieldName}.label`, 180),
    address: readString(input.address, `${fieldName}.address`, 320),
    lat: readNumber(input.lat, `${fieldName}.lat`, -90, 90),
    lng: readNumber(input.lng, `${fieldName}.lng`, -180, 180),
    ...(placeId ? { placeId } : {}),
    ...(source ? { source: source as LocationSource } : {}),
  };
}

function readStops(value: unknown): Location[] {
  if (value === undefined || value === null) {
    return [];
  }

  if (!Array.isArray(value)) {
    throw new HttpsError("invalid-argument", "stops must be an array.");
  }

  if (value.length > MAX_STOPS) {
    throw new HttpsError(
      "invalid-argument",
      `A trip can include at most ${MAX_STOPS} additional stops.`,
    );
  }

  return value.map((stop, index) => readLocation(stop, `stops[${index}]`));
}

function readBookingType(value: unknown): BookingType {
  if (value === "now" || value === "later") {
    return value;
  }

  throw new HttpsError("invalid-argument", "bookingType is invalid.");
}

function readPaymentMethod(value: unknown): PaymentMethod {
  if (value === undefined || value === "online") {
    return "online";
  }

  if (value === "pay_to_driver") {
    return "pay_to_driver";
  }

  if (value === "pay_card_to_driver") {
    return "pay_card_to_driver";
  }

  if (value === "cabcharge") {
    return "cabcharge";
  }

  throw new HttpsError("invalid-argument", "paymentMethod is invalid.");
}

function readCallBookingPaymentType(value: unknown): CallBookingPaymentType {
  if (value === "cash" || value === "card" || value === "cabcharge") {
    return value;
  }

  throw new HttpsError("invalid-argument", "callBookingPaymentType is invalid.");
}

function readAdminBookingStatus(value: unknown): AdminBookingStatus {
  if (
    value === "pending" ||
    value === "accepted" ||
    value === "rejected" ||
    value === "completed" ||
    value === "cancelled" ||
    value === "tomorrow" ||
    value === "future"
  ) {
    return value;
  }

  throw new HttpsError("invalid-argument", "status is invalid.");
}

const MAX_CONTACT_PHONE_LENGTH = 64;

// Keep in sync with removeDuplicateCallingCode in
// src/features/booking/lib/phone-number.ts. Browser autofill can add invisible
// formatting characters and repeat the prefilled calling code
// ("+61 +61 412 345 678", "+61 61412345678").
function cleanContactPhone(rawValue: string) {
  const formatted = rawValue
    .replace(/[​-‏‪-‮⁠-⁩﻿]/g, "")
    .replace(/[  -   　.]/g, " ")
    .replace(/＋/g, "+")
    .replace(/\s+/g, " ")
    .trim();
  const lastPlus = formatted.lastIndexOf("+");
  const value = lastPlus > 0 ? formatted.slice(lastPlus) : formatted;

  const match = /^(\+|00)(\d+)$/.exec(value.replace(/[\s()-]/g, ""));
  if (!match || parsePhoneNumberFromString(`+${match[2]}`)?.isValid()) {
    return value;
  }

  const digits = match[2];
  for (let codeLength = 1; codeLength <= 3; codeLength += 1) {
    const code = digits.slice(0, codeLength);
    const rest = digits.slice(codeLength);
    for (const repeat of [`00${code}`, code]) {
      if (!rest.startsWith(repeat)) continue;
      const national = rest.slice(repeat.length);
      if (parsePhoneNumberFromString(`+${code}${national}`)?.isValid()) {
        return `+${code} ${national}`;
      }
    }
  }

  return value;
}

function readContact(value: unknown, options: { nameRequired?: boolean } = {}): ContactDetails {
  const input = asObject(value, "contact");
  const email = readString(input.email ?? "", "contact.email", 120, { required: false });
  const countryCode = readString(input.countryCode ?? "+61", "contact.countryCode", 12);
  const countryIso = readString(
    input.countryIso ?? (countryCode === "+61" ? "AU" : ""),
    "contact.countryIso",
    2,
    { required: false },
  ).toUpperCase();

  if (countryIso && !/^[A-Z]{2}$/.test(countryIso)) {
    throw new HttpsError("invalid-argument", "contact.countryIso is invalid.");
  }

  if (countryIso && !isSupportedCountry(countryIso)) {
    throw new HttpsError("invalid-argument", "contact.countryIso is unsupported.");
  }

  if (typeof input.phone !== "string") {
    throw new HttpsError("invalid-argument", "contact.phone must be text.");
  }
  // Clean before checking the length, and never cut a phone number short:
  // a truncated number cannot be called back.
  const phone = cleanContactPhone(input.phone);
  if (!phone) {
    throw new HttpsError("invalid-argument", "contact.phone is required.");
  }
  if (phone.length > MAX_CONTACT_PHONE_LENGTH) {
    throw new HttpsError("invalid-argument", "Contact number is too long. Check it and try again.");
  }
  const submittedPhoneE164 = readString(input.phoneE164 ?? "", "contact.phoneE164", 20, {
    required: false,
  });
  const parsedPhoneE164 =
    parsePhoneNumberFromString(submittedPhoneE164) ??
    parsePhoneNumberFromString(
      phone,
      countryIso && isSupportedCountry(countryIso) ? countryIso : undefined,
    );
  const phoneE164 = parsedPhoneE164?.isValid() ? parsedPhoneE164.number : null;

  return {
    name: readString(input.name, "contact.name", 120, { required: options.nameRequired ?? true }),
    ...(countryIso ? { countryIso } : {}),
    countryCode,
    phone,
    ...(phoneE164 ? { phoneE164 } : {}),
    ...(email ? { email } : {}),
  };
}

function readPassengerCount(value: unknown): PassengerCount {
  if (
    value === 1 ||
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
  ) {
    return value;
  }

  throw new HttpsError("invalid-argument", "passengerCount must be between 1 and 11.");
}

function readLuggage(value: unknown): LuggageCount {
  if (value === undefined) {
    return 0;
  }

  if (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= MAX_LUGGAGE_COUNT
  ) {
    return value as LuggageCount;
  }

  throw new HttpsError(
    "invalid-argument",
    `luggage must be a whole number between 0 and ${MAX_LUGGAGE_COUNT}.`,
  );
}

/** Validates the return leg of a return booking: a Sydney time after the outbound pickup. */
function readReturnTrip(
  value: unknown,
  bookingType: BookingType,
  scheduledAt: string | null,
): ReturnTripDetails {
  const returnInput = asObject(value, "returnTrip");
  const returnScheduledAt = readString(returnInput.scheduledAt, "returnTrip.scheduledAt", 80);
  const returnTime = parseSydneyDateTimeLocal(returnScheduledAt)?.getTime();
  const outboundTime =
    bookingType === "later" && scheduledAt
      ? parseSydneyDateTimeLocal(scheduledAt)?.getTime()
      : Date.now();

  if (returnTime === undefined) {
    throw new HttpsError("invalid-argument", "returnTrip.scheduledAt must be a valid date and time.");
  }
  if (outboundTime === undefined || returnTime <= outboundTime) {
    throw new HttpsError("failed-precondition", "Return time must be after the outbound pickup.");
  }
  if (returnTime > Date.now() + MAX_BOOKING_WINDOW_MS) {
    throw new HttpsError("failed-precondition", "Return time must be within the next 90 days.");
  }

  return {
    scheduledAt: returnScheduledAt,
    pickup: readLocation(returnInput.pickup, "returnTrip.pickup"),
    destination: readLocation(returnInput.destination, "returnTrip.destination"),
  };
}

interface ReturnJobPlan {
  /** Merge into the outbound booking. */
  outboundFields: ReturnType<typeof outboundLegFields>;
  returnJobId: string;
  returnRecord: BookingRecord;
}

/**
 * Splits a return booking into its outbound job and a separate return job, each
 * carrying half of `totalJobFareCents`. Null for one-way bookings, bookings with
 * no return time (older phone bookings), or bookings that are already split.
 */
function planReturnJob(
  outboundId: string,
  outbound: BookingRecord,
  totalJobFareCents: number,
  status: BookingStatus,
  paymentStatus: BookingPaymentStatus,
): ReturnJobPlan | null {
  if (!outbound.isReturn || !outbound.returnTrip || outbound.tripLeg) {
    return null;
  }

  const { outboundCents, returnCents } = splitReturnFareCents(totalJobFareCents);
  const returnRecord: BookingRecord = {
    ...returnLegFields(outboundId, outbound.displayId, outbound.returnTrip, returnCents),
    websiteId: outbound.websiteId,
    fixedPrice: outbound.fixedPrice,
    paymentMethod: outbound.paymentMethod,
    onlinePaymentType: outbound.onlinePaymentType ?? null,
    vehicle: outbound.vehicle,
    passengerCount: outbound.passengerCount,
    luggage: outbound.luggage,
    bookFullVehicle: outbound.bookFullVehicle,
    babySeat: outbound.babySeat,
    airportDirection: null,
    airportTerminalId: null,
    clientEstimatedFareCents: null,
    acknowledgedPricingFingerprint: null,
    acknowledgedPaymentTotalCents: null,
    checkoutAttemptId: null,
    contact: outbound.contact,
    notes: outbound.notes,
    legalAccepted: outbound.legalAccepted,
    ...(outbound.bookingSource ? { bookingSource: outbound.bookingSource } : {}),
    ...(outbound.callBookingPaymentType
      ? { callBookingPaymentType: outbound.callBookingPaymentType }
      : {}),
    ...(outbound.routeMetricsStatus ? { routeMetricsStatus: outbound.routeMetricsStatus } : {}),
    status,
    paymentStatus,
    currency: outbound.currency,
    // The return route is usually the outbound reversed, so reuse its metrics.
    routeDistanceKm: outbound.routeDistanceKm,
    ...(typeof outbound.routeDistanceMeters === "number"
      ? { routeDistanceMeters: outbound.routeDistanceMeters }
      : {}),
    routeDurationText: outbound.routeDurationText,
    pricingVersion: outbound.pricingVersion,
  };
  returnRecord.airportDirection = deriveAirportDirection(returnRecord);

  return {
    outboundFields: outboundLegFields(outboundId, outbound.displayId, outboundCents),
    returnJobId: returnJobId(outboundId),
    returnRecord,
  };
}

function returnJobPublicStatus(plan: ReturnJobPlan) {
  return {
    status: plan.returnRecord.status,
    paymentStatus: plan.returnRecord.paymentStatus,
    paymentMethod: plan.returnRecord.paymentMethod,
    websiteId: plan.returnRecord.websiteId,
    updatedAt: FieldValue.serverTimestamp(),
  };
}

/** The return job of a split booking, when `booking` is its outbound leg. */
function getLinkedReturnJobRef(booking: BookingRecord) {
  return booking.tripLeg === "outbound" && booking.linkedBookingId
    ? getDb().collection("bookings").doc(booking.linkedBookingId)
    : null;
}

function isOpenBookingStatus(status: unknown) {
  return status !== "completed" && status !== "cancelled" && status !== "rejected";
}

/** Status-only cancellation of a return job; the outbound's own message covers the customer. */
function cancelReturnJobInTransaction(
  transaction: Transaction,
  returnJobRef: DocumentReference,
  paymentStatus: BookingPaymentStatus,
  cancelledBy: "customer" | "outbound_cancelled",
) {
  transaction.update(returnJobRef, {
    status: "cancelled",
    paymentStatus,
    cancelledBy,
    updatedAt: FieldValue.serverTimestamp(),
  });
  transaction.set(
    getDb().collection("bookingStatuses").doc(returnJobRef.id),
    { status: "cancelled", paymentStatus, updatedAt: FieldValue.serverTimestamp() },
    { merge: true },
  );
}

/**
 * When an online-paid outbound is rejected or cancelled its card authorization is
 * released, so nothing pays for the return leg any more: cancel it too.
 */
async function cancelUnpaidReturnJob(outbound: BookingRecord) {
  const returnJobRef = getLinkedReturnJobRef(outbound);
  if (!returnJobRef) return;

  await getDb().runTransaction(async (transaction) => {
    const returnJob = await transaction.get(returnJobRef);
    if (!returnJob.exists || !isOpenBookingStatus(returnJob.get("status"))) return;

    cancelReturnJobInTransaction(
      transaction,
      returnJobRef,
      "authorization_cancelled",
      "outbound_cancelled",
    );
  });
  logger.info("Return job cancelled with its unpaid outbound booking", {
    returnJobId: returnJobRef.id,
  });
}

/** Customer-facing trip line for a return job; null for every other booking. */
function formatReturnJobTripLabel(booking: BookingRecord) {
  return booking.tripLeg === "return"
    ? `Return journey for booking ${booking.linkedDisplayId ?? ""}`.trim()
    : null;
}

function readBookingPayload(data: unknown): ParsedBookingRequestPayload {
  const input = asObject(data, "booking");
  const websiteId = readWebsiteId(input.websiteId);
  const bookingType = readBookingType(input.bookingType);
  if (input.isReturn !== undefined && typeof input.isReturn !== "boolean") {
    throw new HttpsError("invalid-argument", "isReturn must be true or false.");
  }
  const isReturn = input.isReturn === true;
  const paymentMethod = readPaymentMethod(input.paymentMethod);
  if (input.submissionFlow !== undefined && input.submissionFlow !== "quick") {
    throw new HttpsError("invalid-argument", "submissionFlow is invalid.");
  }
  const quick = input.submissionFlow === "quick";
  if (quick && (websiteId !== "airport_taxi" || paymentMethod !== "pay_to_driver" ||
      isReturn || input.returnTrip != null || !Array.isArray(input.stops) || input.stops.length !== 0 ||
      input.babySeat === true || input.bookFullVehicle === true)) {
    throw new HttpsError("invalid-argument", "Quick booking supports only compact Airport Taxi pay-to-driver journeys.");
  }
  const onlinePaymentType =
    paymentMethod === "online"
      ? input.onlinePaymentType === "stripe_card"
        ? "stripe_card"
        : (() => {
            throw new HttpsError("invalid-argument", "onlinePaymentType is not eligible.");
          })()
      : null;
  const airportDirection =
    input.airportDirection === undefined || input.airportDirection === null
      ? null
      : input.airportDirection === "pickup" || input.airportDirection === "dropoff"
        ? input.airportDirection
        : (() => {
            throw new HttpsError("invalid-argument", "airportDirection is invalid.");
          })();
  const airportTerminalId =
    input.airportTerminalId === undefined || input.airportTerminalId === null
      ? null
      : readString(input.airportTerminalId, "airportTerminalId", 80);
  const clientEstimatedFareCents =
    input.clientEstimatedFareCents === undefined || input.clientEstimatedFareCents === null
      ? null
      : readNumber(input.clientEstimatedFareCents, "clientEstimatedFareCents", 0, 10_000_000);
  const acknowledgedPricingFingerprint =
    input.acknowledgedPricingFingerprint === undefined
      ? null
      : readString(input.acknowledgedPricingFingerprint, "acknowledgedPricingFingerprint", 128);
  const acknowledgedPaymentTotalCents =
    input.acknowledgedPaymentTotalCents === undefined
      ? null
      : readNumber(
          input.acknowledgedPaymentTotalCents,
          "acknowledgedPaymentTotalCents",
          0,
          10_000_000,
        );
  const checkoutAttemptId =
    input.checkoutAttemptId === undefined
      ? null
      : readString(input.checkoutAttemptId, "checkoutAttemptId", 80);
  const scheduledAt =
    bookingType === "later" ? readString(input.scheduledAt, "scheduledAt", 80) : null;

  if (scheduledAt) {
    const scheduledTime = parseSydneyDateTimeLocal(scheduledAt)?.getTime();

    if (scheduledTime === undefined) {
      throw new HttpsError("invalid-argument", "scheduledAt must be a valid date and time.");
    }

    if (scheduledTime < Date.now() - 5 * 60 * 1000) {
      throw new HttpsError("failed-precondition", "Pickup time must be in the future.");
    }

    if (paymentMethod === "online" && scheduledTime > Date.now() + AUTHORIZATION_MAX_MS) {
      throw new HttpsError(
        "failed-precondition",
        "Stripe authorization is only available for pickups within the next 6 days.",
      );
    }
  }

  let returnTrip: ReturnTripDetails | null = null;
  if (isReturn) {
    returnTrip = readReturnTrip(input.returnTrip, bookingType, scheduledAt);
    const returnTime = parseSydneyDateTimeLocal(returnTrip.scheduledAt)?.getTime() ?? 0;

    if (paymentMethod === "online" && returnTime > Date.now() + AUTHORIZATION_MAX_MS) {
      throw new HttpsError(
        "failed-precondition",
        "Stripe authorization is only available when the complete trip is within the next 6 days.",
      );
    }
  } else if (input.returnTrip !== undefined && input.returnTrip !== null) {
    throw new HttpsError(
      "invalid-argument",
      "returnTrip must be empty for a one-way booking.",
    );
  }

  if (typeof input.fixedPrice !== "boolean") {
    throw new HttpsError("invalid-argument", "fixedPrice must be true or false.");
  }

  if (input.legalAccepted !== true) {
    throw new HttpsError("failed-precondition", "Legal terms must be accepted before booking.");
  }

  // Older quick-booking clients send empty contacts. Preserve that contract,
  // while saving and validating details entered in the current compact form.
  const contactInput = asObject(quick ? input.contact ?? {} : input.contact, "contact");
  const hasContact = [contactInput.name, contactInput.phone, contactInput.email]
    .some((value) => value !== undefined && value !== "");
  const contact: ContactDetails = quick && !hasContact
    ? { name: "", phone: "", email: "", countryCode: "+61", countryIso: "AU" }
    : readContact(contactInput, { nameRequired: !quick });
  if (quick && hasContact && !contact.phoneE164) {
    throw new HttpsError("invalid-argument", "Enter a valid contact number.");
  }
  if (quick && contact.email && !isValidContactEmail(contact.email)) {
    throw new HttpsError("invalid-argument", "Enter a valid email address.");
  }

  return {
    pickup: readLocation(input.pickup, "pickup"),
    destination: readLocation(input.destination, "destination"),
    stops: readStops(input.stops),
    bookingType,
    scheduledAt,
    isReturn,
    returnTrip,
    fixedPrice: input.fixedPrice,
    paymentMethod,
    onlinePaymentType,
    vehicle: readString(input.vehicle ?? VEHICLE_NAME, "vehicle", 80),
    passengerCount: readPassengerCount(input.passengerCount ?? 1),
    luggage: readLuggage(input.luggage),
    bookFullVehicle: input.bookFullVehicle === true,
    babySeat: input.babySeat === true,
    airportDirection,
    airportTerminalId,
    clientEstimatedFareCents,
    acknowledgedPricingFingerprint,
    acknowledgedPaymentTotalCents,
    checkoutAttemptId,
    ...(quick ? { submissionFlow: "quick" as const } : {}),
    contact,
    notes: readString(input.notes ?? "", "notes", 320, { required: false }),
    legalAccepted: true,
    websiteId,
    analyticsSessionId: (() => {
      if (input.analyticsSessionId === undefined) return undefined;
      const value = readString(input.analyticsSessionId, "analyticsSessionId", 36);
      if (!ANALYTICS_SESSION_ID_PATTERN.test(value)) {
        throw new HttpsError("invalid-argument", "analyticsSessionId is invalid.");
      }
      return value;
    })(),
  };
}

function readCallBookingRequest(data: unknown): CallBookingRequestPayload {
  const input = asObject(data, "call booking");
  const websiteId = readWebsiteId(input.websiteId);
  const bookingType = readBookingType(input.bookingType);
  const scheduledAt =
    bookingType === "later" ? readString(input.scheduledAt, "scheduledAt", 80) : null;
  const fareCents = readNumber(input.fareCents, "fareCents", 1, 10_000_000);
  const routeDistanceKm =
    input.routeDistanceKm === undefined || input.routeDistanceKm === null
      ? null
      : readNumber(input.routeDistanceKm, "routeDistanceKm", 0, 10_000);
  const routeDurationText =
    routeDistanceKm === null || routeDistanceKm <= 0
      ? null
      : readString(input.routeDurationText ?? "", "routeDurationText", 80, {
          required: false,
        }) || null;

  if (!Number.isInteger(fareCents)) {
    throw new HttpsError("invalid-argument", "fareCents must be a whole number of cents.");
  }

  const email = readString(input.email ?? "", "email", 120, { required: false });
  if (email && !isValidContactEmail(email)) {
    throw new HttpsError("invalid-argument", "Enter a valid email address.");
  }

  if (typeof input.isReturn !== "boolean") {
    throw new HttpsError("invalid-argument", "isReturn must be true or false.");
  }

  const hasReturnTrip = input.returnTrip !== undefined && input.returnTrip !== null;
  if (!input.isReturn && hasReturnTrip) {
    throw new HttpsError("invalid-argument", "returnTrip must be empty for a one-way booking.");
  }
  // Older admin clients send Return without a return time; those stay a single job.
  const returnTrip =
    input.isReturn && hasReturnTrip ? readReturnTrip(input.returnTrip, bookingType, scheduledAt) : null;

  if (scheduledAt) {
    const scheduledTime = parseSydneyDateTimeLocal(scheduledAt)?.getTime();

    if (scheduledTime === undefined) {
      throw new HttpsError("invalid-argument", "scheduledAt must be a valid Sydney date and time.");
    }

    if (scheduledTime < Date.now() - 5 * 60 * 1000) {
      throw new HttpsError("failed-precondition", "Pickup time must be in the future.");
    }

    if (scheduledTime > Date.now() + 90 * 24 * 60 * 60 * 1000) {
      throw new HttpsError(
        "failed-precondition",
        "Pickup time must be within the next 90 days.",
      );
    }
  }

  return {
    phone: normalizeSmsPhone(input.phone),
    message: readSmsMessage(input.message, 640),
    name: readString(input.name, "name", 120),
    email,
    sendSms: input.sendSms === true,
    sendEmail: input.sendEmail === true,
    pickup: readLocation(input.pickup, "pickup"),
    destination: readLocation(input.destination, "destination"),
    stops: readStops(input.stops),
    vehicle: readString(input.vehicle, "vehicle", 80),
    passengerCount: readPassengerCount(input.passengerCount),
    luggage: readLuggage(input.luggage),
    callBookingPaymentType: readCallBookingPaymentType(input.callBookingPaymentType),
    isReturn: input.isReturn,
    returnTrip,
    fareCents,
    taxiNumber:
      readString(input.taxiNumber ?? "", "taxiNumber", 40, { required: false }).trim() ||
      undefined,
    instructions: readString(input.instructions ?? "", "instructions", 320, {
      required: false,
    }),
    bookingType,
    scheduledAt,
    routeDistanceKm: routeDistanceKm && routeDistanceKm > 0 ? routeDistanceKm : null,
    routeDurationText,
    websiteId,
  };
}

function buildCallBookingContact(name: string, phone: string, email: string): ContactDetails {
  const parsedPhone = parsePhoneNumberFromString(phone);

  if (!parsedPhone?.isValid()) {
    throw new HttpsError("invalid-argument", "The call booking phone number is invalid.");
  }

  return {
    name,
    ...(parsedPhone.country ? { countryIso: parsedPhone.country } : {}),
    countryCode: `+${parsedPhone.countryCallingCode}`,
    phone: parsedPhone.nationalNumber,
    phoneE164: parsedPhone.number,
    email,
  };
}

function readRequestId(value: unknown) {
  const requestId = readString(value, "requestId", 80);

  if (requestId.length < 8 || !/^[A-Za-z0-9_-]+$/.test(requestId)) {
    throw new HttpsError(
      "invalid-argument",
      "requestId must be 8 to 80 URL-safe characters.",
    );
  }

  return requestId;
}

function readUpdateBookingStatusPayload(data: unknown): UpdateBookingStatusPayload {
  const input = asObject(data, "status update");
  const sendEmail = input.sendEmail === true;

  return {
    bookingId: readString(input.bookingId, "bookingId", 120),
    status: readAdminBookingStatus(input.status),
    sendSms: input.sendSms === true,
    sendEmail,
    // Each "send email" choice needs its own key, or a deliberate re-send is dropped.
    requestId: sendEmail ? readRequestId(input.requestId) : null,
  };
}

function readUpdateBookingDetailsPayload(data: unknown): UpdateBookingDetailsPayload {
  const input = asObject(data, "booking edit");
  const bookingType = readBookingType(input.bookingType);
  const fareCents = readNumber(input.fareCents, "fareCents", 1, 10_000_000);
  const routeDistanceKm =
    input.routeDistanceKm === undefined || input.routeDistanceKm === null
      ? null
      : readNumber(input.routeDistanceKm, "routeDistanceKm", 0, 10_000);
  const notify = asObject(input.notify ?? {}, "notify");

  if (!Number.isInteger(fareCents)) {
    throw new HttpsError("invalid-argument", "fareCents must be a whole number of cents.");
  }

  return {
    bookingId: readString(input.bookingId, "bookingId", 120),
    requestId: readRequestId(input.requestId),
    contact: asObject(input.contact, "contact"),
    pickup: readLocation(input.pickup, "pickup"),
    destination: readLocation(input.destination, "destination"),
    stops: readStops(input.stops),
    bookingType,
    scheduledAt: bookingType === "later" ? readString(input.scheduledAt, "scheduledAt", 80) : null,
    vehicle: readString(input.vehicle, "vehicle", 80),
    passengerCount: readPassengerCount(input.passengerCount),
    luggage: readLuggage(input.luggage),
    babySeat: input.babySeat === true,
    notes: readString(input.notes ?? "", "notes", 320, { required: false }),
    callBookingPaymentType:
      input.callBookingPaymentType === undefined || input.callBookingPaymentType === null
        ? null
        : readCallBookingPaymentType(input.callBookingPaymentType),
    fareCents,
    routeDistanceKm: routeDistanceKm && routeDistanceKm > 0 ? routeDistanceKm : null,
    routeDurationText:
      readString(input.routeDurationText ?? "", "routeDurationText", 80, { required: false }) ||
      null,
    notify: {
      sms: notify.sms === true,
      email: notify.email === true,
      rider: notify.rider === true,
    },
  };
}

function readAssignBookingRiderPayload(data: unknown): AssignBookingRiderPayload {
  const input = asObject(data, "rider assignment");

  return {
    bookingId: readString(input.bookingId, "bookingId", 120),
    riderPhone: normalizeRiderPhone(input.riderPhone),
    requestId: readRequestId(input.requestId),
  };
}

function readUpdateBookingTaxiPayload(data: unknown): UpdateBookingTaxiPayload {
  const input = asObject(data, "taxi update");
  const taxiNumber = readString(input.taxiNumber, "taxiNumber", 40);

  if (!/^[A-Za-z0-9][A-Za-z0-9 /-]{0,39}$/.test(taxiNumber)) {
    throw new HttpsError(
      "invalid-argument",
      "taxiNumber may contain only letters, numbers, spaces, slashes, and hyphens.",
    );
  }

  return {
    bookingId: readString(input.bookingId, "bookingId", 120),
    taxiNumber,
    requestId: readRequestId(input.requestId),
    sendSms: input.sendSms === true,
    sendEmail: input.sendEmail === true,
  };
}

function readCancelBookingPayload(data: unknown): CancelBookingPayload {
  const input = asObject(data, "booking cancellation");

  return {
    bookingId: readString(input.bookingId, "bookingId", 120),
    cancelToken: readString(input.cancelToken, "cancelToken", 160),
  };
}

// Google returns per-leg durations but no combined total for multi-stop routes, so we sum the
// leg seconds and format a single human-readable total (mirrors the frontend route hook).
function formatRouteDuration(totalSeconds: number): string | null {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return null;
  }

  const totalMinutes = Math.round(totalSeconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours <= 0) {
    return `${minutes} min${minutes === 1 ? "" : "s"}`;
  }

  if (minutes === 0) {
    return `${hours} hr${hours === 1 ? "" : "s"}`;
  }

  return `${hours} hr${hours === 1 ? "" : "s"} ${minutes} min${minutes === 1 ? "" : "s"}`;
}

// Uses the Directions API (not Distance Matrix) so the route can pass through intermediate stops.
// The server Maps key must have the Directions API enabled.
async function fetchRouteMetrics(
  pickup: Location,
  stops: Location[],
  destination: Location,
  useManualAddresses = false,
): Promise<RouteMetrics> {
  const apiKey = googleMapsServerApiKey.value();

  if (!apiKey) {
    throw new HttpsError("failed-precondition", "Server Maps key is not configured.");
  }

  const waypoint = (location: Location) => useManualAddresses && location.source === "manual"
    ? location.address.replace(/\|/g, " ")
    : `${location.lat},${location.lng}`;
  const params = new URLSearchParams({
    origin: waypoint(pickup),
    destination: waypoint(destination),
    mode: "driving",
    units: "metric",
    key: apiKey,
  });

  if (useManualAddresses) params.set("region", "au");

  if (stops.length > 0) {
    params.set("waypoints", stops.map(waypoint).join("|"));
  }

  const response = await fetch(`https://maps.googleapis.com/maps/api/directions/json?${params}`);

  if (!response.ok) {
    logger.error("Google Directions HTTP error", { status: response.status });
    throw new HttpsError("unavailable", "Unable to calculate route distance.");
  }

  const directions = (await response.json()) as DirectionsResponse;

  if (directions.status !== "OK") {
    logger.error("Google Directions API error", {
      status: directions.status,
      message: directions.error_message,
    });
    throw new HttpsError("failed-precondition", "Unable to calculate route distance.");
  }

  const legs = directions.routes?.[0]?.legs ?? [];
  const expectedLegs = stops.length + 1;

  if (
    legs.length !== expectedLegs ||
    legs.some((leg) => typeof leg.distance?.value !== "number")
  ) {
    throw new HttpsError("failed-precondition", "Route not found between the selected locations.");
  }

  const distanceMeters = legs.reduce((sum, leg) => sum + (leg.distance?.value ?? 0), 0);
  const durationSeconds = legs.reduce((sum, leg) => sum + (leg.duration?.value ?? 0), 0);

  if (distanceMeters <= 0) {
    throw new HttpsError("failed-precondition", "Route not found between the selected locations.");
  }

  return {
    distanceMeters,
    distanceKm: distanceMeters / 1000,
    durationText: formatRouteDuration(durationSeconds),
  };
}

/**
 * Base URL of the website a booking was made on.
 *
 * Customers must return from Stripe to the site they booked on, not to whichever
 * site happens to be the default.
 */
function resolveAppBaseUrl(websiteId: WebsiteId) {
  return getWebsiteBaseUrl(websiteId, {
    defaultUrl: appBaseUrl.value(),
    silverCabUrl: appBaseUrlSilverCab.value(),
    airportTaxiUrl: appBaseUrlAirportTaxi.value(),
  });
}

function getReturnUrl(bookingId: string, websiteId: WebsiteId) {
  const baseUrl = resolveAppBaseUrl(websiteId);

  return `${baseUrl}/?booking_id=${encodeURIComponent(
    bookingId,
  )}&checkout_session_id={CHECKOUT_SESSION_ID}`;
}

function getCancelUrl(bookingId: string, websiteId: WebsiteId) {
  const baseUrl = resolveAppBaseUrl(websiteId);

  return `${baseUrl}/?booking_id=${encodeURIComponent(bookingId)}&checkout_cancelled=1`;
}

function getPaymentIntentId(paymentIntent: unknown): string | null {
  if (!paymentIntent) {
    return null;
  }

  if (typeof paymentIntent === "string") {
    return paymentIntent;
  }

  if (
    typeof paymentIntent === "object" &&
    "id" in paymentIntent &&
    typeof paymentIntent.id === "string"
  ) {
    return paymentIntent.id;
  }

  return null;
}

function getBookingIdFromMetadata(metadata?: StripeMetadata | null) {
  const bookingId = metadata?.bookingId;

  return typeof bookingId === "string" && bookingId.trim() ? bookingId.trim() : null;
}

function getCaptureDeadline(paymentIntent: StripePaymentIntent) {
  const latestCharge = paymentIntent.latest_charge;

  if (!latestCharge || typeof latestCharge === "string") {
    return null;
  }

  const captureBefore = latestCharge.payment_method_details?.card?.capture_before;

  return typeof captureBefore === "number" ? Timestamp.fromMillis(captureBefore * 1000) : null;
}

function paymentStatusForIntent(paymentIntent: StripePaymentIntent): BookingPaymentStatus {
  if (paymentIntent.status === "requires_capture") {
    return "authorized";
  }

  if (paymentIntent.status === "succeeded") {
    return "captured";
  }

  if (paymentIntent.status === "canceled") {
    return "authorization_cancelled";
  }

  return "checkout_created";
}

function serializeStripeError(error: unknown) {
  if (error instanceof Error) {
    return error.message.slice(0, 500);
  }

  return "Unknown Stripe error.";
}

function createCustomerCancelToken() {
  return randomBytes(24).toString("hex");
}

function secureTokenMatches(expected: unknown, received: string) {
  if (typeof expected !== "string" || !expected || !received) {
    return false;
  }

  const expectedBuffer = Buffer.from(expected);
  const receivedBuffer = Buffer.from(received);

  return (
    expectedBuffer.length === receivedBuffer.length &&
    timingSafeEqual(expectedBuffer, receivedBuffer)
  );
}

function isCustomerCancellableStatus(status: BookingStatus) {
  return (
    status === "payment_pending" ||
    status === "pending" ||
    status === "accepted" ||
    status === "tomorrow" ||
    status === "future"
  );
}

function isPaymentCaptureFinalOrInProgress(paymentStatus?: BookingPaymentStatus) {
  return paymentStatus === "capturing" || paymentStatus === "captured";
}

async function assertAdmin(uid?: string) {
  if (!uid) {
    throw new HttpsError("unauthenticated", "Sign in before updating bookings.");
  }

  const adminSnapshot = await getDb().collection("admins").doc(uid).get();

  if (!adminSnapshot.exists) {
    throw new HttpsError("permission-denied", "Admin access is required.");
  }
}

function assertActiveDispatchBooking(booking: BookingRecord) {
  if (
    booking.status !== "pending" &&
    booking.status !== "accepted" &&
    booking.status !== "tomorrow" &&
    booking.status !== "future"
  ) {
    throw new HttpsError(
      "failed-precondition",
      "Rider and taxi assignments are available only for active bookings.",
    );
  }
}

type TrackingOperation = {
  fingerprint: string;
  websiteId: WebsiteId;
  displayId: string;
  message: string;
  recipientEmail: string | null;
  emailStatus: "sent" | "pending" | "not_available" | "not_requested";
  smsStatus: "queued" | "not_available" | "not_requested";
  estimatedArrivalAtMs: number | null;
};

function trackingRequestId(value: unknown, label: string) {
  const id = readString(value, label, 200);
  if (!/^[A-Za-z0-9_-]{1,200}$/.test(id)) {
    throw new HttpsError("invalid-argument", `${label} is invalid.`);
  }
  return id;
}

/** Persist the business change and notification outbox together. An email retry
 * reuses the saved message and provider key; it never changes the arrival time. */
async function processTrackingUpdate(data: unknown, uid: string | null, attachContact: boolean) {
  const input = asObject(data, "tracking update");
  const bookingId = trackingRequestId(input.bookingId, "bookingId");
  const requestId = trackingRequestId(input.requestId, "requestId");
  const cancelToken = attachContact ? readString(input.cancelToken, "cancelToken", 160) : "";
  // Customers attaching contact details always get both; admins choose per update.
  const sendSms = attachContact || input.sendSms === true;
  const sendEmail = attachContact || input.sendEmail === true;
  let contact: ContactDetails | null = null;
  let etaMinutes: number | null = null;
  if (attachContact) {
    // Derive the canonical phone from the submitted number, not a supplied E164 alias.
    contact = readContact({ ...asObject(input.contact, "contact"), phoneE164: "" });
    if (!contact.phoneE164 || !contact.email || !isValidContactEmail(contact.email)) {
      throw new HttpsError("invalid-argument", "Enter a valid name, contact number and email address.");
    }
  } else {
    etaMinutes = readNumber(input.etaMinutes, "etaMinutes", 1, 1440);
    if (!Number.isInteger(etaMinutes)) {
      throw new HttpsError("invalid-argument", "Arrival minutes must be a whole number from 1 to 1440.");
    }
  }
  const fingerprint = bookingRequestFingerprint(attachContact ? { contact } : { etaMinutes });
  const purpose = attachContact ? "contact_attachment" : "arrival_update";
  const bookingRef = getDb().collection("bookings").doc(bookingId);
  const operationRef = getDb().collection("bookingDispatchRequests").doc(`${purpose}-${bookingId}-${requestId}`);
  const smsRef = getDb().collection("smsJobs").doc(`tracking-${purpose}-${bookingId}-${requestId}`);

  const operation = await getDb().runTransaction(async (transaction): Promise<TrackingOperation> => {
    const [snapshot, previous] = await Promise.all([
      transaction.get(bookingRef), transaction.get(operationRef),
    ]);
    if (!snapshot.exists) throw new HttpsError("not-found", "Booking not found.");
    const booking = snapshot.data() as BookingRecord;
    if (attachContact && (!secureTokenMatches(booking.customerCancelToken, cancelToken) ||
        booking.websiteId !== "airport_taxi" || booking.submissionFlow !== "quick")) {
      throw new HttpsError("permission-denied", "This booking cannot be updated with that token.");
    }
    if (previous.exists) {
      if (!attachContact && booking.etaUpdateRequestId !== requestId) {
        throw new HttpsError("failed-precondition", "A newer arrival estimate exists. Refresh the booking before sending another update.");
      }
      if (previous.get("fingerprint") !== fingerprint) {
        throw new HttpsError("failed-precondition", "This request ID belongs to different details.");
      }
      return previous.data() as TrackingOperation;
    }
    assertActiveDispatchBooking(booking);
    if (!isWebsiteId(booking.websiteId)) {
      throw new HttpsError("failed-precondition", "This booking's website is unspecified.");
    }
    if (attachContact && (booking.contactDetailsSaved || booking.contact.name || booking.contact.phone || booking.contact.email)) {
      throw new HttpsError("failed-precondition", "Contact details are already saved. Contact dispatch to change them.");
    }

    const now = Timestamp.now();
    const estimatedArrivalAt = attachContact
      ? booking.estimatedArrivalAt ?? null
      : Timestamp.fromMillis(now.toMillis() + etaMinutes! * 60_000);
    const nextBooking = contact ? { ...booking, contact } : booking;
    const phone = sendSms ? getBookingSmsPhone(nextBooking) : null;
    const recipientEmail = sendEmail ? getValidBookingEmail(nextBooking) : null;
    const rateRef = uid && phone ? getManualSmsRateLimitRef(uid) : null;
    const rate = rateRef ? await transaction.get(rateRef) : null;
    const rateCount = Number(rate?.get("count") ?? 0);
    if (rateRef) assertManualSmsRateLimitCount(rateCount);
    const displayId = booking.displayId || bookingId;
    const saved: TrackingOperation = {
      fingerprint,
      websiteId: booking.websiteId,
      displayId,
      message: trackingNotification({
        websiteId: booking.websiteId, bookingId, displayId,
        arrivalAtMs: estimatedArrivalAt?.toMillis() ?? null, nowMs: now.toMillis(), contactSaved: attachContact,
      }),
      recipientEmail,
      emailStatus: recipientEmail ? "pending" : sendEmail ? "not_available" : "not_requested",
      smsStatus: phone ? "queued" : sendSms ? "not_available" : "not_requested",
      estimatedArrivalAtMs: estimatedArrivalAt?.toMillis() ?? null,
    };
    transaction.update(bookingRef, attachContact ? {
      contact: contact!, contactDetailsSaved: true, contactAttachedAt: now,
      contactAttachmentRequestId: requestId, updatedAt: now,
    } : {
      etaMinutes, etaUpdatedAt: now, estimatedArrivalAt, etaUpdatedByUid: uid,
      etaUpdateRequestId: requestId, etaEmailStatus: saved.emailStatus, etaSmsStatus: saved.smsStatus, updatedAt: now,
    });
    if (!attachContact) {
      transaction.set(getDb().collection("bookingStatuses").doc(bookingId), {
        status: booking.status, ...(booking.paymentStatus ? { paymentStatus: booking.paymentStatus } : {}),
        websiteId: booking.websiteId, displayId,
        etaMinutes, etaUpdatedAt: now, estimatedArrivalAt, updatedAt: now,
      }, { merge: true });
    }
    if (phone) {
      transaction.set(smsRef, {
        ...buildSmsJob(phone, saved.message, "manual", uid, { id: bookingId, displayId }),
        purpose, requestId, createdAt: now, updatedAt: now,
      });
    }
    if (rateRef) transaction.set(rateRef, { count: rateCount + 1, updatedAt: now }, { merge: true });
    transaction.set(operationRef, { ...saved, bookingId, purpose, requestId, createdAt: now, updatedAt: now });
    return saved;
  });

  let emailStatus = operation.emailStatus;
  if (emailStatus === "pending" && operation.recipientEmail) {
    try {
      const outcome = await sendCustomerEmail({
        bookingId,
        websiteId: operation.websiteId,
        to: operation.recipientEmail,
        kind: purpose,
        subject: `${attachContact ? "Booking updates" : "Driver arrival update"} - ${operation.displayId}`,
        text: operation.message,
        html: operation.message.split("\n").map((line) => `<p>${escapeHtml(line)}</p>`).join("") +
          `<p><a href="${escapeHtml(bookingTrackingUrl(operation.websiteId, bookingId))}">Track your ride</a></p>`,
        idempotencyKey: `tracking-${operationRef.id}`,
      });
      if (outcome !== "sent") throw new Error("Tracking email was not delivered.");
      await operationRef.set({ emailStatus: "sent", updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      if (!attachContact) await getDb().runTransaction(async (transaction) => {
        const latest = await transaction.get(bookingRef);
        if (latest.get("etaUpdateRequestId") === requestId) {
          transaction.update(bookingRef, { etaEmailStatus: "sent" });
        }
      });
      emailStatus = "sent";
    } catch {
      logger.warn("Tracking email remains pending", { bookingId, requestId, purpose });
    }
  }
  return {
    bookingId, ...(attachContact ? { contactDetailsSaved: true } : {}),
    estimatedArrivalAtMs: operation.estimatedArrivalAtMs,
    emailStatus, smsStatus: operation.smsStatus,
  };
}

export const attachBookingContact = onCall(
  { region: REGION, secrets: bookingEmailSecrets },
  async (request) => processTrackingUpdate(request.data, null, true),
);

export const updateBookingEta = onCall(
  { region: REGION, secrets: bookingEmailSecrets },
  async (request) => {
    await assertAdmin(request.auth?.uid);
    return processTrackingUpdate(request.data, request.auth!.uid, false);
  },
);

function normalizeSmsPhone(value: unknown) {
  if (typeof value !== "string") {
    throw new HttpsError("invalid-argument", "A phone number is required.");
  }

  const compact = value.trim().replace(/[\s().-]/g, "");
  const withPlus = compact.startsWith("00") ? `+${compact.slice(2)}` : compact;

  if (!/^\+[1-9]\d{7,14}$/.test(withPlus)) {
    throw new HttpsError(
      "invalid-argument",
      "Use an international phone number, for example +61412345678.",
    );
  }

  return withPlus;
}

function normalizeRiderPhone(value: unknown) {
  if (typeof value !== "string") {
    throw new HttpsError("invalid-argument", "A rider phone number is required.");
  }

  const compact = value.trim().replace(/[\s().-]/g, "");
  const candidate = compact.startsWith("00") ? `+${compact.slice(2)}` : compact;
  const parsedPhone = parsePhoneNumberFromString(
    candidate,
    candidate.startsWith("+") ? undefined : "AU",
  );

  if (!parsedPhone?.isValid()) {
    throw new HttpsError(
      "invalid-argument",
      "Enter a valid Australian or international rider phone number.",
    );
  }

  return normalizeSmsPhone(parsedPhone.number);
}

function readSmsMessage(value: unknown, maxLength = 480) {
  if (typeof value !== "string") {
    throw new HttpsError("invalid-argument", "A message is required.");
  }

  const message = value
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .trim();
  if (!message) {
    throw new HttpsError("invalid-argument", "A message is required.");
  }
  if (message.length > maxLength) {
    throw new HttpsError(
      "invalid-argument",
      `Messages must be ${maxLength} characters or fewer.`,
    );
  }

  return message;
}

function getBookingSmsPhone(booking: BookingRecord): string | null {
  if (!booking.contact || typeof booking.contact !== "object") {
    return null;
  }

  const phone = typeof booking.contact.phone === "string" ? booking.contact.phone.trim() : "";
  const countryCode =
    typeof booking.contact.countryCode === "string" ? booking.contact.countryCode : "";
  const rawCandidate =
    phone.startsWith("+") || phone.startsWith("00")
      ? phone
      : `${countryCode}${phone}`;

  const phoneE164 =
    typeof booking.contact.phoneE164 === "string" ? booking.contact.phoneE164 : "";

  for (const candidate of [phoneE164, rawCandidate]) {
    if (typeof candidate !== "string" || !candidate) {
      continue;
    }

    const normalizedCandidate = candidate.startsWith("00") ? `+${candidate.slice(2)}` : candidate;
    const parsedPhone = parsePhoneNumberFromString(normalizedCandidate);
    if (parsedPhone?.isValid()) {
      return normalizeSmsPhone(parsedPhone.number);
    }
  }

  return null;
}

function truncateSmsField(value: string, maxLength: number) {
  const trimmed = value.trim();
  return trimmed.length > maxLength ? `${trimmed.slice(0, maxLength - 1)}…` : trimmed;
}

function buildBookingConfirmedMessage(booking: BookingRecord, taxiNumber?: string) {
  const fareLines: string[] = [];
  const veloraFare = formatVeloraCustomerFare(booking);
  if (veloraFare) {
    fareLines.push(`Fare: ${veloraFare}`);
  } else if (booking.websiteId === "airport_taxi") {
    fareLines.push(`Estimated ride fare: ${formatCustomerFareEstimate(booking)}`);
    if (booking.paymentMethod === "online" && typeof booking.paymentTotalCents === "number") {
      fareLines.push(
        `Card surcharge (${booking.onlinePaymentSurchargePercent ?? 0}%): $${(
          (booking.onlinePaymentSurchargeCents ?? 0) / 100
        ).toFixed(2)}`,
        `Authorized: $${(booking.paymentTotalCents / 100).toFixed(2)}`,
      );
    }
  } else if (booking.websiteId !== "velora" && hasDispatchFare(booking)) {
    fareLines.push(`Fare: ${formatCustomerFareEstimate(booking)}`);
  }

  if (isPartnerWebsiteBooking(booking)) {
    const taxiDetails = taxiNumber
      ? `Taxi: ${truncateSmsField(taxiNumber, 20)}. Your driver will contact you when safe.`
      : "Your taxi details will follow. Your driver will contact you when safe.";
    return readSmsMessage(
      [
        `Hi ${truncateSmsField(booking.contact.name, 60)},`,
        `${getBookingWebsite(booking).label} booking ${truncateSmsField(booking.displayId, 20)} is confirmed.`,
        `Pickup: ${truncateSmsField(booking.pickup.label, 60)}`,
        `Destination: ${truncateSmsField(booking.destination.label, 60)}`,
        `Pickup time: ${formatBookingTime(booking)}`,
        `Trip: ${formatReturnJobTripLabel(booking) ?? (booking.isReturn ? `Return; ${formatReturnTime(booking)}` : "One way")}`,
        ...fareLines,
        taxiDetails,
        `Need help? Reply, call ${getBookingSupportPhone(booking)}, or email ${getBookingWebsite(booking).email}.`,
        getBookingWebsite(booking).label,
      ].join("\n"),
      640,
    );
  }

  const taxiLine = taxiNumber
    ? `🚖 Taxi ${truncateSmsField(taxiNumber, 20)} has been assigned. Your driver will contact you when safe to do so; timing may vary.`
    : "🚖 Your taxi details will follow. Your driver will contact you when safe to do so; timing may vary.";

  return readSmsMessage(
    [
      `Dear ${truncateSmsField(booking.contact.name, 60)},`,
      "",
      "✅ Your booking is confirmed.",
      "",
      `📍 Pickup: ${truncateSmsField(booking.pickup.label, 60)}`,
      `📍 Destination: ${truncateSmsField(booking.destination.label, 60)}`,
      `Trip: ${formatReturnJobTripLabel(booking) ?? (booking.isReturn ? `Return; ${formatReturnTime(booking)}` : "One way")}`,
      ...fareLines,
      "",
      taxiLine,
      "",
      "Need assistance or booking your next ride?",
      `📞 ${getBookingSupportPhone(booking)}`,
      "📱 Reply to this message",
      `📧 ${BUSINESS_EMAIL}`,
      `🌐 ${BUSINESS_WEBSITE}`,
      "",
      "Thank you for choosing Northern Silver Taxi Sydney. We look forward to serving you again.",
    ].join("\n"),
    640,
  );
}

function formatRiderPickupTime(booking: BookingRecord) {
  if (booking.bookingType === "now") {
    return "Now";
  }

  if (!booking.scheduledAt) {
    return "Not provided";
  }

  const parsed = parseSydneyDateTimeLocal(booking.scheduledAt);
  if (!parsed) {
    return booking.scheduledAt.replace("T", " ");
  }

  return new Intl.DateTimeFormat("en-AU", {
    timeZone: BUSINESS_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(parsed);
}

function buildRiderAssignmentMessage(booking: BookingRecord) {
  const name =
    booking.contact && typeof booking.contact.name === "string" ? booking.contact.name : "";
  const pickupAddress =
    booking.pickup && typeof booking.pickup.address === "string" ? booking.pickup.address : "";
  const destinationAddress =
    booking.destination && typeof booking.destination.address === "string"
      ? booking.destination.address
      : "";
  const stops = Array.isArray(booking.stops) ? booking.stops : [];
  // A split return booking sends each driver only their own leg.
  const includeReturnLeg = booking.isReturn === true && !booking.tripLeg;
  const tripLabel =
    booking.tripLeg === "return"
      ? `Return leg of ${booking.linkedDisplayId ?? "booking"}`
      : booking.tripLeg === "outbound"
        ? `Outbound leg (return is job ${booking.linkedDisplayId ?? "separate"})`
        : booking.isReturn
          ? "Return"
          : "One way";
  // Reserve a shared address budget so every stop remains present while the complete
  // dispatch message always fits the gateway's 640-character ceiling.
  const addressCount = stops.length + 2 + (includeReturnLeg && booking.returnTrip ? 2 : 0);
  const addressLimit = Math.max(45, Math.floor((390 - stops.length * 10) / addressCount));
  const notes = typeof booking.notes === "string" ? booking.notes : "";

  return readSmsMessage(
    [
      `Name: ${truncateSmsField(name, 60) || "Not provided"}`,
      `Pickup time: ${formatRiderPickupTime(booking)}`,
      `Pickup: ${truncateSmsField(pickupAddress, addressLimit)}`,
      ...stops.map(
        (stop, index) =>
          `Stop ${index + 1}: ${truncateSmsField(
            typeof stop?.address === "string" ? stop.address : "",
            addressLimit,
          )}`,
      ),
      `Drop-off: ${truncateSmsField(destinationAddress, addressLimit)}`,
      `Trip: ${tripLabel}`,
      ...(includeReturnLeg
        ? [
            `Return time: ${formatReturnTime(booking)}`,
            ...(booking.returnTrip
              ? [
                  `Return pickup: ${truncateSmsField(booking.returnTrip.pickup.address, addressLimit)}`,
                  `Return drop-off: ${truncateSmsField(booking.returnTrip.destination.address, addressLimit)}`,
                ]
              : []),
          ]
        : []),
      `Instructions: ${truncateSmsField(notes, 100) || "None"}`,
    ].join("\n"),
    640,
  );
}

function buildTaxiNumberUpdateMessage(taxiNumber: string) {
  return `Your Taxi no is ${taxiNumber}.`;
}

function buildBookingReceivedMessage(booking: BookingRecord): string {
  if (isPartnerWebsiteBooking(booking)) {
    const veloraFare = formatVeloraCustomerFare(booking);
    return readSmsMessage(
      [
        `Hi ${truncateSmsField(booking.contact.name, 60) || "there"},`,
        `${getBookingWebsite(booking).label} received booking ${truncateSmsField(booking.displayId, 20)}.`,
        `Pickup: ${truncateSmsField(booking.pickup.label, 60)}`,
        `Pickup time: ${formatBookingTime(booking)}`,
        `Trip: ${formatReturnJobTripLabel(booking) ?? (booking.isReturn ? `Return (${formatReturnTime(booking)})` : "One way")}`,
        ...(veloraFare ? [`Estimated fare: ${veloraFare}`] : []),
        "We'll send your taxi details and ETA shortly.",
        `Need help? Reply, call ${getBookingSupportPhone(booking)}, or email ${getBookingWebsite(booking).email}.`,
      ].join("\n"),
      640,
    );
  }

  return readSmsMessage(
    [
      `Dear ${truncateSmsField(booking.contact.name, 60)},`,
      "",
      `Your booking request (Id:${truncateSmsField(booking.displayId, 12)}) has been received. Your taxi details and estimated arrival time (ETA) will be sent shortly.`,
      "",
      "Thank you for choosing Northern Silver Taxi Sydney.",
    ].join("\n"),
  );
}

function buildBookingCompletedMessage(booking: BookingRecord): string {
  if (isPartnerWebsiteBooking(booking)) {
    return readSmsMessage(
      [
        `Hi ${truncateSmsField(booking.contact.name, 60)},`,
        `${getBookingWebsite(booking).label} booking ${truncateSmsField(booking.displayId, 20)} is complete. Thank you for travelling with us.`,
        `Need another ride? Reply, call ${getBookingSupportPhone(booking)}, or email ${getBookingWebsite(booking).email}.`,
      ].join("\n"),
      640,
    );
  }

  return readSmsMessage(
    [
      `Dear ${truncateSmsField(booking.contact.name, 60)},`,
      "",
      "Thank you for travelling with Northern Silver Taxi Sydney. We appreciate your business and look forward to serving you again.",
      "",
      `Need another ride? Reply to this message or call ${getBookingSupportPhone(booking)}.`,
    ].join("\n"),
  );
}

function buildBookingRejectedMessage(booking: BookingRecord): string {
  if (isPartnerWebsiteBooking(booking)) {
    return readSmsMessage(
      [
        `Hi ${truncateSmsField(booking.contact.name, 60)},`,
        `We can't accept ${getBookingWebsite(booking).label} booking ${truncateSmsField(booking.displayId, 20)} for the requested pickup area.`,
        "Sorry for the inconvenience.",
        `Need help? Reply, call ${getBookingSupportPhone(booking)}, or email ${getBookingWebsite(booking).email}.`,
      ].join("\n"),
      640,
    );
  }

  return readSmsMessage(
    [
      `Dear ${truncateSmsField(booking.contact.name, 60)},`,
      "",
      `Unfortunately, we are unable to accept your booking request (ID: ${truncateSmsField(booking.displayId, 20)}) as our taxi service is currently unavailable in the requested pickup area.`,
      "",
      "We sincerely apologise for any inconvenience caused and appreciate your understanding.",
      "",
      "Thank you for considering Northern Silver Taxi Sydney. We hope to have the opportunity to serve you in the future.",
    ].join("\n"),
    640,
  );
}

function buildBookingCancelledMessage(booking: BookingRecord): string {
  if (isPartnerWebsiteBooking(booking)) {
    return readSmsMessage(
      [
        `Hi ${truncateSmsField(booking.contact.name, 60)},`,
        `${getBookingWebsite(booking).label} booking ${truncateSmsField(booking.displayId, 20)} has been cancelled as requested.`,
        `Need help or another booking? Reply or call ${getBookingSupportPhone(booking)}.`,
      ].join("\n"),
      640,
    );
  }

  return readSmsMessage(
    [
      `Dear ${truncateSmsField(booking.contact.name, 60)},`,
      "",
      `Your booking request (ID: ${truncateSmsField(booking.displayId, 20)}) has been cancelled as requested.`,
      "",
      "We apologise for any inconvenience and appreciate you choosing Northern Silver Taxi Sydney. We look forward to serving you again.",
      "",
      "For your next booking, please contact us or simply reply to this message.",
      "",
      "Thank you.",
    ].join("\n"),
    640,
  );
}

function buildTomorrowBookingMessage(booking: BookingRecord): string {
  if (isPartnerWebsiteBooking(booking)) {
    const veloraFare = formatVeloraCustomerFare(booking);
    return readSmsMessage(
      [
        `Hi ${truncateSmsField(booking.contact.name, 60)},`,
        `${getBookingWebsite(booking).label} booking ${truncateSmsField(booking.displayId, 20)} is confirmed for tomorrow.`,
        ...(veloraFare ? [`Fare: ${veloraFare}`] : []),
        `Pickup time: ${formatBookingTime(booking)}`,
        "Your driver should arrive about 15 minutes early. Taxi details will be sent about 1 hour before pickup.",
        `Need help? Reply, call ${getBookingSupportPhone(booking)}, or email ${getBookingWebsite(booking).email}.`,
      ].join("\n"),
      640,
    );
  }

  return readSmsMessage(
    [
      `Dear ${truncateSmsField(booking.contact.name, 60)},`,
      "",
      `Your booking (ID: ${truncateSmsField(booking.displayId, 20)}) for tomorrow has been confirmed.`,
      "",
      "Your driver will arrive approximately 15 minutes before your scheduled pickup time. Your driver and vehicle details will be sent to you approximately 1 hour before your booking time.",
      "",
      "Thank you for choosing Northern Silver Taxi Sydney. We look forward to providing you with a safe and comfortable journey.",
    ].join("\n"),
    640,
  );
}

function buildFutureBookingMessage(booking: BookingRecord): string {
  if (isPartnerWebsiteBooking(booking)) {
    const veloraFare = formatVeloraCustomerFare(booking);
    return readSmsMessage(
      [
        `Hi ${truncateSmsField(booking.contact.name, 60)},`,
        `${getBookingWebsite(booking).label} booking ${truncateSmsField(booking.displayId, 20)} is confirmed.`,
        `Pickup time: ${formatBookingTime(booking)}`,
        ...(veloraFare ? [`Fare: ${veloraFare}`] : []),
        "Your driver should arrive about 15 minutes early. Taxi details will be sent about 1 hour before pickup.",
        `Need help? Reply, call ${getBookingSupportPhone(booking)}, or email ${getBookingWebsite(booking).email}.`,
      ].join("\n"),
      640,
    );
  }

  return readSmsMessage(
    [
      `Dear ${truncateSmsField(booking.contact.name, 60)},`,
      "",
      `Your future booking (ID: ${truncateSmsField(booking.displayId, 20)}) has been confirmed.`,
      "",
      "Your driver will arrive approximately 15 minutes before your scheduled pickup time. Your driver and vehicle details will be sent to you approximately 1 hour before your booking time.",
      "",
      "Thank you for choosing Northern Silver Taxi Sydney. We look forward to serving you and providing a safe and comfortable journey.",
    ].join("\n"),
    640,
  );
}

/** Sent after an admin edit. Field limits keep four stops within the gateway's ceiling. */
function buildBookingUpdatedMessage(booking: BookingRecord, fareChanged: boolean): string {
  const veloraFare = fareChanged ? formatVeloraCustomerFare(booking) : null;
  const tripLines = [
    `Pickup: ${truncateSmsField(booking.pickup.label, 50)}`,
    ...(booking.stops ?? []).map(
      (stop, index) => `Stop ${index + 1}: ${truncateSmsField(stop.label, 30)}`,
    ),
    `Destination: ${truncateSmsField(booking.destination.label, 50)}`,
    `Pickup time: ${formatBookingTime(booking)}`,
    `Vehicle: ${truncateSmsField(booking.vehicle, 24)}`,
    `Passengers: ${booking.passengerCount}`,
    ...(veloraFare ? [`Fare: ${veloraFare}`] : []),
    ...(booking.websiteId !== "velora" && (fareChanged || booking.websiteId === "airport_taxi" || booking.bookingSource === "call_booking")
      ? [`Fare: ${formatCustomerFareEstimate(booking)}`]
      : []),
  ];

  if (isPartnerWebsiteBooking(booking)) {
    return readSmsMessage(
      [
        `Hi ${truncateSmsField(booking.contact.name, 40) || "there"},`,
        `${getBookingWebsite(booking).label} booking ${truncateSmsField(booking.displayId, 20)} has been updated.`,
        ...tripLines,
        `Need help? Reply, call ${getBookingSupportPhone(booking)}, or email ${getBookingWebsite(booking).email}.`,
      ].join("\n"),
      640,
    );
  }

  return readSmsMessage(
    [
      `Dear ${truncateSmsField(booking.contact.name, 40) || "customer"},`,
      "",
      `Your booking (ID: ${truncateSmsField(booking.displayId, 20)}) has been updated.`,
      "",
      ...tripLines,
      "",
      `Need help? Reply to this message or call ${getBookingSupportPhone(booking)}.`,
      "",
      "Thank you for choosing Northern Silver Taxi Sydney.",
    ].join("\n"),
    640,
  );
}

function buildBookingStatusMessage(
  booking: BookingRecord,
  status: AdminBookingStatus,
  taxiNumber?: string,
) {
  switch (status) {
    case "pending":
      return buildBookingReceivedMessage(booking);
    case "accepted":
      return buildBookingConfirmedMessage(booking, taxiNumber);
    case "rejected":
      return buildBookingRejectedMessage(booking);
    case "completed":
      return buildBookingCompletedMessage(booking);
    case "cancelled":
      return buildBookingCancelledMessage(booking);
    case "tomorrow":
      return buildTomorrowBookingMessage(booking);
    case "future":
      return buildFutureBookingMessage(booking);
  }
}

function buildBookingRefundMessage(booking: BookingRecord, amountCents: number): string {
  if (isPartnerWebsiteBooking(booking)) {
    return readSmsMessage(
      [
        `Hi ${truncateSmsField(booking.contact.name, 60)},`,
        `Your $${(amountCents / 100).toFixed(2)} refund for ${getBookingWebsite(booking).label} booking ${truncateSmsField(booking.displayId, 20)} has been processed to the original payment method.`,
        `Need help? Reply, call ${getBookingSupportPhone(booking)}, or email ${getBookingWebsite(booking).email}.`,
      ].join("\n"),
      640,
    );
  }

  return readSmsMessage(
    [
      `Dear ${truncateSmsField(booking.contact.name, 60)},`,
      "",
      `Your refund of $${(amountCents / 100).toFixed(2)} for booking (ID: ${truncateSmsField(booking.displayId, 20)}) has been processed and will be returned to your original payment method.`,
      "",
      "Thank you for choosing Northern Silver Taxi Sydney. We look forward to serving you again.",
    ].join("\n"),
    640,
  );
}

function buildSmsJob(
  phone: string,
  message: string,
  type: SmsJobType,
  createdByUid: string | null,
  booking?: { id: string; displayId: string },
  metadata: { bookingStatus?: AdminBookingStatus; refundId?: string } = {},
): SmsJobRecord {
  return {
    phone,
    message,
    status: "pending",
    type,
    ...(booking ? { bookingId: booking.id, bookingDisplayId: booking.displayId } : {}),
    ...metadata,
    createdByUid,
    claimedByUid: null,
    attempts: 0,
  };
}

async function assertManualSmsRateLimit(uid: string) {
  const rateRef = getManualSmsRateLimitRef(uid);

  await getDb().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(rateRef);
    const count = snapshot.exists ? Number(snapshot.get("count") ?? 0) : 0;
    assertManualSmsRateLimitCount(count);

    transaction.set(
      rateRef,
      { count: count + 1, updatedAt: FieldValue.serverTimestamp() },
      { merge: true },
    );
  });
}

function getManualSmsRateLimitRef(uid: string) {
  const hourKey = new Date().toISOString().slice(0, 13).replace(/[-T:]/g, "");
  return getDb().collection("smsRateLimits").doc(`${uid}_${hourKey}`);
}

function assertManualSmsRateLimitCount(count: number) {
  if (count >= 60) {
    throw new HttpsError(
      "resource-exhausted",
      "Manual SMS limit reached. Try again next hour.",
    );
  }
}

function readBookingRecipientId(value: unknown) {
  const recipientId = readString(value, "recipientId", 150);
  if (recipientId.includes("/")) {
    throw new HttpsError("invalid-argument", "recipientId is invalid.");
  }
  return recipientId;
}

function readBookingRecipientInput(data: unknown): BookingRecipientInput {
  const input = asObject(data, "booking recipient");
  const channelsInput = asObject(input.channels, "channels");
  const channels = {
    email: channelsInput.email === true,
    sms: channelsInput.sms === true,
  };
  const rawEmail = readString(
    input.email ?? "",
    "email",
    MAX_BOOKING_RECIPIENT_EMAIL_LENGTH,
    { required: false },
  );
  const email = rawEmail ? rawEmail.toLowerCase() : null;
  const rawPhone = readString(input.phone ?? "", "phone", 40, { required: false });
  const phoneE164 = rawPhone ? normalizeSmsPhone(rawPhone) : null;

  if (!channels.email && !channels.sms) {
    throw new HttpsError("invalid-argument", "Select email, SMS, or both.");
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpsError("invalid-argument", "Enter a valid recipient email address.");
  }
  if (channels.email && !email) {
    throw new HttpsError("invalid-argument", "An email address is required for email delivery.");
  }
  if (channels.sms && !phoneE164) {
    throw new HttpsError("invalid-argument", "A phone number is required for SMS delivery.");
  }
  if (typeof input.active !== "boolean") {
    throw new HttpsError("invalid-argument", "active must be true or false.");
  }
  if (!Array.isArray(input.websiteIds)) {
    throw new HttpsError("invalid-argument", "Select at least one website.");
  }

  const websiteIds = [...new Set(input.websiteIds)];
  if (websiteIds.length === 0 || websiteIds.some((value) => !isWebsiteId(value))) {
    throw new HttpsError("invalid-argument", "Select at least one recognised website.");
  }

  return {
    name: readString(input.name, "name", MAX_BOOKING_RECIPIENT_NAME_LENGTH),
    email,
    phoneE164,
    channels,
    websiteIds: websiteIds as WebsiteId[],
    active: input.active,
  };
}

function recipientWebsitesOverlap(first: WebsiteId[], second: unknown) {
  return Array.isArray(second) && second.some((value) => isWebsiteId(value) && first.includes(value));
}

function assertBookingRecipientConstraints(
  recipients: FirebaseFirestore.QuerySnapshot,
  candidate: BookingRecipientInput,
  editingRecipientId?: string,
) {
  const otherActiveRecipients = recipients.docs.filter(
    (document) => document.id !== editingRecipientId && document.get("active") === true,
  );

  if (candidate.active && otherActiveRecipients.length >= MAX_ACTIVE_BOOKING_RECIPIENTS) {
    throw new HttpsError(
      "resource-exhausted",
      `Only ${MAX_ACTIVE_BOOKING_RECIPIENTS} active booking recipients are allowed.`,
    );
  }

  if (!candidate.active) return;

  for (const document of otherActiveRecipients) {
    if (!recipientWebsitesOverlap(candidate.websiteIds, document.get("websiteIds"))) continue;
    const channels = document.get("channels") as Partial<BookingRecipientChannels> | undefined;
    const existingEmail = document.get("email");
    const existingPhone = document.get("phoneE164");

    if (
      candidate.channels.email &&
      channels?.email === true &&
      candidate.email &&
      typeof existingEmail === "string" &&
      candidate.email === existingEmail.trim().toLowerCase()
    ) {
      throw new HttpsError(
        "already-exists",
        "That email already receives bookings for one of the selected websites.",
      );
    }
    if (
      candidate.channels.sms &&
      channels?.sms === true &&
      candidate.phoneE164 &&
      candidate.phoneE164 === existingPhone
    ) {
      throw new HttpsError(
        "already-exists",
        "That phone already receives bookings for one of the selected websites.",
      );
    }
  }
}

export const createBookingRecipient = onCall({ region: REGION }, async (request) => {
  await assertAdmin(request.auth?.uid);
  const recipient = readBookingRecipientInput(request.data);
  const uid = request.auth!.uid;
  const collectionRef = getDb().collection(BOOKING_RECIPIENTS_COLLECTION);
  const recipientRef = collectionRef.doc();

  await getDb().runTransaction(async (transaction) => {
    const recipients = await transaction.get(collectionRef);
    assertBookingRecipientConstraints(recipients, recipient);
    transaction.create(recipientRef, {
      ...recipient,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      createdByUid: uid,
      updatedByUid: uid,
    });
  });

  return { recipientId: recipientRef.id };
});

export const updateBookingRecipient = onCall({ region: REGION }, async (request) => {
  await assertAdmin(request.auth?.uid);
  const input = asObject(request.data, "booking recipient update");
  const recipientId = readBookingRecipientId(input.recipientId);
  const recipient = readBookingRecipientInput(input);
  const uid = request.auth!.uid;
  const collectionRef = getDb().collection(BOOKING_RECIPIENTS_COLLECTION);
  const recipientRef = collectionRef.doc(recipientId);

  await getDb().runTransaction(async (transaction) => {
    const existing = await transaction.get(recipientRef);
    if (!existing.exists) {
      throw new HttpsError("not-found", "Booking recipient not found.");
    }
    const recipients = await transaction.get(collectionRef);
    assertBookingRecipientConstraints(recipients, recipient, recipientId);
    transaction.update(recipientRef, {
      ...recipient,
      updatedAt: FieldValue.serverTimestamp(),
      updatedByUid: uid,
    });
  });

  return { recipientId };
});

export const deleteBookingRecipient = onCall({ region: REGION }, async (request) => {
  await assertAdmin(request.auth?.uid);
  const recipientId = readBookingRecipientId(request.data?.recipientId);
  const recipientRef = getDb().collection(BOOKING_RECIPIENTS_COLLECTION).doc(recipientId);
  const recipient = await recipientRef.get();

  if (!recipient.exists) {
    throw new HttpsError("not-found", "Booking recipient not found.");
  }

  await recipientRef.delete();
  return { recipientId };
});

export const createManualSmsJob = onCall({ region: REGION }, async (request) => {
  await assertAdmin(request.auth?.uid);
  const phone = normalizeSmsPhone(request.data?.phone);
  const message = readSmsMessage(request.data?.message, 640);
  const uid = request.auth!.uid;
  await assertManualSmsRateLimit(uid);

  const jobRef = getDb().collection("smsJobs").doc();
  const job = buildSmsJob(phone, message, "manual", uid);
  await jobRef.set({
    ...job,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  return { jobId: jobRef.id, status: "pending" as SmsJobStatus };
});

export const createCallBookingWithSms = onCall({ region: REGION, secrets: bookingEmailSecrets }, async (request) => {
  await assertAdmin(request.auth?.uid);
  const payload = readCallBookingRequest(request.data);
  const uid = request.auth!.uid;
  if (payload.sendSms) {
    await assertManualSmsRateLimit(uid);
  }

  const contact = buildCallBookingContact(payload.name, payload.phone, payload.email);
  const bookingPayload: BookingRequestPayload = {
    websiteId: payload.websiteId,
    pickup: payload.pickup,
    destination: payload.destination,
    stops: payload.stops,
    bookingType: payload.bookingType,
    scheduledAt: payload.scheduledAt,
    isReturn: payload.isReturn,
    returnTrip: payload.returnTrip,
    fixedPrice: true,
    paymentMethod: "pay_to_driver",
    onlinePaymentType: null,
    vehicle: payload.vehicle,
    passengerCount: payload.passengerCount,
    luggage: payload.luggage,
    bookFullVehicle: false,
    babySeat: false,
    airportDirection: null,
    airportTerminalId: null,
    clientEstimatedFareCents: payload.fareCents,
    acknowledgedPricingFingerprint: null,
    acknowledgedPaymentTotalCents: null,
    checkoutAttemptId: null,
    contact,
    notes: payload.instructions,
    legalAccepted: false,
  };
  const airportDirection = deriveAirportDirection(bookingPayload);
  const routeMetricsStatus = payload.routeDistanceKm === null ? "unavailable" : "calculated";
  const displayId = await generateDisplayBookingId();
  const bookingRef = getDb().collection("bookings").doc();
  const smsRef = getDb().collection("smsJobs").doc(`booking-status-${bookingRef.id}-accepted`);
  const createdAt = new Date();
  const bookingRecord: BookingRecord = {
    ...bookingPayload,
    // bookingSource distinguishes phone bookings from website bookings; the
    // websiteId carried in bookingPayload says which brand the job belongs to.
    // They are independent, so a Silver Cab phone booking sets both.
    bookingSource: "call_booking",
    isReturn: payload.isReturn,
    callBookingPaymentType: payload.callBookingPaymentType,
    routeMetricsStatus,
    status: "accepted",
    paymentStatus: "pay_to_driver",
    fare: payload.fareCents / 100,
    currency: CURRENCY,
    routeDistanceKm: payload.routeDistanceKm ?? 0,
    routeDurationText:
      routeMetricsStatus === "calculated" ? payload.routeDurationText : null,
    pricingVersion: "v3",
    displayId,
    ...(payload.taxiNumber ? { taxiNumber: payload.taxiNumber } : {}),
    stripeCheckoutSessionId: null,
    stripePaymentIntentId: null,
    customerCancelToken: null,
    amountCents: payload.fareCents,
    airportDirection,
  };
  // A return trip with a return time is dispatched as two jobs, each half the fare.
  const returnJob = planReturnJob(
    bookingRef.id,
    bookingRecord,
    payload.fareCents,
    "accepted",
    "pay_to_driver",
  );
  if (returnJob) {
    Object.assign(bookingRecord, returnJob.outboundFields);
  }
  const smsJob = buildSmsJob(
    payload.phone,
    payload.message,
    "booking_status",
    uid,
    { id: bookingRef.id, displayId },
    { bookingStatus: "accepted" },
  );
  const batch = getDb().batch();

  batch.set(bookingRef, {
    ...bookingRecord,
    createdAt: Timestamp.fromDate(createdAt),
    updatedAt: Timestamp.fromDate(createdAt),
  });
  if (returnJob) {
    batch.set(getDb().collection("bookings").doc(returnJob.returnJobId), {
      ...returnJob.returnRecord,
      createdAt: Timestamp.fromDate(createdAt),
      updatedAt: Timestamp.fromDate(createdAt),
    });
    batch.set(
      getDb().collection("bookingStatuses").doc(returnJob.returnJobId),
      returnJobPublicStatus(returnJob),
    );
  }
  batch.set(getDb().collection("bookingStatuses").doc(bookingRef.id), {
    status: "accepted",
    paymentStatus: "pay_to_driver",
    paymentMethod: "pay_to_driver",
    websiteId: payload.websiteId,
    updatedAt: FieldValue.serverTimestamp(),
  });
  if (payload.sendSms) {
    batch.set(smsRef, {
      ...smsJob,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  }

  await batch.commit();

  logger.info("Call booking created", {
    adminUid: uid,
    bookingId: bookingRef.id,
    displayId,
    smsJobId: payload.sendSms ? smsRef.id : null,
    amountCents: payload.fareCents,
    routeMetricsStatus,
    returnJobId: returnJob?.returnJobId ?? null,
  });

  const emailNotification = payload.sendEmail
    ? await sendCustomerEmail({
        bookingId: bookingRef.id,
        websiteId: payload.websiteId,
        to: getValidBookingEmail(bookingRecord),
        kind: "call_booking",
        subject: buildBookingEmailSubject("Booking confirmed", bookingRecord),
        text: payload.message,
        idempotencyKey: `call-booking-${bookingRef.id}`,
      })
    : ("not_requested" as const);

  return {
    bookingId: bookingRef.id,
    displayId,
    ...(payload.sendSms ? { jobId: smsRef.id } : {}),
    status: "accepted" as const,
    smsNotification: payload.sendSms ? ("queued" as const) : ("not_requested" as const),
    emailNotification,
    ...(returnJob
      ? { returnBookingId: returnJob.returnJobId, returnDisplayId: returnJob.returnRecord.displayId }
      : {}),
  };
});

export const assignBookingRider = onCall({ region: REGION }, async (request) => {
  await assertAdmin(request.auth?.uid);
  const payload = readAssignBookingRiderPayload(request.data);
  const uid = request.auth!.uid;
  const bookingRef = getDb().collection("bookings").doc(payload.bookingId);
  const smsRef = getDb()
    .collection("smsJobs")
    .doc(`booking-rider-${payload.bookingId}-${payload.requestId}`);
  const rateRef = getManualSmsRateLimitRef(uid);

  const result = await getDb().runTransaction(async (transaction) => {
    const bookingSnapshot = await transaction.get(bookingRef);
    if (!bookingSnapshot.exists) {
      throw new HttpsError("not-found", "Booking not found.");
    }

    const booking = bookingSnapshot.data() as BookingRecord;
    assertActiveDispatchBooking(booking);

    if (
      booking.riderAssignmentRequestId === payload.requestId &&
      booking.riderPhone !== payload.riderPhone
    ) {
      throw new HttpsError(
        "failed-precondition",
        "This requestId was already used for a different rider phone number.",
      );
    }

    const smsSnapshot = await transaction.get(smsRef);
    if (smsSnapshot.exists) {
      if (
        smsSnapshot.get("purpose") !== "rider_assignment" ||
        smsSnapshot.get("phone") !== payload.riderPhone
      ) {
        throw new HttpsError(
          "failed-precondition",
          "This requestId was already used for a different rider assignment.",
        );
      }

      return {
        bookingId: payload.bookingId,
        riderPhone: payload.riderPhone,
        smsNotification: "already_exists" as const,
        jobId: smsRef.id,
      };
    }

    if (
      booking.riderPhone === payload.riderPhone &&
      booking.riderAssignmentRequestId !== payload.requestId
    ) {
      return {
        bookingId: payload.bookingId,
        riderPhone: payload.riderPhone,
        smsNotification: "unchanged" as const,
      };
    }

    const rateSnapshot = await transaction.get(rateRef);
    const rateCount = rateSnapshot.exists ? Number(rateSnapshot.get("count") ?? 0) : 0;
    assertManualSmsRateLimitCount(rateCount);

    const displayId =
      typeof booking.displayId === "string" && booking.displayId
        ? booking.displayId
        : payload.bookingId;
    const smsJob = buildSmsJob(
      payload.riderPhone,
      buildRiderAssignmentMessage(booking),
      "manual",
      uid,
      { id: payload.bookingId, displayId },
    );

    transaction.update(bookingRef, {
      riderPhone: payload.riderPhone,
      riderAssignedAt: FieldValue.serverTimestamp(),
      riderAssignedByUid: uid,
      riderAssignmentRequestId: payload.requestId,
      updatedAt: FieldValue.serverTimestamp(),
    });
    transaction.set(smsRef, {
      ...smsJob,
      purpose: "rider_assignment",
      requestId: payload.requestId,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    transaction.set(
      rateRef,
      { count: rateCount + 1, updatedAt: FieldValue.serverTimestamp() },
      { merge: true },
    );

    return {
      bookingId: payload.bookingId,
      riderPhone: payload.riderPhone,
      smsNotification: "queued" as const,
      jobId: smsRef.id,
    };
  });

  logger.info("Booking rider assignment processed", {
    adminUid: uid,
    bookingId: payload.bookingId,
    requestId: payload.requestId,
    smsNotification: result.smsNotification,
    jobId: result.jobId,
  });

  return result;
});

interface PendingTaxiEmail {
  recipientEmail: string;
  displayId: string;
  websiteId: WebsiteId;
}

interface TaxiUpdateTransactionResult {
  bookingId: string;
  taxiNumber: string;
  delivery:
    | "sms_queued"
    | "sms_already_exists"
    | "email_pending"
    | "email_already_exists"
    | "no_recipient"
    | "no_notification"
    | "unchanged";
  jobId?: string;
  pendingEmail?: PendingTaxiEmail;
  emailAlreadySent?: boolean;
}

function readPendingTaxiEmail(
  operation: FirebaseFirestore.DocumentSnapshot,
  booking: BookingRecord,
): PendingTaxiEmail {
  const recipientEmail = operation.get("recipientEmail");
  const displayId = operation.get("bookingDisplayId");
  if (
    typeof recipientEmail !== "string" ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail) ||
    typeof displayId !== "string" ||
    !displayId
  ) {
    throw new HttpsError("internal", "The pending taxi email record is invalid.");
  }

  return { recipientEmail, displayId, websiteId: resolveStoredWebsiteId(booking.websiteId) };
}

export const updateBookingTaxi = onCall(
  { region: REGION, secrets: bookingEmailSecrets },
  async (request) => {
    await assertAdmin(request.auth?.uid);
    const payload = readUpdateBookingTaxiPayload(request.data);
    const uid = request.auth!.uid;
    const bookingRef = getDb().collection("bookings").doc(payload.bookingId);
    const smsRef = getDb()
      .collection("smsJobs")
      .doc(`booking-taxi-${payload.bookingId}-${payload.requestId}`);
    const operationRef = getDb()
      .collection("bookingDispatchRequests")
      .doc(`taxi-update-${payload.bookingId}-${payload.requestId}`);
    const rateRef = getManualSmsRateLimitRef(uid);

    const transactionResult = await getDb().runTransaction(async (transaction): Promise<TaxiUpdateTransactionResult> => {
      const bookingSnapshot = await transaction.get(bookingRef);
      if (!bookingSnapshot.exists) {
        throw new HttpsError("not-found", "Booking not found.");
      }

      const booking = bookingSnapshot.data() as BookingRecord;
      assertActiveDispatchBooking(booking);

      if (
        booking.taxiUpdateRequestId === payload.requestId &&
        booking.taxiNumber !== payload.taxiNumber
      ) {
        throw new HttpsError(
          "failed-precondition",
          "This requestId was already used for a different taxi number.",
        );
      }

      const operationSnapshot = await transaction.get(operationRef);
      const smsSnapshot = await transaction.get(smsRef);

      if (smsSnapshot.exists) {
        if (
          smsSnapshot.get("purpose") !== "taxi_update" ||
          smsSnapshot.get("message") !== buildTaxiNumberUpdateMessage(payload.taxiNumber)
        ) {
          throw new HttpsError(
            "failed-precondition",
            "This requestId was already used for a different taxi update.",
          );
        }

        // A retry after the SMS was queued must still finish its email, once.
        const emailDelivery = operationSnapshot.get("delivery");
        return {
          bookingId: payload.bookingId,
          taxiNumber: payload.taxiNumber,
          delivery: "sms_already_exists",
          jobId: smsRef.id,
          ...(emailDelivery === "email_pending"
            ? { pendingEmail: readPendingTaxiEmail(operationSnapshot, booking) }
            : {}),
          emailAlreadySent: emailDelivery === "email_sent",
        };
      }

      if (operationSnapshot.exists) {
        if (
          operationSnapshot.get("purpose") !== "taxi_update" ||
          operationSnapshot.get("taxiNumber") !== payload.taxiNumber
        ) {
          throw new HttpsError(
            "failed-precondition",
            "This requestId was already used for a different taxi update.",
          );
        }

        const delivery = operationSnapshot.get("delivery");
        if (delivery === "email_sent") {
          return {
            bookingId: payload.bookingId,
            taxiNumber: payload.taxiNumber,
            delivery: "email_already_exists",
            emailAlreadySent: true,
          };
        }
        if (delivery === "no_recipient" || delivery === "no_notification") {
          return {
            bookingId: payload.bookingId,
            taxiNumber: payload.taxiNumber,
            delivery,
          };
        }
        if (delivery === "email_pending") {
          return {
            bookingId: payload.bookingId,
            taxiNumber: payload.taxiNumber,
            delivery: "email_pending",
            pendingEmail: readPendingTaxiEmail(operationSnapshot, booking),
          };
        }
      }

      if (
        booking.taxiNumber === payload.taxiNumber &&
        booking.taxiUpdateRequestId !== payload.requestId
      ) {
        return {
          bookingId: payload.bookingId,
          taxiNumber: payload.taxiNumber,
          delivery: "unchanged",
        };
      }

      const reachablePhone = getBookingSmsPhone(booking);
      const customerPhone = payload.sendSms ? reachablePhone : null;
      const displayId =
        typeof booking.displayId === "string" && booking.displayId
          ? booking.displayId
          : payload.bookingId;
      const bookingUpdate = {
        taxiNumber: payload.taxiNumber,
        taxiNumberUpdatedAt: FieldValue.serverTimestamp(),
        taxiNumberUpdatedByUid: uid,
        taxiUpdateRequestId: payload.requestId,
        updatedAt: FieldValue.serverTimestamp(),
      };
      const customerEmail = getValidBookingEmail(booking);
      const recipientEmail = payload.sendEmail ? customerEmail : null;
      const pendingEmail: PendingTaxiEmail | undefined = recipientEmail
        ? { recipientEmail, displayId, websiteId: resolveStoredWebsiteId(booking.websiteId) }
        : undefined;
      const emailOperation = {
        purpose: "taxi_update",
        bookingId: payload.bookingId,
        bookingDisplayId: displayId,
        taxiNumber: payload.taxiNumber,
        requestId: payload.requestId,
        recipientEmail,
        delivery: "email_pending",
        createdByUid: uid,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };

      if (customerPhone) {
        const rateSnapshot = await transaction.get(rateRef);
        const rateCount = rateSnapshot.exists ? Number(rateSnapshot.get("count") ?? 0) : 0;
        assertManualSmsRateLimitCount(rateCount);
        const smsJob = buildSmsJob(
          customerPhone,
          buildTaxiNumberUpdateMessage(payload.taxiNumber),
          "manual",
          uid,
          { id: payload.bookingId, displayId },
        );

        transaction.update(bookingRef, bookingUpdate);
        transaction.set(smsRef, {
          ...smsJob,
          purpose: "taxi_update",
          requestId: payload.requestId,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        transaction.set(
          rateRef,
          { count: rateCount + 1, updatedAt: FieldValue.serverTimestamp() },
          { merge: true },
        );
        if (pendingEmail) {
          transaction.set(operationRef, emailOperation);
        }

        return {
          bookingId: payload.bookingId,
          taxiNumber: payload.taxiNumber,
          delivery: "sms_queued",
          jobId: smsRef.id,
          ...(pendingEmail ? { pendingEmail } : {}),
        };
      }

      transaction.update(bookingRef, bookingUpdate);

      if (pendingEmail) {
        transaction.set(operationRef, emailOperation);
        return {
          bookingId: payload.bookingId,
          taxiNumber: payload.taxiNumber,
          delivery: "email_pending",
          pendingEmail,
        };
      }

      const delivery = reachablePhone || customerEmail ? "no_notification" : "no_recipient";
      transaction.set(operationRef, {
        purpose: "taxi_update",
        bookingId: payload.bookingId,
        bookingDisplayId: displayId,
        taxiNumber: payload.taxiNumber,
        requestId: payload.requestId,
        delivery,
        createdByUid: uid,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return {
        bookingId: payload.bookingId,
        taxiNumber: payload.taxiNumber,
        delivery,
      };
    });

    const { pendingEmail, emailAlreadySent, ...updateResult } = transactionResult;

    if (!pendingEmail) {
      logger.info("Booking taxi update processed", {
        adminUid: uid,
        bookingId: payload.bookingId,
        requestId: payload.requestId,
        delivery: transactionResult.delivery,
        jobId: transactionResult.jobId,
      });
      return {
        ...updateResult,
        emailNotification: emailAlreadySent ? ("sent" as const) : ("not_requested" as const),
      };
    }

    const emailOutcome = await sendCustomerEmail({
      bookingId: payload.bookingId,
      websiteId: pendingEmail.websiteId,
      to: pendingEmail.recipientEmail,
      kind: "taxi_update",
      subject: `Taxi number update – ${pendingEmail.displayId}`,
      text: buildTaxiNumberUpdateMessage(payload.taxiNumber),
      idempotencyKey: `taxi-update-${payload.bookingId}-${payload.requestId}`,
    });

    if (emailOutcome !== "sent") {
      // The customer still hears by SMS, so the email alone is left to retry.
      if (updateResult.delivery !== "email_pending") {
        return { ...updateResult, emailNotification: "failed" as const };
      }
      throw new HttpsError("internal", "Unable to send the taxi number update email.");
    }

    await getDb().runTransaction(async (transaction) => {
      const [operationSnapshot, bookingSnapshot] = await Promise.all([
        transaction.get(operationRef),
        transaction.get(bookingRef),
      ]);

      if (operationSnapshot.exists && operationSnapshot.get("delivery") !== "email_sent") {
        transaction.update(operationRef, {
          delivery: "email_sent",
          deliveredAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      if (
        bookingSnapshot.exists &&
        bookingSnapshot.get("taxiUpdateRequestId") === payload.requestId
      ) {
        transaction.update(bookingRef, {
          taxiUpdateEmailRequestId: payload.requestId,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    });

    return {
      ...updateResult,
      delivery: updateResult.delivery === "email_pending" ? ("email_sent" as const) : updateResult.delivery,
      emailNotification: "sent" as const,
    };
  },
);

export const retrySmsJob = onCall({ region: REGION }, async (request) => {
  await assertAdmin(request.auth?.uid);
  const jobId = readString(request.data?.jobId, "jobId", 200);
  const jobRef = getDb().collection("smsJobs").doc(jobId);

  await getDb().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(jobRef);
    if (!snapshot.exists) {
      throw new HttpsError("not-found", "SMS job not found.");
    }
    if (snapshot.get("status") === "sent") {
      throw new HttpsError("failed-precondition", "Sent messages cannot be retried.");
    }

    transaction.update(jobRef, {
      status: "pending",
      claimedByUid: null,
      lastError: null,
      retriedByUid: request.auth!.uid,
      retriedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  return { jobId, status: "pending" as SmsJobStatus };
});

// Called by the Android gateway after it signs in with the same Firebase admin account.
// A transaction makes claiming idempotent: two phones cannot send the same pending job.
export const claimNextSmsJob = onCall({ region: REGION }, async (request) => {
  await assertAdmin(request.auth?.uid);
  const pendingQuery = getDb()
    .collection("smsJobs")
    .where("status", "==", "pending")
    .orderBy("createdAt", "asc")
    .limit(1);
  const jobs = await pendingQuery.get();

  if (jobs.empty) {
    return { job: null };
  }

  const jobRef = jobs.docs[0].ref;
  let job: Record<string, unknown> | null = null;
  await getDb().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(jobRef);
    if (!snapshot.exists || snapshot.get("status") !== "pending") {
      return;
    }

    transaction.update(jobRef, {
      status: "sending",
      claimedByUid: request.auth!.uid,
      claimedAt: FieldValue.serverTimestamp(),
      attempts: FieldValue.increment(1),
      updatedAt: FieldValue.serverTimestamp(),
    });
    job = {
      id: snapshot.id,
      phone: snapshot.get("phone"),
      message: snapshot.get("message"),
      type: snapshot.get("type"),
      bookingId: snapshot.get("bookingId") ?? null,
    };
  });

  return { job };
});

export const reportSmsJob = onCall({ region: REGION }, async (request) => {
  await assertAdmin(request.auth?.uid);
  const jobId = readString(request.data?.jobId, "jobId", 200);
  const status = request.data?.status;
  if (status !== "sent" && status !== "failed") {
    throw new HttpsError("invalid-argument", "status must be sent or failed.");
  }
  const errorMessage =
    typeof request.data?.errorMessage === "string"
      ? request.data.errorMessage.trim().slice(0, 500)
      : null;
  const jobRef = getDb().collection("smsJobs").doc(jobId);

  await getDb().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(jobRef);
    if (!snapshot.exists) {
      throw new HttpsError("not-found", "SMS job not found.");
    }
    if (snapshot.get("claimedByUid") !== request.auth!.uid) {
      throw new HttpsError("permission-denied", "This gateway did not claim the SMS job.");
    }
    if (snapshot.get("status") === "sent") {
      return;
    }

    transaction.update(jobRef, {
      status,
      lastError: status === "failed" ? errorMessage || "The phone could not send this SMS." : null,
      sentAt: status === "sent" ? FieldValue.serverTimestamp() : null,
      failedAt: status === "failed" ? FieldValue.serverTimestamp() : null,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  return { jobId, status };
});

async function markStripeEventStarted(event: StripeWebhookEvent) {
  const eventRef = getDb().collection("stripeEvents").doc(event.id);
  let shouldProcess = false;

  await getDb().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(eventRef);

    if (snapshot.exists && snapshot.get("processedAt")) {
      return;
    }

    shouldProcess = true;

    transaction.set(
      eventRef,
      {
        type: event.type,
        stripeCreated: event.created,
        processingStartedAt: FieldValue.serverTimestamp(),
        attempts: FieldValue.increment(1),
      },
      { merge: true },
    );
  });

  return { eventRef, shouldProcess };
}

async function findBookingRefByPaymentIntent(paymentIntent: StripePaymentIntent) {
  const bookingId = getBookingIdFromMetadata(paymentIntent.metadata);

  if (bookingId) {
    return getDb().collection("bookings").doc(bookingId);
  }

  const querySnapshot = await getDb()
    .collection("bookings")
    .where("stripePaymentIntentId", "==", paymentIntent.id)
    .limit(1)
    .get();

  return querySnapshot.docs[0]?.ref ?? null;
}

async function findBookingRefByPaymentIntentId(paymentIntentId: string) {
  const querySnapshot = await getDb()
    .collection("bookings")
    .where("stripePaymentIntentId", "==", paymentIntentId)
    .limit(1)
    .get();

  return querySnapshot.docs[0]?.ref ?? null;
}

async function handleCheckoutSessionCompleted(session: StripeCheckoutSession) {
  const stripe = getStripeClient();
  const bookingId = getBookingIdFromMetadata(session.metadata);

  if (!bookingId) {
    logger.warn("Checkout session missing booking metadata", { sessionId: session.id });
    return;
  }

  let paymentIntentId = getPaymentIntentId(session.payment_intent);
  let paymentIntent: StripePaymentIntent | null = null;

  if (!paymentIntentId) {
    const hydratedSession = (await stripe.checkout.sessions.retrieve(session.id, {
      expand: ["payment_intent"],
    })) as unknown as StripeCheckoutSession;

    paymentIntentId = getPaymentIntentId(hydratedSession.payment_intent);

    if (hydratedSession.payment_intent && typeof hydratedSession.payment_intent !== "string") {
      paymentIntent = hydratedSession.payment_intent;
    }
  }

  if (!paymentIntentId) {
    throw new Error(`Checkout session ${session.id} has no PaymentIntent.`);
  }

  if (!paymentIntent) {
    paymentIntent = (await stripe.paymentIntents.retrieve(paymentIntentId, {
      expand: ["latest_charge"],
    })) as unknown as StripePaymentIntent;
  }

  const paymentStatus = paymentStatusForIntent(paymentIntent);
  const status: BookingStatus = paymentStatus === "captured" ? "completed" : "pending";
  const captureDeadline = getCaptureDeadline(paymentIntent);
  const bookingRef = getDb().collection("bookings").doc(bookingId);
  const publicStatusRef = getDb().collection("bookingStatuses").doc(bookingId);
  const receivedSmsRef = getDb().collection("smsJobs").doc(`booking-status-${bookingId}-pending`);

  const authorizedBooking = await getDb().runTransaction(async (transaction) => {
    const bookingSnapshot = await transaction.get(bookingRef);

    if (!bookingSnapshot.exists) {
      logger.warn("Checkout completed for missing booking", { bookingId, sessionId: session.id });
      return null;
    }

    const currentStatus = bookingSnapshot.get("status") as BookingStatus | undefined;
    const nextStatus = currentStatus === "payment_pending" ? status : currentStatus ?? status;
    // Now that the trip is paid for, dispatch its return leg as a separate job.
    // The deterministic id makes a redelivered webhook a no-op.
    const booking = bookingSnapshot.data() as BookingRecord;
    const returnJob =
      isOpenBookingStatus(nextStatus) || nextStatus === "completed"
        ? planReturnJob(
            bookingId,
            booking,
            booking.rideFareCents ?? Math.round(booking.fare * 100),
            "pending",
            PAID_WITH_OUTBOUND,
          )
        : null;
    const returnJobRef = returnJob
      ? getDb().collection("bookings").doc(returnJob.returnJobId)
      : null;
    const existingReturnJob = returnJobRef ? await transaction.get(returnJobRef) : null;
    // Only the first authorization announces the booking: abandoned checkouts stay
    // silent, and a redelivered webhook finds the status has already moved on.
    const isFirstAuthorization =
      currentStatus === "payment_pending" &&
      (paymentStatus === "authorized" || paymentStatus === "captured");
    const receivedSmsPhone = isFirstAuthorization ? getBookingSmsPhone(booking) : null;
    const existingReceivedSms = receivedSmsPhone ? await transaction.get(receivedSmsRef) : null;

    transaction.update(bookingRef, {
      status: nextStatus,
      paymentStatus,
      paymentMethod: "online",
      stripePaymentIntentId: paymentIntent.id,
      captureDeadline,
      authorizedAt:
        paymentStatus === "authorized" || paymentStatus === "captured"
          ? FieldValue.serverTimestamp()
          : null,
      capturedAt: paymentStatus === "captured" ? FieldValue.serverTimestamp() : null,
      ...(returnJob ? returnJob.outboundFields : {}),
      updatedAt: FieldValue.serverTimestamp(),
    });
    if (returnJob && returnJobRef && !existingReturnJob?.exists) {
      transaction.set(returnJobRef, {
        ...returnJob.returnRecord,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      transaction.set(
        getDb().collection("bookingStatuses").doc(returnJob.returnJobId),
        returnJobPublicStatus(returnJob),
      );
    }
    transaction.set(
      publicStatusRef,
      {
        status: nextStatus,
        paymentStatus,
        paymentMethod: "online",
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    if (receivedSmsPhone && !existingReceivedSms?.exists) {
      transaction.set(receivedSmsRef, {
        ...buildSmsJob(
          receivedSmsPhone,
          buildBookingReceivedMessage(booking),
          "booking_status",
          null,
          { id: bookingId, displayId: booking.displayId },
          { bookingStatus: "pending" },
        ),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    return isFirstAuthorization ? { ...booking, status: nextStatus, paymentStatus } : null;
  });

  if (authorizedBooking) {
    await tryNotifyBookingRecipients(bookingId, authorizedBooking);
    await trySendCustomerBookingEmail(bookingId, authorizedBooking);
  }

  logger.info("Booking payment authorized", { bookingId, sessionId: session.id, paymentIntentId });
}

async function handleCheckoutSessionExpired(session: StripeCheckoutSession) {
  const bookingId = getBookingIdFromMetadata(session.metadata);

  if (!bookingId) {
    logger.warn("Expired checkout session missing booking metadata", { sessionId: session.id });
    return;
  }

  const bookingRef = getDb().collection("bookings").doc(bookingId);
  const publicStatusRef = getDb().collection("bookingStatuses").doc(bookingId);

  await getDb().runTransaction(async (transaction) => {
    const bookingSnapshot = await transaction.get(bookingRef);

    if (!bookingSnapshot.exists || bookingSnapshot.get("status") !== "payment_pending") {
      return;
    }

    transaction.update(bookingRef, {
      paymentStatus: "expired",
      updatedAt: FieldValue.serverTimestamp(),
      checkoutExpiredAt: FieldValue.serverTimestamp(),
    });
    transaction.set(
      publicStatusRef,
      {
        status: "payment_pending",
        paymentStatus: "expired",
        paymentMethod: "online",
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  });

  logger.info("Booking checkout expired", { bookingId, sessionId: session.id });
}

async function handlePaymentIntentSucceeded(
  paymentIntent: StripePaymentIntent,
  providerEvent: StripeWebhookEvent,
) {
  const bookingRef = await findBookingRefByPaymentIntent(paymentIntent);

  if (!bookingRef) {
    logger.warn("PaymentIntent succeeded without matching booking", {
      paymentIntentId: paymentIntent.id,
    });
    return;
  }

  const publicStatusRef = getDb().collection("bookingStatuses").doc(bookingRef.id);

  const capturedAt = new Date(providerEvent.created * 1000);
  await getDb().runTransaction(async (transaction) => {
    const bookingSnapshot = await transaction.get(bookingRef);

    if (!bookingSnapshot.exists) {
      return;
    }

    transaction.update(bookingRef, {
      status: "completed",
      paymentStatus: "captured",
      paymentMethod: "online",
      stripePaymentIntentId: paymentIntent.id,
      capturedAt: Timestamp.fromDate(capturedAt),
      updatedAt: FieldValue.serverTimestamp(),
    });
    transaction.set(
      publicStatusRef,
      {
        status: "completed",
        paymentStatus: "captured",
        paymentMethod: "online",
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  });

  const analyticsSessionId = await getBookingAnalyticsSessionId(bookingRef.id);
  const capturedBookingSnapshot = await bookingRef.get();
  const capturedBooking = capturedBookingSnapshot.data() as BookingRecord | undefined;
  await recordOperationalEvent({
    id: `taxi:${bookingRef.id}:online_payment_captured`,
    eventType: "online_payment_captured",
    bookingId: bookingRef.id,
    eventAt: capturedAt,
    analyticsSessionId,
    amountCents: paymentIntent.amount_received,
    rideFareCents: capturedBooking?.rideFareCents,
    surchargeCents: capturedBooking?.onlinePaymentSurchargeCents,
    paymentTotalCents: capturedBooking?.paymentTotalCents,
    currency: paymentIntent.currency?.toUpperCase() ?? CURRENCY,
  });
}

async function handlePaymentFailure(
  object: StripePaymentIntent | StripeCheckoutSession,
  providerEvent: StripeWebhookEvent,
) {
  const paymentIntent = "status" in object && object.id.startsWith("pi_")
    ? (object as StripePaymentIntent)
    : null;
  const bookingId = getBookingIdFromMetadata(object.metadata);
  const bookingRef = bookingId
    ? getDb().collection("bookings").doc(bookingId)
    : paymentIntent
      ? await findBookingRefByPaymentIntent(paymentIntent)
      : null;

  if (!bookingRef) {
    logger.warn("Payment failure has no matching booking", { eventType: providerEvent.type });
    return;
  }

  const failedAt = new Date(providerEvent.created * 1000);
  const bookingSnapshot = await bookingRef.get();
  if (bookingSnapshot.exists && bookingSnapshot.get("paymentStatus") !== "captured") {
    const batch = getDb().batch();
    batch.update(bookingRef, {
      paymentStatus: "payment_failed",
      paymentFailedAt: Timestamp.fromDate(failedAt),
      updatedAt: FieldValue.serverTimestamp(),
    });
    batch.set(
      getDb().collection("bookingStatuses").doc(bookingRef.id),
      {
        paymentStatus: "payment_failed",
        paymentMethod: "online",
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    await batch.commit();
  }

  const analyticsSessionId = await getBookingAnalyticsSessionId(bookingRef.id);
  await recordOperationalEvent({
    id: `taxi:${bookingRef.id}:online_payment_failed:${providerEvent.id}`,
    eventType: "online_payment_failed",
    bookingId: bookingRef.id,
    eventAt: failedAt,
    analyticsSessionId,
    currency: paymentIntent?.currency?.toUpperCase() ?? CURRENCY,
  });
}

/**
 * Admins choose through `notifyEmail`; a refund made directly in Stripe has no
 * admin to ask, so it emails like its SMS. Stripe repeats refund events, so a
 * marker keeps this to one email per refund.
 */
async function trySendRefundEmail(
  bookingId: string,
  booking: BookingRecord,
  refund: StripeRefund,
  amountCents: number,
) {
  const to = getValidBookingEmail(booking);
  if (!to || refund.metadata?.notifyEmail === "false") return;

  const markerRef = getDb()
    .collection("bookingDispatchRequests")
    .doc(`refund-email-${bookingId}-${refund.id}`);
  const isFirstDelivery = await getDb().runTransaction(async (transaction) => {
    if ((await transaction.get(markerRef)).exists) return false;
    transaction.set(markerRef, {
      purpose: "refund_email",
      bookingId,
      refundId: refund.id,
      createdAt: FieldValue.serverTimestamp(),
    });
    return true;
  });
  if (!isFirstDelivery) return;

  await sendCustomerEmail({
    bookingId,
    websiteId: booking.websiteId,
    to,
    kind: "booking_refund",
    subject: `Refund processed – ${booking.displayId}`,
    text: buildBookingRefundMessage(booking, amountCents),
    idempotencyKey: `booking-refund-email-${bookingId}-${refund.id}`,
  });
}

async function handleRefund(
  refund: StripeRefund,
  providerEvent: StripeWebhookEvent,
) {
  if (refund.status !== "succeeded") {
    logger.info("Stripe refund did not reach successful status", {
      eventType: providerEvent.type,
      refundStatus: refund.status ?? "unknown",
    });
    return;
  }

  const paymentIntentId = getPaymentIntentId(refund.payment_intent);
  if (!paymentIntentId) {
    logger.warn("Successful refund has no PaymentIntent reference");
    return;
  }

  const bookingRef = await findBookingRefByPaymentIntentId(paymentIntentId);
  if (!bookingRef) {
    logger.warn("Successful refund has no matching booking");
    return;
  }

  const refundedAt = new Date((refund.created ?? providerEvent.created) * 1000);
  const analyticsSessionId = await getBookingAnalyticsSessionId(bookingRef.id);
  const bookingSnapshot = await bookingRef.get();
  const bookingForRefund = bookingSnapshot.data() as BookingRecord | undefined;
  const adminRequestId = refund.metadata?.adminRequestId;
  const allocatedRideFareRefundCents = Number(refund.metadata?.rideFareRefundCents);
  const allocatedSurchargeRefundCents = Number(refund.metadata?.surchargeRefundCents);
  const hasProvenAllocation =
    typeof adminRequestId === "string" &&
    adminRequestId.length > 0 &&
    Number.isInteger(allocatedRideFareRefundCents) &&
    allocatedRideFareRefundCents >= 0 &&
    Number.isInteger(allocatedSurchargeRefundCents) &&
    allocatedSurchargeRefundCents >= 0 &&
    allocatedRideFareRefundCents + allocatedSurchargeRefundCents === refund.amount;
  if (hasProvenAllocation) {
    await bookingRef.collection("paymentAdjustments").doc(adminRequestId).set(
      {
        stripeRefundId: refund.id,
        status: "succeeded",
        completedAt: Timestamp.fromDate(refundedAt),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  } else {
    const manualAdjustmentRef = bookingRef
      .collection("paymentAdjustments")
      .doc(`stripe-${refund.id}`);
    await getDb().runTransaction(async (transaction) => {
      const adjustmentSnapshot = await transaction.get(manualAdjustmentRef);
      if (adjustmentSnapshot.exists) return;
      transaction.create(manualAdjustmentRef, {
        stripeRefundId: refund.id,
        grossRefundCents: refund.amount ?? 0,
        allocationStatus: "unallocated",
        status: "succeeded",
        createdAt: Timestamp.fromDate(refundedAt),
        updatedAt: FieldValue.serverTimestamp(),
      });
      transaction.set(
        bookingRef,
        {
          unallocatedRefundCents: FieldValue.increment(refund.amount ?? 0),
          refundReconciliationRequired: true,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
    });
  }
  await recordOperationalEvent({
    id: `taxi:${bookingRef.id}:online_payment_refunded:${refund.id}`,
    eventType: "online_payment_refunded",
    bookingId: bookingRef.id,
    eventAt: refundedAt,
    analyticsSessionId,
    amountCents: refund.amount,
    rideFareCents: hasProvenAllocation ? allocatedRideFareRefundCents : undefined,
    surchargeCents: hasProvenAllocation ? allocatedSurchargeRefundCents : undefined,
    paymentTotalCents: refund.amount,
    currency: refund.currency?.toUpperCase() ?? CURRENCY,
  });

  const amountCents = refund.amount;
  if (!bookingSnapshot.exists || typeof amountCents !== "number" || amountCents <= 0) {
    logger.warn("Refund SMS skipped because booking data or refund amount is unavailable", {
      bookingId: bookingRef.id,
      refundId: refund.id,
    });
    return;
  }

  const booking = bookingForRefund as BookingRecord;
  await trySendRefundEmail(bookingRef.id, booking, refund, amountCents);

  // Admins choose through `notifySms`; a refund made directly in Stripe has no admin to ask.
  if (refund.metadata?.notifySms === "false") return;

  const phone = getBookingSmsPhone(booking);
  if (!phone) {
    logger.warn("Refund SMS skipped: invalid phone number.", {
      bookingId: bookingRef.id,
      refundId: refund.id,
    });
    return;
  }

  const refundSmsRef = getDb()
    .collection("smsJobs")
    .doc(`booking-refund-${bookingRef.id}-${refund.id}`);
  await getDb().runTransaction(async (transaction) => {
    const existingJob = await transaction.get(refundSmsRef);
    if (existingJob.exists) {
      return;
    }

    const job = buildSmsJob(
      phone,
      buildBookingRefundMessage(booking, amountCents),
      "booking_refund",
      null,
      { id: bookingRef.id, displayId: booking.displayId },
      { refundId: refund.id },
    );
    transaction.set(refundSmsRef, {
      ...job,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  logger.info("Refund SMS ensured.", {
    bookingId: bookingRef.id,
    refundId: refund.id,
    jobId: refundSmsRef.id,
  });
}

async function handlePaymentIntentCanceled(paymentIntent: StripePaymentIntent) {
  const bookingRef = await findBookingRefByPaymentIntent(paymentIntent);

  if (!bookingRef) {
    logger.warn("PaymentIntent canceled without matching booking", {
      paymentIntentId: paymentIntent.id,
    });
    return;
  }

  const publicStatusRef = getDb().collection("bookingStatuses").doc(bookingRef.id);
  await getDb().runTransaction(async (transaction) => {
    const bookingSnapshot = await transaction.get(bookingRef);

    if (!bookingSnapshot.exists || bookingSnapshot.get("paymentStatus") === "captured") {
      return;
    }

    const currentStatus = bookingSnapshot.get("status") as BookingStatus | undefined;
    const nextStatus =
      currentStatus === "rejected" || currentStatus === "cancelled" ? currentStatus : "cancelled";

    transaction.update(bookingRef, {
      status: nextStatus,
      paymentStatus: "authorization_cancelled",
      paymentMethod: "online",
      authorizationCancelledAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    transaction.set(
      publicStatusRef,
      {
        status: nextStatus,
        paymentStatus: "authorization_cancelled",
        paymentMethod: "online",
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );

  });

  const outbound = (await bookingRef.get()).data() as BookingRecord | undefined;
  if (outbound?.paymentStatus === "authorization_cancelled") {
    await cancelUnpaidReturnJob(outbound);
  }
}

async function cancelAuthorization(
  stripe: Stripe.Stripe,
  bookingId: string,
  paymentIntentId: string,
) {
  try {
    return await stripe.paymentIntents.cancel(
      paymentIntentId,
      {},
      { idempotencyKey: `booking-${bookingId}-cancel` },
    );
  } catch (error) {
    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);

    if (paymentIntent.status === "canceled") {
      return paymentIntent;
    }

    if (paymentIntent.status === "succeeded") {
      throw new HttpsError(
        "failed-precondition",
        "This payment has already been captured. Refunds must be handled manually in Stripe.",
      );
    }

    throw error;
  }
}

async function expireCheckoutSessionIfOpen(
  stripe: Stripe.Stripe,
  bookingId: string,
  checkoutSessionId: string,
) {
  const session = (await stripe.checkout.sessions.retrieve(checkoutSessionId, {
    expand: ["payment_intent"],
  })) as unknown as StripeCheckoutSession;
  const paymentIntentId = getPaymentIntentId(session.payment_intent);

  if (paymentIntentId) {
    await cancelAuthorization(stripe, bookingId, paymentIntentId);
    return;
  }

  if (session.status === "open") {
    await stripe.checkout.sessions.expire(
      checkoutSessionId,
      {},
      { idempotencyKey: `booking-${bookingId}-checkout-expire` },
    );
  }
}

async function persistAdminStatus(
  bookingId: string,
  status: BookingStatus,
  paymentStatus: BookingPaymentStatus,
  extraFields: Record<string, unknown> = {},
) {
  const bookingRef = getDb().collection("bookings").doc(bookingId);
  const publicStatusRef = getDb().collection("bookingStatuses").doc(bookingId);
  const batch = getDb().batch();

  batch.update(bookingRef, {
    status,
    paymentStatus,
    ...extraFields,
    updatedAt: FieldValue.serverTimestamp(),
  });
  batch.set(
    publicStatusRef,
    {
      status,
      paymentStatus,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );

  await batch.commit();

  return {
    bookingId,
    status,
    paymentStatus,
  };
}

async function persistAdminStatusWithSms(
  bookingId: string,
  booking: BookingRecord,
  status: AdminBookingStatus,
  paymentStatus: BookingPaymentStatus,
  extraFields: Record<string, unknown>,
  adminUid: string,
  sendSms: boolean,
) {
  const bookingRef = getDb().collection("bookings").doc(bookingId);
  const publicStatusRef = getDb().collection("bookingStatuses").doc(bookingId);
  const smsJobRef = getDb().collection("smsJobs").doc(`booking-status-${bookingId}-${status}`);
  const phone = sendSms ? getBookingSmsPhone(booking) : null;

  const smsNotification = await getDb().runTransaction(async (transaction) => {
    const existingJob = await transaction.get(smsJobRef);

    transaction.update(bookingRef, {
      status,
      paymentStatus,
      ...extraFields,
      updatedAt: FieldValue.serverTimestamp(),
    });
    transaction.set(
      publicStatusRef,
      { status, paymentStatus, updatedAt: FieldValue.serverTimestamp() },
      { merge: true },
    );

    if (!existingJob.exists && phone) {
      const job = buildSmsJob(
        phone,
        buildBookingStatusMessage(booking, status, booking.taxiNumber),
        "booking_status",
        adminUid,
        { id: bookingId, displayId: booking.displayId },
        { bookingStatus: status },
      );
      transaction.set(smsJobRef, {
        ...job,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    if (!sendSms) return "not_requested" as const;
    if (!phone) return "skipped_invalid_phone" as const;
    return existingJob.exists ? "already_exists" as const : "queued" as const;
  });

  if (phone) {
    logger.info("Booking status SMS ensured.", { bookingId, status, jobId: smsJobRef.id });
  } else if (sendSms) {
    logger.warn("Booking status SMS skipped: invalid phone number.", { bookingId, status });
  }

  return { bookingId, status, paymentStatus, smsNotification };
}

// Marks a booking completed AND queues its completion SMS in a single transaction,
// using a deterministic SMS job id so retries, double-clicks, and concurrent admins
// produce at most one completion message per booking (while still allowing recovery
// if an earlier attempt never created the job).
async function persistCompletedStatusWithSms(
  bookingId: string,
  booking: BookingRecord,
  paymentStatus: BookingPaymentStatus,
  extraFields: Record<string, unknown>,
  adminUid: string,
  sendSms: boolean,
) {
  return persistAdminStatusWithSms(
    bookingId,
    booking,
    "completed",
    paymentStatus,
    extraFields,
    adminUid,
    sendSms,
  );
}

function isOnlineSurchargeRolloutOpen(now = new Date()) {
  const gate = Date.UTC(2026, 9, 1);
  return now.getTime() < gate || onlineSurchargeOctober2026Verified.value() === "true";
}

function getOnlinePaymentAvailability(payload: BookingRequestPayload, fareConfig: FareConfig) {
  if (payload.paymentMethod !== "online") {
    return { available: true, surchargeEligible: false, reason: undefined };
  }
  if (payload.onlinePaymentType !== "stripe_card") {
    return {
      available: false,
      surchargeEligible: false,
      reason: "This online payment type has not been approved for website checkout.",
    };
  }
  if (!fareConfig.onlinePaymentSurchargeEnabled) {
    return { available: true, surchargeEligible: false, reason: undefined };
  }
  if (!isOnlineSurchargeRolloutOpen()) {
    return {
      available: false,
      surchargeEligible: false,
      reason: "Online card checkout is temporarily unavailable pending surcharge compliance review.",
    };
  }
  if (!stripeSurchargePaymentMethodConfigurationId.value().trim()) {
    return {
      available: false,
      surchargeEligible: false,
      reason: "Online card checkout is temporarily unavailable.",
    };
  }

  return { available: true, surchargeEligible: true, reason: undefined };
}

async function calculateBookingPricing(payload: BookingRequestPayload) {
  const routeMetrics = await fetchRouteMetrics(payload.pickup, payload.stops, payload.destination);
  const fareConfig = await getFareConfig(payload.websiteId);
  const airportDirection = validateAndDeriveAirport(payload);
  const fareBreakdown = calculateFare(
    routeMetrics.distanceMeters,
    payload,
    fareConfig,
    airportDirection,
  );
  const availability = getOnlinePaymentAvailability(payload, fareConfig);
  const payment = calculateOnlinePaymentAmounts(
    fareBreakdown.finalFareCents,
    availability.surchargeEligible,
    fareConfig.onlinePaymentSurchargeEnabled,
    fareConfig.onlinePaymentSurchargePercent,
  );
  const { pricedForTimestamp: _pricedForTimestamp, ...stableFareBreakdown } = fareBreakdown;
  void _pricedForTimestamp;
  const pricingFingerprint = createHash("sha256")
    .update(
      JSON.stringify({
        pricingVersion: "v4",
        // Binds the quote to one website. Without this, two websites whose fare
        // settings happened to match would produce interchangeable fingerprints,
        // letting a quote from one be redeemed against the other.
        websiteId: payload.websiteId,
        routeDistanceMeters: routeMetrics.distanceMeters,
        pickup: payload.pickup,
        destination: payload.destination,
        stops: payload.stops,
        bookingType: payload.bookingType,
        scheduledAt: payload.scheduledAt,
        isReturn: payload.isReturn,
        returnTrip: payload.returnTrip,
        fixedPrice: payload.fixedPrice,
        paymentMethod: payload.paymentMethod,
        onlinePaymentType: payload.onlinePaymentType,
        vehicle: payload.vehicle,
        passengerCount: payload.passengerCount,
        luggage: payload.luggage,
        bookFullVehicle: payload.bookFullVehicle,
        babySeat: payload.babySeat,
        airportDirection,
        airportTerminalId: payload.airportTerminalId,
        fareConfig,
        fareBreakdown: stableFareBreakdown,
        payment,
      }),
    )
    .digest("hex");

  return {
    routeMetrics,
    fareConfig,
    airportDirection,
    fareBreakdown,
    ...payment,
    pricingFingerprint,
    onlinePaymentAvailable: availability.available,
    onlinePaymentUnavailableReason: availability.reason,
  };
}

function readVeloraFareSettings(data: unknown): VeloraFareConfig {
  const input = asObject(data, "Velora fare settings");
  const fareMultiplier = readNumber(input.fareMultiplier, "Fare multiplier", MIN_FARE_MULTIPLIER, MAX_FARE_MULTIPLIER);
  const eveningSurchargePercent = readNumber(input.eveningSurchargePercent, "Night surcharge", 0, 100);
  const airportPickupToll = readNumber(input.airportPickupToll, "Airport pickup toll", 0, 100);
  if (typeof input.eveningPricingEnabled !== "boolean" || !Number.isInteger(eveningSurchargePercent) ||
      !isValidFareTime(input.eveningStartTime) || !isValidFareTime(input.eveningEndTime) ||
      (input.eveningPricingEnabled && input.eveningStartTime === input.eveningEndTime)) {
    throw new HttpsError("invalid-argument", "Check the night pricing percentage and hours.");
  }
  return {
    fareMultiplier, eveningSurchargePercent, airportPickupToll,
    eveningPricingEnabled: input.eveningPricingEnabled,
    eveningStartTime: input.eveningStartTime,
    eveningEndTime: input.eveningEndTime,
  };
}

function veloraFareSettingsRef() {
  return getDb().collection(VELORA_FARE_COLLECTION).doc(VELORA_FARE_DOCUMENT);
}

export const getVeloraFareSettings = onCall({ region: REGION }, async (request) => {
  await assertAdmin(request.auth?.uid);
  const settings = await veloraFareSettingsRef().get();
  return settings.exists ? readVeloraFareSettings(settings.data()) : DEFAULT_VELORA_FARE;
});

export const updateVeloraFareSettings = onCall({ region: REGION }, async (request) => {
  await assertAdmin(request.auth?.uid);
  const config = readVeloraFareSettings(request.data);
  await veloraFareSettingsRef().set({
    ...config,
    updatedBy: request.auth!.uid,
    updatedAt: FieldValue.serverTimestamp(),
  });
  return config;
});

type VeloraFareTrip = Pick<BookingRequestPayload,
  "pickup" | "destination" | "stops" | "scheduledAt" | "vehicle" | "passengerCount" |
  "babySeat" | "airportDirection" | "airportTerminalId"
>;

function validateVeloraFareTrip(trip: VeloraFareTrip, now: Date) {
  const capacity = Object.hasOwn(VELORA_VEHICLE_CAPACITY, trip.vehicle) ? VELORA_VEHICLE_CAPACITY[trip.vehicle] : 0;
  if (trip.passengerCount > capacity) {
    throw new HttpsError("invalid-argument", "Choose a vehicle with enough seats.");
  }
  const pickupTime = trip.scheduledAt ? parseSydneyDateTimeLocal(trip.scheduledAt) : now;
  if (!pickupTime || pickupTime < now || pickupTime.getTime() > now.getTime() + MAX_BOOKING_WINDOW_MS) {
    throw new HttpsError("invalid-argument", "Choose a future pickup within the next 90 days.");
  }
  return { pickupTime, airportDirection: validateAndDeriveAirport(trip) };
}

async function priceVeloraFareTrip(trip: VeloraFareTrip, timing: ReturnType<typeof validateVeloraFareTrip>) {
  const [route, settings] = await Promise.all([
    fetchRouteMetrics(trip.pickup, trip.stops, trip.destination, true),
    veloraFareSettingsRef().get(),
  ]);
  const config = settings.exists ? readVeloraFareSettings(settings.data()) : DEFAULT_VELORA_FARE;
  const fareBreakdown = calculateVeloraFare({
    distanceKm: route.distanceKm, vehicle: trip.vehicle, passengerCount: trip.passengerCount,
    babySeat: trip.babySeat, airportDirection: timing.airportDirection, airportTerminalId: trip.airportTerminalId,
    minuteOfDay: getSydneyMinuteOfDay(timing.pickupTime), config,
  });
  return { route, fareBreakdown };
}

export const previewVeloraFare = onCall(
  { region: REGION, secrets: [googleMapsServerApiKey] },
  async (request) => {
    const input = asObject(request.data, "fare preview");
    const airportDirection = input.airportDirection ?? null;
    if (airportDirection !== null && airportDirection !== "pickup" && airportDirection !== "dropoff") {
      throw new HttpsError("invalid-argument", "airportDirection is invalid.");
    }
    const trip: VeloraFareTrip = {
      pickup: readLocation(input.pickup, "pickup"),
      destination: readLocation(input.destination, "destination"),
      stops: readStops(input.stops),
      scheduledAt: readBookingType(input.bookingType) === "later" ? readString(input.scheduledAt, "scheduledAt", 80) : null,
      vehicle: readString(input.vehicle, "vehicle", 80),
      passengerCount: readPassengerCount(input.passengerCount),
      babySeat: input.babySeat === true,
      airportDirection,
      airportTerminalId: input.airportTerminalId == null ? null : readString(input.airportTerminalId, "airportTerminalId", 80),
    };
    const { route, fareBreakdown } = await priceVeloraFareTrip(trip, validateVeloraFareTrip(trip, new Date()));
    const { calculatedFareCents, minimumAdjustmentCents, eveningSurchargeCents, airportPickupTollCents } = fareBreakdown;
    return {
      fareCents: fareBreakdown.finalFareCents,
      routeDistanceKm: route.distanceKm,
      routeDurationText: route.durationText,
      fareBreakdown: { calculatedFareCents, minimumAdjustmentCents, eveningSurchargeCents, airportPickupTollCents },
    };
  },
);

export const submitVeloraBooking = onCall(
  { region: REGION, secrets: [googleMapsServerApiKey, ...bookingEmailSecrets] },
  async (request) => {
    const input = asObject(request.data, "booking");
    const requestId = readString(input.requestId, "Request ID", 36);
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(requestId)) {
      throw new HttpsError("invalid-argument", "Invalid booking request ID.");
    }
    const paymentMethod = input.paymentMethod;
    if (paymentMethod !== "pay_to_driver" && paymentMethod !== "pay_card_to_driver" && paymentMethod !== "cabcharge") {
      throw new HttpsError("invalid-argument", "Choose a payment preference.");
    }

    const bookingData = {
      pickup: input.pickup, destination: input.destination, stops: input.stops,
      bookingType: input.bookingType, scheduledAt: input.scheduledAt, vehicle: input.vehicle,
      passengerCount: input.passengerCount, luggage: input.luggage, bookFullVehicle: input.bookFullVehicle,
      babySeat: input.babySeat, airportDirection: input.airportDirection, airportTerminalId: input.airportTerminalId,
      contact: input.contact, notes: input.notes, legalAccepted: input.legalAccepted,
      fixedPrice: true, paymentMethod, websiteId: "velora",
    };
    const fingerprint = bookingRequestFingerprint(bookingData);
    const bookingId = checkoutAttemptKey(`velora:${requestId}`);
    const bookingRef = getDb().collection("bookings").doc(bookingId);
    const attemptRef = getDb().collection("veloraBookingAttempts").doc(bookingId);
    const previous = await attemptRef.get();
    if (previous.exists) {
      if (previous.get("fingerprint") !== fingerprint) {
        throw new HttpsError("failed-precondition", "This request ID belongs to different trip details.");
      }
      return previous.get("receipt");
    }

    const { analyticsSessionId, ...payload } = readBookingPayload(bookingData);
    void analyticsSessionId;
    if (paymentMethod === "cabcharge" && payload.vehicle !== "Premium") {
      throw new HttpsError("invalid-argument", "Cabcharge is available for First Class Sedan bookings.");
    }
    if (!payload.contact.phoneE164 || (payload.contact.email && !isValidContactEmail(payload.contact.email))) {
      throw new HttpsError("invalid-argument", "Check your contact number and email.");
    }
    const createdAt = new Date();
    const timing = validateVeloraFareTrip(payload, createdAt);
    const { airportDirection } = timing;
    if (payload.airportTerminalId && airportDirection === "pickup" && !/^Flight: \S/m.test(payload.notes)) {
      throw new HttpsError("invalid-argument", "Enter your flight number.");
    }

    const { route, fareBreakdown: veloraFareBreakdown } = await priceVeloraFareTrip(payload, timing);
    const cancelToken = createCustomerCancelToken();
    const datePrefix = getDisplayDatePrefix();
    const counterRef = getDb().collection("counters").doc("dailyBookingSequence");
    const result = await getDb().runTransaction(async (transaction) => {
      const attempt = await transaction.get(attemptRef);
      if (attempt.exists) {
        if (attempt.get("fingerprint") !== fingerprint) {
          throw new HttpsError("failed-precondition", "This request ID belongs to different trip details.");
        }
        return { receipt: attempt.get("receipt"), booking: null };
      }
      const counter = await transaction.get(counterRef);
      const sequence = counter.get("dateKey") === datePrefix ? (Number(counter.get("seq")) || 0) + 1 : 1;
      const displayId = `${datePrefix}${String(sequence).padStart(2, "0")}`;
      const receipt = {
        bookingId, displayId, cancelToken, status: "pending" as const,
        paymentStatus: "pay_to_driver" as const, paymentMethod,
        fareCents: veloraFareBreakdown.finalFareCents,
      };
      const booking: BookingRecord = {
        ...payload,
        displayId,
        status: receipt.status,
        paymentStatus: receipt.paymentStatus,
        airportDirection,
        routeDistanceKm: route.distanceKm,
        routeDistanceMeters: route.distanceMeters,
        routeDurationText: route.durationText,
        routeMetricsStatus: "calculated",
        fare: veloraFareBreakdown.finalFareCents / 100,
        amountCents: veloraFareBreakdown.finalFareCents,
        rideFareCents: veloraFareBreakdown.finalFareCents,
        currency: CURRENCY,
        pricingVersion: "v2",
        veloraFareBreakdown,
        customerCancelToken: cancelToken,
      };
      const timestamp = Timestamp.fromDate(createdAt);
      transaction.create(bookingRef, { ...booking, createdAt: timestamp, updatedAt: timestamp });
      transaction.create(attemptRef, { fingerprint, receipt, createdAt: timestamp });
      addInitialOperationalEventsToBatch(transaction, {
        bookingId, paymentMethod, eventAt: createdAt,
        amountCents: booking.amountCents, rideFareCents: booking.amountCents, currency: CURRENCY,
      });
      transaction.set(counterRef, { dateKey: datePrefix, seq: sequence, updatedAt: timestamp });
      transaction.create(getDb().collection("bookingStatuses").doc(bookingId), {
        status: receipt.status, paymentStatus: receipt.paymentStatus, updatedAt: timestamp,
      });
      const phone = getBookingSmsPhone(booking);
      if (phone) {
        const job = buildSmsJob(phone, buildBookingReceivedMessage(booking), "booking_status", null,
          { id: bookingId, displayId }, { bookingStatus: "pending" });
        transaction.create(getDb().collection("smsJobs").doc(`booking-status-${bookingId}-pending`),
          { ...job, createdAt: timestamp, updatedAt: timestamp });
      }
      return { receipt, booking };
    });

    if (result.booking) {
      await Promise.allSettled([
        tryNotifyBookingRecipients(bookingId, result.booking),
        trySendCustomerBookingEmail(bookingId, result.booking),
      ]);
    }
    return result.receipt;
  },
);

export const previewBookingPayment = onCall(
  { region: REGION, secrets: [googleMapsServerApiKey] },
  async (request) => {
    const payload = readBookingPayload(request.data);
    if (payload.websiteId === "velora") throw new HttpsError("failed-precondition", "Velora accepts booking requests through its booking form.");
    const pricing = await calculateBookingPricing(payload);

    return {
      estimateLowerCents: pricing.fareBreakdown.estimateLowerCents,
      estimateUpperCents: pricing.fareBreakdown.estimateUpperCents,
      estimateVersion: pricing.fareBreakdown.estimateVersion,
      rideFareCents: pricing.rideFareCents,
      onlinePaymentSurchargePercent: pricing.onlinePaymentSurchargePercent,
      onlinePaymentSurchargeCents: pricing.onlinePaymentSurchargeCents,
      paymentTotalCents: pricing.paymentTotalCents,
      routeDistanceMeters: pricing.routeMetrics.distanceMeters,
      routeDistanceKm: pricing.routeMetrics.distanceKm,
      routeDurationText: pricing.routeMetrics.durationText,
      pricingVersion: "v4" as const,
      pricingFingerprint: pricing.pricingFingerprint,
      onlinePaymentAvailable: pricing.onlinePaymentAvailable,
      onlinePaymentUnavailableReason: pricing.onlinePaymentUnavailableReason,
      fareBreakdown: pricing.fareBreakdown,
    };
  },
);

export const updateFareSettings = onCall(
  {
    region: REGION,
  },
  async (request) => {
    await assertAdmin(request.auth?.uid);
    // Absent websiteId means an older admin build, which only ever edited
    // Northern. Each website owns a separate document, so a save can only ever
    // touch the website it names.
    const websiteId = readWebsiteId(asObject(request.data, "fare settings").websiteId);
    if (websiteId === "velora") throw new HttpsError("invalid-argument", "Use Velora fare settings.");
    const fareConfig = readFareConfigUpdate(request.data);

    await getDb()
      .collection(FARE_CONFIG_COLLECTION)
      .doc(getFareDocumentId(websiteId))
      .set(
        {
          ...fareConfig,
          updatedAt: FieldValue.serverTimestamp(),
          updatedBy: request.auth!.uid,
        },
        { merge: true },
      );

    logger.info("Fare settings updated", {
      adminUid: request.auth!.uid,
      websiteId,
      ...fareConfig,
    });

    // The websiteId is echoed so the admin UI can prove the save landed on the
    // website still selected on screen before it reports success.
    return { ...fareConfig, websiteId };
  },
);

/**
 * Validates a public contact enquiry.
 *
 * Everything a customer can influence is bounded here. Fields that decide how the
 * enquiry is handled — createdAt, read, resolved, handledByUid — are NOT read
 * from the request at all; they are set by the server below, so a caller cannot
 * pre-mark its own message read or backdate it.
 */
function readContactMessage(data: unknown): ContactMessageInput {
  const input = asObject(data, "message");
  const websiteId = readWebsiteId(input.websiteId);
  const name = readString(input.name, "name", MAX_MESSAGE_NAME_LENGTH);
  const body = readString(input.body, "body", MAX_MESSAGE_BODY_LENGTH);
  const subject = readString(input.subject ?? "", "subject", MAX_MESSAGE_SUBJECT_LENGTH, {
    required: false,
  });

  const submittedEmail = readString(input.email ?? "", "email", MAX_MESSAGE_EMAIL_LENGTH, {
    required: false,
  });

  if (submittedEmail && !isValidContactEmail(submittedEmail)) {
    throw new HttpsError("invalid-argument", "Enter a valid email address.");
  }

  const submittedPhone = readString(input.phone ?? "", "phone", MAX_MESSAGE_PHONE_LENGTH, {
    required: false,
  });
  const parsedPhone = submittedPhone ? parsePhoneNumberFromString(submittedPhone, "AU") : null;

  if (submittedPhone && !parsedPhone?.isValid()) {
    throw new HttpsError("invalid-argument", "Enter a valid phone number.");
  }

  const email = submittedEmail || null;
  const phone = parsedPhone?.isValid() ? parsedPhone.formatNational() : null;

  if (!hasUsableReplyChannel(email, phone)) {
    throw new HttpsError("invalid-argument", "Enter an email address or a phone number.");
  }

  return {
    websiteId,
    name,
    email,
    phone,
    phoneE164: parsedPhone?.isValid() ? parsedPhone.number : null,
    subject,
    body,
    sourcePage: normalizeSourcePage(input.sourcePage),
  };
}

/**
 * Caps enquiries per IP per hour. Mirrors the manual-SMS limiter, including the
 * transaction, so two concurrent submissions cannot both pass the check.
 */
async function assertContactMessageRateLimit(ip: string) {
  const rateRef = getDb()
    .collection(CONTACT_RATE_LIMIT_COLLECTION)
    .doc(buildContactRateLimitKey(ip));

  await getDb().runTransaction(async (transaction) => {
    const snapshot = await transaction.get(rateRef);
    const count = snapshot.exists ? Number(snapshot.get("count") ?? 0) : 0;

    if (count >= CONTACT_MESSAGES_PER_IP_PER_HOUR) {
      throw new HttpsError(
        "resource-exhausted",
        "Too many messages sent from this connection. Please try again later, or call us.",
      );
    }

    transaction.set(
      rateRef,
      { count: count + 1, updatedAt: FieldValue.serverTimestamp() },
      { merge: true },
    );
  });
}

/**
 * Public contact-form endpoint for the shared websites.
 *
 * Unauthenticated by design, like createBookingCheckout. The websiteId only tags
 * the enquiry with its origin; it grants nothing.
 */
export const submitContactMessage = onCall(
  {
    region: REGION,
    cors: CONTACT_MESSAGE_ORIGINS,
    enforceAppCheck: messagesRequireAppCheck,
  },
  async (request) => {
    const message = readContactMessage(request.data);
    await assertContactMessageRateLimit(request.rawRequest.ip ?? "unknown");

    const messageRef = getDb().collection(MESSAGES_COLLECTION).doc();

    await messageRef.set({
      ...message,
      // Server-owned state. Never read from the request.
      read: false,
      resolved: false,
      readAt: null,
      resolvedAt: null,
      handledByUid: null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    logger.info("Contact message received", {
      messageId: messageRef.id,
      websiteId: message.websiteId,
    });

    // Returned only once the write has committed, so the website can show a
    // confirmation that actually means the enquiry is stored.
    return { messageId: messageRef.id };
  },
);

/** Admin-only read/resolved toggles for the shared inbox. */
export const updateMessageState = onCall({ region: REGION }, async (request) => {
  await assertAdmin(request.auth?.uid);

  const input = asObject(request.data, "message state");
  const messageId = readString(input.messageId, "messageId", 120);
  const uid = request.auth!.uid;

  const updates: Record<string, unknown> = { updatedAt: FieldValue.serverTimestamp() };

  if (input.read !== undefined) {
    if (typeof input.read !== "boolean") {
      throw new HttpsError("invalid-argument", "read must be true or false.");
    }
    updates.read = input.read;
    updates.readAt = input.read ? FieldValue.serverTimestamp() : null;
  }

  if (input.resolved !== undefined) {
    if (typeof input.resolved !== "boolean") {
      throw new HttpsError("invalid-argument", "resolved must be true or false.");
    }
    updates.resolved = input.resolved;
    updates.resolvedAt = input.resolved ? FieldValue.serverTimestamp() : null;
    updates.handledByUid = input.resolved ? uid : null;
  }

  if (Object.keys(updates).length === 1) {
    throw new HttpsError("invalid-argument", "Nothing to update.");
  }

  const messageRef = getDb().collection(MESSAGES_COLLECTION).doc(messageId);

  if (!(await messageRef.get()).exists) {
    throw new HttpsError("not-found", "Message not found.");
  }

  await messageRef.update(updates);

  // Return plain values only: `updates` holds Firestore sentinels, which cannot
  // be serialized back to the caller.
  return {
    messageId,
    ...(typeof updates.read === "boolean" ? { read: updates.read } : {}),
    ...(typeof updates.resolved === "boolean" ? { resolved: updates.resolved } : {}),
  };
});

export const verifyPurchaseConversion = onCall(
  {
    region: REGION,
    secrets: [stripeSecretKey],
  },
  async (request) => {
    const bookingId = readString(request.data?.bookingId, "bookingId", 200);
    const checkoutSessionId = readString(
      request.data?.checkoutSessionId,
      "checkoutSessionId",
      255,
    );

    const bookingSnapshot = await getDb().collection("bookings").doc(bookingId).get();
    if (
      !bookingSnapshot.exists ||
      bookingSnapshot.get("paymentMethod") !== "online" ||
      bookingSnapshot.get("stripeCheckoutSessionId") !== checkoutSessionId
    ) {
      return { verified: false };
    }

    const session = (await getStripeClient().checkout.sessions.retrieve(checkoutSessionId, {
      expand: ["payment_intent"],
    })) as unknown as StripeCheckoutSession;
    const paymentIntent =
      session.payment_intent && typeof session.payment_intent !== "string"
        ? session.payment_intent
        : null;
    const verified =
      session.status === "complete" &&
      session.metadata?.bookingId === bookingId &&
      paymentIntent !== null &&
      (paymentIntent.status === "requires_capture" || paymentIntent.status === "succeeded");

    return { verified };
  },
);

export const createBookingCheckout = onCall(
  {
    region: REGION,
    secrets: [googleMapsServerApiKey, stripeSecretKey, ...bookingEmailSecrets],
  },
  async (request) => {
    const rawInput = asObject(request.data, "booking");
    const rawAttemptId = readString(rawInput.checkoutAttemptId, "checkoutAttemptId", 80);
    const rawWebsiteId = readWebsiteId(rawInput.websiteId);
    if (rawWebsiteId === "velora") throw new HttpsError("failed-precondition", "Velora accepts booking requests through its booking form.");
    const requestFingerprint = bookingRequestFingerprint(rawInput);
    const attemptRef = getDb().collection("checkoutAttempts").doc(checkoutAttemptKey(rawAttemptId));
    try {
      // Reconcile a lost response before schedule validation or repricing. Bind
      // this replay to the complete original request, not just its price.
      const existingAttempt = await attemptRef.get();
      if (existingAttempt.get("requestFingerprint")) {
        if (existingAttempt.get("requestFingerprint") !== requestFingerprint || existingAttempt.get("websiteId") !== rawWebsiteId) {
          throw new HttpsError("failed-precondition", "This request ID belongs to different booking details.");
        }
        if (existingAttempt.get("completedResponse")) return existingAttempt.get("completedResponse");
        if (existingAttempt.get("state") === "rejected") {
          throw new HttpsError("failed-precondition", "Review the booking details before submitting again.", { bookingNotCreated: true });
        }
      }
      const payload = readBookingPayload(request.data);
      const { analyticsSessionId, ...bookingPayload } = payload;
      const pricing = await calculateBookingPricing(payload);
      const {
        routeMetrics,
        airportDirection,
        fareBreakdown,
        rideFareCents,
        onlinePaymentSurchargePercent,
        onlinePaymentSurchargeCents,
        paymentTotalCents,
        pricingFingerprint,
      } = pricing;
      if (
        payload.acknowledgedPricingFingerprint !== pricingFingerprint ||
        payload.acknowledgedPaymentTotalCents !== paymentTotalCents
      ) {
        throw new HttpsError(
          "failed-precondition",
          "Pricing changed. Review and confirm the refreshed amount before booking.",
          {
            pricingChanged: true,
            pricingFingerprint,
            paymentTotalCents,
            rideFareCents,
            onlinePaymentSurchargePercent,
            onlinePaymentSurchargeCents,
            estimateLowerCents: fareBreakdown.estimateLowerCents,
            estimateUpperCents: fareBreakdown.estimateUpperCents,
          },
        );
      }
      if (!payload.checkoutAttemptId) {
        throw new HttpsError("invalid-argument", "checkoutAttemptId is required.");
      }
      if (payload.paymentMethod === "online" && !pricing.onlinePaymentAvailable) {
        throw new HttpsError(
          "failed-precondition",
          pricing.onlinePaymentUnavailableReason ?? "Online card checkout is unavailable.",
        );
      }
      const reservation = await reserveCheckoutAttempt(payload.checkoutAttemptId, pricingFingerprint, requestFingerprint, payload.websiteId);
      if (reservation.completedResponse) return reservation.completedResponse;
      const bookingRef = getDb().collection("bookings").doc(reservation.bookingId);
      const displayId = reservation.displayId;
      const fare = rideFareCents / 100;
      const amountCents = paymentTotalCents;
      const customerCancelToken = reservation.customerCancelToken;
      const paymentStatus: BookingPaymentStatus =
        payload.paymentMethod === "online" ? "checkout_created" : "pay_to_driver";
      const status: BookingStatus = payload.paymentMethod === "online" ? "payment_pending" : "pending";
      let checkoutUrl: string | undefined;
      let stripeCheckoutSessionId: string | null = null;
      let stripePaymentIntentId: string | null = null;
      let paymentStartedAt: Date | undefined;
      const passengerPreference = payload.bookFullVehicle
        ? "Full vehicle"
        : `${payload.passengerCount} passenger${payload.passengerCount === 1 ? "" : "s"}`;
      const luggagePreference =
        payload.luggage > 0
          ? `${payload.luggage} bag${payload.luggage === 1 ? "" : "s"}`
          : null;
      const servicePreferences = [
        passengerPreference,
        luggagePreference,
        payload.babySeat ? "Baby seat" : null,
      ]
        .filter(Boolean)
        .join(", ");
      const outboundRouteLabels = [
        payload.pickup.label,
        ...payload.stops.map((stop) => stop.label),
        payload.destination.label,
      ].join(" → ");
      const fullRouteLabels = payload.returnTrip
        ? `${outboundRouteLabels}; return: ${payload.returnTrip.pickup.label} → ${payload.returnTrip.destination.label}`
        : outboundRouteLabels;
      // Stripe caps product descriptions, so summarize long multi-stop routes.
      const routeSummary =
        fullRouteLabels.length <= 800
          ? fullRouteLabels
          : `${payload.pickup.label} → +${payload.stops.length} stops → ${payload.destination.label}${payload.isReturn ? "; return trip" : ""}`;

      if (payload.paymentMethod === "online") {
        const stripe = getStripeClient();
        const session = await stripe.checkout.sessions
          .create(
            {
              mode: "payment",
              success_url: getReturnUrl(bookingRef.id, payload.websiteId),
              cancel_url: getCancelUrl(bookingRef.id, payload.websiteId),
              line_items: [
                {
                  quantity: 1,
                  price_data: {
                    currency: CURRENCY.toLowerCase(),
                    unit_amount: rideFareCents,
                    product_data: {
                      name: `${payload.vehicle} ${payload.isReturn ? "return trip" : "ride"}`,
                      description: `${routeSummary} - ${servicePreferences}`,
                    },
                  },
                },
                ...(onlinePaymentSurchargeCents > 0
                  ? [
                      {
                        quantity: 1,
                        price_data: {
                          currency: CURRENCY.toLowerCase(),
                          unit_amount: onlinePaymentSurchargeCents,
                          product_data: {
                            name: `Online card surcharge (${onlinePaymentSurchargePercent}%)`,
                          },
                        },
                      },
                    ]
                  : []),
              ],
              metadata: {
                bookingId: bookingRef.id,
                checkoutAttemptId: payload.checkoutAttemptId,
                websiteId: payload.websiteId,
                rideFareCents: String(rideFareCents),
                onlinePaymentSurchargeCents: String(onlinePaymentSurchargeCents),
              },
              payment_intent_data: {
                capture_method: "manual",
                metadata: {
                  bookingId: bookingRef.id,
                  checkoutAttemptId: payload.checkoutAttemptId,
                  websiteId: payload.websiteId,
                  rideFareCents: String(rideFareCents),
                  onlinePaymentSurchargeCents: String(onlinePaymentSurchargeCents),
                },
              },
              ...(stripeSurchargePaymentMethodConfigurationId.value().trim()
                ? {
                    payment_method_configuration:
                      stripeSurchargePaymentMethodConfigurationId.value().trim(),
                  }
                : {}),
            },
            {
              idempotencyKey: `booking-checkout-${payload.checkoutAttemptId}`,
            },
          )
          .catch((error: unknown) => {
            const stripeFailure =
              error && typeof error === "object"
                ? {
                    type: "type" in error && typeof error.type === "string" ? error.type : undefined,
                    code: "code" in error && typeof error.code === "string" ? error.code : undefined,
                    statusCode:
                      "statusCode" in error && typeof error.statusCode === "number"
                        ? error.statusCode
                        : undefined,
                  }
                : {};
            logger.error("Stripe checkout session creation failed", stripeFailure);
            throw new HttpsError(
              "unavailable",
              "Online payment is temporarily unavailable. Choose Pay to driver or try again later.",
            );
          });

        if (!session.url) {
          throw new HttpsError("internal", "Stripe did not return a checkout URL.");
        }

        checkoutUrl = session.url;
        stripeCheckoutSessionId = session.id;
        stripePaymentIntentId = getPaymentIntentId(session.payment_intent);
        paymentStartedAt =
          typeof session.created === "number" ? new Date(session.created * 1000) : new Date();
      }

      const bookingCreatedAt = new Date();
      const bookingRecord: BookingRecord = {
        ...bookingPayload,
        ...(payload.submissionFlow === "quick" ? { contactDetailsSaved: Boolean(payload.contact.phoneE164) } : {}),
        status,
        paymentStatus,
        fare,
        currency: CURRENCY,
        routeDistanceKm: routeMetrics.distanceKm,
        routeDistanceMeters: routeMetrics.distanceMeters,
        routeDurationText: routeMetrics.durationText,
        pricingVersion: "v4",
        airportDirection,
        fareBreakdown,
        displayId,
        stripeCheckoutSessionId,
        stripePaymentIntentId,
        customerCancelToken,
        amountCents,
        rideFareCents,
        estimateLowerCents: fareBreakdown.estimateLowerCents,
        estimateUpperCents: fareBreakdown.estimateUpperCents,
        estimateVersion: fareBreakdown.estimateVersion,
        onlinePaymentSurchargePercent,
        onlinePaymentSurchargeCents,
        paymentTotalCents,
        pricingFingerprint,
        checkoutAttemptId: payload.checkoutAttemptId,
      };
      // Return trips become two dispatch jobs. A card booking is split only once
      // its payment is authorized (handleCheckoutSessionCompleted), so an abandoned
      // checkout never leaves a stray return job.
      const returnJob =
        payload.paymentMethod === "online"
          ? null
          : planReturnJob(bookingRef.id, bookingRecord, rideFareCents, status, paymentStatus);
      if (returnJob) {
        Object.assign(bookingRecord, returnJob.outboundFields);
      }
      // An online booking stays silent until Stripe authorizes it; see
      // handleCheckoutSessionCompleted, which sends these same notifications.
      const isOnlineBooking = payload.paymentMethod === "online";
      const bookingSmsPhone = isOnlineBooking ? null : getBookingSmsPhone(bookingRecord);
      const bookingSmsJob = bookingSmsPhone
        ? buildSmsJob(
            bookingSmsPhone,
            buildBookingReceivedMessage(bookingRecord),
            "booking_status",
            null,
            { id: bookingRef.id, displayId },
            { bookingStatus: "pending" },
          )
        : null;
      const bookingSmsRef = bookingSmsJob
        ? getDb().collection("smsJobs").doc(`booking-status-${bookingRef.id}-pending`)
        : null;
      const completedResponse = {
        bookingId: bookingRef.id,
        displayId,
        ...(payload.submissionFlow === "quick" ? { submissionFlow: "quick" as const, contactDetailsSaved: bookingRecord.contactDetailsSaved === true } : {}),
        ...(checkoutUrl ? { checkoutUrl } : {}),
        status,
        paymentStatus,
        paymentMethod: payload.paymentMethod,
        fare,
        currency: CURRENCY,
        routeDistanceMeters: routeMetrics.distanceMeters,
        routeDistanceKm: routeMetrics.distanceKm,
        routeDurationText: routeMetrics.durationText,
        fareBreakdown,
        rideFareCents,
        estimateLowerCents: fareBreakdown.estimateLowerCents,
        estimateUpperCents: fareBreakdown.estimateUpperCents,
        onlinePaymentSurchargePercent,
        onlinePaymentSurchargeCents,
        paymentTotalCents,
        cancelToken: customerCancelToken,
      };
      const commit = await getDb().runTransaction(async (batch) => {
        const currentAttempt = await batch.get(reservation.attemptRef);
        const previousResponse = currentAttempt.get("completedResponse") as typeof completedResponse | undefined;
        if (previousResponse) return { created: false, response: previousResponse, requestOperationalEventId: "" };

        batch.set(bookingRef, {
          ...bookingRecord,
          createdAt: Timestamp.fromDate(bookingCreatedAt),
          updatedAt: Timestamp.fromDate(bookingCreatedAt),
        });
        batch.set(getDb().collection("bookingStatuses").doc(bookingRef.id), {
          status,
          paymentStatus,
          paymentMethod: payload.paymentMethod,
          websiteId: payload.websiteId,
          displayId,
          updatedAt: FieldValue.serverTimestamp(),
        });
        if (returnJob) {
          batch.set(getDb().collection("bookings").doc(returnJob.returnJobId), {
            ...returnJob.returnRecord,
            createdAt: Timestamp.fromDate(bookingCreatedAt),
            updatedAt: Timestamp.fromDate(bookingCreatedAt),
          });
          batch.set(
            getDb().collection("bookingStatuses").doc(returnJob.returnJobId),
            returnJobPublicStatus(returnJob),
          );
        }
        if (bookingSmsRef && bookingSmsJob) {
          batch.set(bookingSmsRef, {
            ...bookingSmsJob,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        } else if (payload.submissionFlow !== "quick" && !isOnlineBooking) {
          logger.warn("Booking confirmation SMS skipped because the contact number is invalid", {
            bookingId: bookingRef.id,
            displayId,
          });
        }

        const requestOperationalEventId = addInitialOperationalEventsToBatch(batch, {
          bookingId: bookingRef.id,
          paymentMethod: payload.paymentMethod,
          eventAt: bookingCreatedAt,
          paymentEventAt: paymentStartedAt ?? bookingCreatedAt,
          analyticsSessionId,
          amountCents,
          rideFareCents,
          surchargeCents: onlinePaymentSurchargeCents,
          paymentTotalCents,
          currency: CURRENCY,
        });

        batch.set(reservation.attemptRef, {
          state: "completed",
          completedResponse,
          updatedAt: FieldValue.serverTimestamp(),
        }, { merge: true });
        return { created: true, response: completedResponse, requestOperationalEventId };
      });
      // Concurrent retries must neither overwrite an accepted booking nor repeat
      // its operational events, SMS jobs, or creation emails.
      if (!commit.created) return commit.response;
      if (analyticsSessionId) {
        await reconcileAttribution(commit.requestOperationalEventId).catch((error) => {
          logger.warn("Initial booking attribution remains pending", {
            bookingId: bookingRef.id,
            error: serializeStripeError(error),
          });
        });
      }
      if (!isOnlineBooking) {
        await tryNotifyBookingRecipients(bookingRef.id, bookingRecord);
        await trySendCustomerBookingEmail(bookingRef.id, bookingRecord);
      }

      logger.info("Booking request created", {
        bookingId: bookingRef.id,
        paymentMethod: payload.paymentMethod,
        sessionId: stripeCheckoutSessionId,
        amountCents,
      });

      return completedResponse;
    } catch (error) {
      if (error instanceof HttpsError && ["invalid-argument", "failed-precondition"].includes(error.code)) {
        // A terminal failure can allow editing only when no invocation has
        // reserved this attempt. Mark it rejected atomically, preventing a
        // slower concurrent invocation from creating it after that decision.
        const bookingNotCreated = await getDb().runTransaction(async (transaction) => {
          const attempt = await transaction.get(attemptRef);
          if (attempt.exists) {
            return attempt.get("state") === "rejected" && attempt.get("requestFingerprint") === requestFingerprint;
          }
          transaction.create(attemptRef, {
            state: "rejected", requestFingerprint, websiteId: rawWebsiteId,
            createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
          });
          return true;
        });
        throw new HttpsError(error.code, error.message, {
          ...(error.details && typeof error.details === "object" ? error.details : {}),
          bookingNotCreated,
        });
      }
      throw error;
    }
  },
);

export const retryBookingCheckout = onCall(
  { region: REGION, secrets: [stripeSecretKey] },
  async (request) => {
    const bookingId = readString(request.data?.bookingId, "bookingId", 200);
    const cancelToken = readString(request.data?.cancelToken, "cancelToken", 200);
    const requestId = readString(request.data?.requestId, "requestId", 100);
    const bookingRef = getDb().collection("bookings").doc(bookingId);
    const initialSnapshot = await bookingRef.get();
    if (!initialSnapshot.exists) throw new HttpsError("not-found", "Booking not found.");
    const initialBooking = initialSnapshot.data() as BookingRecord;
    if (!secureTokenMatches(initialBooking.customerCancelToken, cancelToken)) {
      throw new HttpsError("permission-denied", "This checkout cannot be retried from this device.");
    }
    if (initialBooking.paymentMethod !== "online" || initialBooking.status !== "payment_pending") {
      throw new HttpsError("failed-precondition", "This booking is not awaiting online payment.");
    }
    if (
      (initialBooking.onlinePaymentSurchargeCents ?? 0) > 0 &&
      (!stripeSurchargePaymentMethodConfigurationId.value().trim() ||
        !isOnlineSurchargeRolloutOpen())
    ) {
      throw new HttpsError("failed-precondition", "Online card checkout is temporarily unavailable.");
    }

    const stripe = getStripeClient();
    if (initialBooking.stripeCheckoutSessionId) {
      const existing = await stripe.checkout.sessions.retrieve(
        initialBooking.stripeCheckoutSessionId,
      );
      if (existing.status === "open" && existing.url) {
        return {
          bookingId,
          displayId: initialBooking.displayId,
          checkoutUrl: existing.url,
          status: initialBooking.status,
          paymentStatus: initialBooking.paymentStatus,
          paymentMethod: initialBooking.paymentMethod,
          fare: initialBooking.fare,
          currency: initialBooking.currency,
          routeDistanceMeters: initialBooking.routeDistanceMeters,
          routeDistanceKm: initialBooking.routeDistanceKm,
          routeDurationText: initialBooking.routeDurationText,
          fareBreakdown: initialBooking.fareBreakdown,
          rideFareCents: initialBooking.rideFareCents,
          estimateLowerCents: initialBooking.estimateLowerCents,
          estimateUpperCents: initialBooking.estimateUpperCents,
          onlinePaymentSurchargePercent: initialBooking.onlinePaymentSurchargePercent,
          onlinePaymentSurchargeCents: initialBooking.onlinePaymentSurchargeCents,
          paymentTotalCents: initialBooking.paymentTotalCents,
          cancelToken,
        };
      }
    }

    const retryRef = bookingRef.collection("checkoutRetries").doc(
      createHash("sha256").update(requestId).digest("hex"),
    );
    const reservation = await getDb().runTransaction(async (transaction) => {
      const bookingSnapshot = await transaction.get(bookingRef);
      const retrySnapshot = await transaction.get(retryRef);
      if (!bookingSnapshot.exists) throw new HttpsError("not-found", "Booking not found.");
      if (retrySnapshot.exists) {
        return {
          attemptNumber: retrySnapshot.get("attemptNumber") as number,
          checkoutUrl: retrySnapshot.get("checkoutUrl") as string | undefined,
        };
      }
      const attemptNumber = Number(bookingSnapshot.get("checkoutReplacementCount") ?? 0) + 1;
      transaction.create(retryRef, {
        requestId,
        attemptNumber,
        state: "reserved",
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      transaction.update(bookingRef, {
        checkoutReplacementCount: attemptNumber,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { attemptNumber, checkoutUrl: undefined };
    });
    if (reservation.checkoutUrl) {
      return { ...initialBooking, bookingId, checkoutUrl: reservation.checkoutUrl, cancelToken };
    }

    const rideFareCents = initialBooking.rideFareCents ?? initialBooking.fareBreakdown?.finalFareCents;
    const surchargeCents = initialBooking.onlinePaymentSurchargeCents ?? 0;
    if (typeof rideFareCents !== "number" || typeof initialBooking.paymentTotalCents !== "number") {
      throw new HttpsError("failed-precondition", "The locked payment snapshot is incomplete.");
    }
    const session = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        success_url: getReturnUrl(bookingId, resolveStoredWebsiteId(initialBooking.websiteId)),
        cancel_url: getCancelUrl(bookingId, resolveStoredWebsiteId(initialBooking.websiteId)),
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: CURRENCY.toLowerCase(),
              unit_amount: rideFareCents,
              product_data: { name: `${initialBooking.vehicle} ride` },
            },
          },
          ...(surchargeCents > 0
            ? [{
                quantity: 1,
                price_data: {
                  currency: CURRENCY.toLowerCase(),
                  unit_amount: surchargeCents,
                  product_data: {
                    name: `Online card surcharge (${initialBooking.onlinePaymentSurchargePercent ?? 0}%)`,
                  },
                },
              }]
            : []),
        ],
        metadata: { bookingId, checkoutAttemptId: initialBooking.checkoutAttemptId ?? requestId },
        payment_intent_data: {
          capture_method: "manual",
          metadata: { bookingId, checkoutAttemptId: initialBooking.checkoutAttemptId ?? requestId },
        },
        ...(stripeSurchargePaymentMethodConfigurationId.value().trim()
          ? { payment_method_configuration: stripeSurchargePaymentMethodConfigurationId.value().trim() }
          : {}),
      },
      {
        idempotencyKey: `booking-checkout-${
          initialBooking.checkoutAttemptId ?? bookingId
        }-replacement-${reservation.attemptNumber}`,
      },
    );
    if (!session.url) throw new HttpsError("internal", "Stripe did not return a checkout URL.");
    const batch = getDb().batch();
    batch.update(bookingRef, {
      paymentStatus: "checkout_created",
      stripeCheckoutSessionId: session.id,
      stripePaymentIntentId: getPaymentIntentId(session.payment_intent),
      checkoutExpiredAt: null,
      paymentFailedAt: null,
      updatedAt: FieldValue.serverTimestamp(),
    });
    batch.set(
      getDb().collection("bookingStatuses").doc(bookingId),
      { status: "payment_pending", paymentStatus: "checkout_created", paymentMethod: "online", updatedAt: FieldValue.serverTimestamp() },
      { merge: true },
    );
    batch.set(retryRef, { state: "completed", stripeCheckoutSessionId: session.id, checkoutUrl: session.url, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    await batch.commit();

    return {
      bookingId,
      displayId: initialBooking.displayId,
      checkoutUrl: session.url,
      status: "payment_pending" as const,
      paymentStatus: "checkout_created" as const,
      paymentMethod: "online" as const,
      fare: initialBooking.fare,
      currency: initialBooking.currency,
      routeDistanceMeters: initialBooking.routeDistanceMeters,
      routeDistanceKm: initialBooking.routeDistanceKm,
      routeDurationText: initialBooking.routeDurationText,
      fareBreakdown: initialBooking.fareBreakdown,
      rideFareCents,
      estimateLowerCents: initialBooking.estimateLowerCents,
      estimateUpperCents: initialBooking.estimateUpperCents,
      onlinePaymentSurchargePercent: initialBooking.onlinePaymentSurchargePercent,
      onlinePaymentSurchargeCents: surchargeCents,
      paymentTotalCents: initialBooking.paymentTotalCents,
      cancelToken,
    };
  },
);

export const refundBookingPayment = onCall(
  { region: REGION, secrets: [stripeSecretKey] },
  async (request) => {
    await assertAdmin(request.auth?.uid);
    const input = asObject(request.data, "refund adjustment");
    const payload: RefundBookingPaymentPayload = {
      bookingId: readString(input.bookingId, "bookingId", 200),
      rideFareRefundCents: readNumber(input.rideFareRefundCents, "rideFareRefundCents", 0, 10_000_000),
      fullRefund: input.fullRefund === true,
      requestId: readString(input.requestId, "requestId", 100),
      sendSms: input.sendSms === true,
      sendEmail: input.sendEmail === true,
    };
    if (!Number.isInteger(payload.rideFareRefundCents)) {
      throw new HttpsError("invalid-argument", "rideFareRefundCents must be whole cents.");
    }

    const bookingRef = getDb().collection("bookings").doc(payload.bookingId);
    const adjustmentRef = bookingRef.collection("paymentAdjustments").doc(payload.requestId);
    const allocation = await getDb().runTransaction(async (transaction) => {
      const bookingSnapshot = await transaction.get(bookingRef);
      const adjustmentSnapshot = await transaction.get(adjustmentRef);
      if (!bookingSnapshot.exists) throw new HttpsError("not-found", "Booking not found.");
      if (adjustmentSnapshot.exists) {
        return adjustmentSnapshot.data() as {
          rideFareRefundCents: number;
          surchargeRefundCents: number;
          grossRefundCents: number;
          stripePaymentIntentId: string;
        };
      }

      const booking = bookingSnapshot.data() as BookingRecord;
      if (booking.paymentStatus !== "captured" || !booking.stripePaymentIntentId) {
        throw new HttpsError("failed-precondition", "Only captured online payments can be refunded.");
      }
      const originalRideFareCents = booking.rideFareCents ?? booking.fareBreakdown?.finalFareCents;
      const originalSurchargeCents = booking.onlinePaymentSurchargeCents ?? 0;
      if (typeof originalRideFareCents !== "number") {
        throw new HttpsError("failed-precondition", "This booking has no itemized pricing snapshot.");
      }
      const previousRideRefundCents = Number(bookingSnapshot.get("rideFareRefundedCents") ?? 0);
      const previousSurchargeRefundCents = Number(
        bookingSnapshot.get("onlinePaymentSurchargeRefundedCents") ?? 0,
      );
      let refundAllocation;
      try {
        refundAllocation = calculateCumulativeRefundAllocation({
          originalRideFareCents,
          originalSurchargeCents,
          surchargePercent: booking.onlinePaymentSurchargePercent ?? 0,
          previousRideFareRefundCents: previousRideRefundCents,
          previousSurchargeRefundCents,
          requestedRideFareRefundCents: payload.rideFareRefundCents,
          fullRefund: payload.fullRefund,
        });
      } catch (error) {
        if (error instanceof RangeError) {
          throw new HttpsError("invalid-argument", error.message);
        }
        throw error;
      }
      const result = {
        rideFareRefundCents: refundAllocation.rideFareRefundCents,
        surchargeRefundCents: refundAllocation.surchargeRefundCents,
        grossRefundCents: refundAllocation.grossRefundCents,
        stripePaymentIntentId: booking.stripePaymentIntentId,
      };

      transaction.create(adjustmentRef, {
        ...result,
        requestId: payload.requestId,
        status: "pending",
        createdByUid: request.auth!.uid,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      transaction.update(bookingRef, {
        rideFareRefundedCents: refundAllocation.cumulativeRideFareRefundCents,
        onlinePaymentSurchargeRefundedCents:
          refundAllocation.cumulativeSurchargeRefundCents,
        grossRefundedCents: FieldValue.increment(refundAllocation.grossRefundCents),
        remainingRideFareCents: refundAllocation.remainingRideFareCents,
        remainingOnlinePaymentSurchargeCents: refundAllocation.remainingSurchargeCents,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return result;
    });

    try {
      const refund = await getStripeClient().refunds.create(
        {
          payment_intent: allocation.stripePaymentIntentId,
          amount: allocation.grossRefundCents,
          metadata: {
            bookingId: payload.bookingId,
            adminRequestId: payload.requestId,
            rideFareRefundCents: String(allocation.rideFareRefundCents),
            surchargeRefundCents: String(allocation.surchargeRefundCents),
            // Read by handleRefund, which messages once Stripe confirms the refund.
            notifySms: String(payload.sendSms),
            notifyEmail: String(payload.sendEmail),
          },
        },
        { idempotencyKey: `booking-refund-${payload.bookingId}-${payload.requestId}` },
      );
      await adjustmentRef.set(
        { stripeRefundId: refund.id, status: refund.status ?? "pending", updatedAt: FieldValue.serverTimestamp() },
        { merge: true },
      );
      return { ...allocation, stripeRefundId: refund.id, status: refund.status ?? "pending" };
    } catch (error) {
      await adjustmentRef.set(
        { status: "retry_required", error: serializeStripeError(error), updatedAt: FieldValue.serverTimestamp() },
        { merge: true },
      );
      throw new HttpsError("internal", "Stripe refund could not be created. Retry this same request.");
    }
  },
);

export const cancelBooking = onCall(
  {
    region: REGION,
    secrets: [stripeSecretKey, ...bookingEmailSecrets],
  },
  async (request) => {
    const { bookingId, cancelToken } = readCancelBookingPayload(request.data);
    const bookingRef = getDb().collection("bookings").doc(bookingId);
    const bookingSnapshot = await bookingRef.get();

    if (!bookingSnapshot.exists) {
      throw new HttpsError("not-found", "Booking not found.");
    }

    const booking = bookingSnapshot.data() as BookingRecord;

    if (!secureTokenMatches(booking.customerCancelToken, cancelToken)) {
      throw new HttpsError("permission-denied", "This booking cannot be cancelled from this device.");
    }

    if (booking.status === "cancelled") {
      return {
        bookingId,
        status: booking.status,
        paymentStatus: booking.paymentStatus,
      };
    }

    if (!isCustomerCancellableStatus(booking.status)) {
      throw new HttpsError("failed-precondition", "This booking can no longer be cancelled online.");
    }

    const isPayToDriver =
      booking.paymentMethod === "pay_to_driver" || booking.paymentStatus === "pay_to_driver";

    if (!isPayToDriver) {
      const stripe = getStripeClient();

      if (
        booking.stripePaymentIntentId &&
        (booking.paymentStatus === "authorized" || booking.paymentStatus === "capture_failed")
      ) {
        await cancelAuthorization(stripe, bookingId, booking.stripePaymentIntentId);
      } else if (booking.stripeCheckoutSessionId && booking.paymentStatus === "checkout_created") {
        try {
          await expireCheckoutSessionIfOpen(stripe, bookingId, booking.stripeCheckoutSessionId);
        } catch (error) {
          logger.warn("Unable to expire checkout session during customer cancellation", {
            bookingId,
            checkoutSessionId: booking.stripeCheckoutSessionId,
            error: serializeStripeError(error),
          });
        }
      }
    }

    const nextPaymentStatus: BookingPaymentStatus = isPayToDriver
      ? "pay_to_driver"
      : "authorization_cancelled";
    const publicStatusRef = getDb().collection("bookingStatuses").doc(bookingId);
    const cancellationSmsRef = getDb()
      .collection("smsJobs")
      .doc(`booking-status-${bookingId}-cancelled`);
    const bookingSmsPhone = getBookingSmsPhone(booking);
    const cancellationSmsJob = bookingSmsPhone
      ? buildSmsJob(
          bookingSmsPhone,
          buildBookingCancelledMessage(booking),
          "booking_status",
          null,
          { id: bookingId, displayId: booking.displayId },
          { bookingStatus: "cancelled" },
        )
      : null;

    const cancelledNow = await getDb().runTransaction(async (transaction) => {
      const latestSnapshot = await transaction.get(bookingRef);

      if (!latestSnapshot.exists) {
        throw new HttpsError("not-found", "Booking not found.");
      }

      const latestStatus = latestSnapshot.get("status") as BookingStatus | undefined;
      const latestPaymentStatus = latestSnapshot.get("paymentStatus") as
        | BookingPaymentStatus
        | undefined;
      const existingCancellationSms = await transaction.get(cancellationSmsRef);
      // Cancelling the trip cancels its return job too (read before any writes).
      const returnJobRef = getLinkedReturnJobRef(latestSnapshot.data() as BookingRecord);
      const returnJob = returnJobRef ? await transaction.get(returnJobRef) : null;

      if (latestStatus === "cancelled") {
        if (!existingCancellationSms.exists && cancellationSmsJob) {
          transaction.set(cancellationSmsRef, {
            ...cancellationSmsJob,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
        return false;
      }

      if (!latestStatus || !isCustomerCancellableStatus(latestStatus)) {
        throw new HttpsError("failed-precondition", "This booking can no longer be cancelled online.");
      }

      if (isPaymentCaptureFinalOrInProgress(latestPaymentStatus)) {
        throw new HttpsError(
          "failed-precondition",
          "This payment is already being captured or has been captured. Contact support for help.",
        );
      }

      transaction.update(bookingRef, {
        status: "cancelled",
        paymentStatus: nextPaymentStatus,
        paymentMethod: booking.paymentMethod,
        cancelledBy: "customer",
        customerCancelledAt: FieldValue.serverTimestamp(),
        authorizationCancelledAt: isPayToDriver ? null : FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      if (returnJobRef && returnJob?.exists && isOpenBookingStatus(returnJob.get("status"))) {
        cancelReturnJobInTransaction(transaction, returnJobRef, nextPaymentStatus, "customer");
      }
      transaction.set(
        publicStatusRef,
        {
          status: "cancelled",
          paymentStatus: nextPaymentStatus,
          paymentMethod: booking.paymentMethod,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );

      if (!existingCancellationSms.exists && cancellationSmsJob) {
        transaction.set(cancellationSmsRef, {
          ...cancellationSmsJob,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      return true;
    });

    if (cancelledNow) {
      await sendCustomerEmail({
        bookingId,
        websiteId: booking.websiteId,
        to: getValidBookingEmail(booking),
        kind: "booking_cancelled",
        subject: buildBookingEmailSubject(BOOKING_STATUS_EMAIL_SUBJECTS.cancelled, booking),
        text: buildBookingCancelledMessage(booking),
        idempotencyKey: `booking-cancelled-${bookingId}`,
      });
    }

    logger.info("Booking cancelled by customer", {
      bookingId,
      paymentMethod: booking.paymentMethod,
      smsQueued: Boolean(bookingSmsPhone),
    });

    return {
      bookingId,
      status: "cancelled" as BookingStatus,
      paymentStatus: nextPaymentStatus,
    };
  },
);

export const updateBookingStatus = onCall(
  {
    region: REGION,
    secrets: [stripeSecretKey, ...bookingEmailSecrets],
  },
  async (request) => {
    await assertAdmin(request.auth?.uid);

    const { bookingId, status, sendSms, sendEmail, requestId } = readUpdateBookingStatusPayload(request.data);
    const bookingRef = getDb().collection("bookings").doc(bookingId);
    const bookingSnapshot = await bookingRef.get();

    if (!bookingSnapshot.exists) {
      throw new HttpsError("not-found", "Booking not found.");
    }

    const booking = bookingSnapshot.data() as BookingRecord;
    // The return job of a card-paid trip holds no payment of its own: the outbound
    // booking is captured or released, so this job's status never touches Stripe.
    const isPaidWithOutbound = booking.paymentStatus === PAID_WITH_OUTBOUND;
    const isPayToDriver =
      booking.paymentMethod === "pay_to_driver" || booking.paymentStatus === "pay_to_driver";
    // Every path below saves the status first; the optional email follows it.
    const withStatusEmail = async <T extends object>(saved: Promise<T>) => {
      const result = await saved;
      const emailNotification =
        sendEmail && requestId
          ? await sendBookingStatusEmail(bookingId, booking, status, requestId)
          : ("not_requested" as const);
      return { ...result, emailNotification };
    };

    if (booking.status === status && status !== "completed") {
      return {
        bookingId,
        status: booking.status,
        paymentStatus: booking.paymentStatus,
        smsNotification: "not_requested" as const,
        emailNotification: "not_requested" as const,
      };
    }

    if (isPayToDriver || isPaidWithOutbound) {
      const jobPaymentStatus: BookingPaymentStatus = isPaidWithOutbound
        ? PAID_WITH_OUTBOUND
        : "pay_to_driver";
      if (status === "completed") {
        return withStatusEmail(persistCompletedStatusWithSms(
          bookingId,
          booking,
          jobPaymentStatus,
          {
            paymentMethod: booking.paymentMethod,
          },
          request.auth!.uid,
          sendSms,
        ));
      }
      return withStatusEmail(persistAdminStatusWithSms(
        bookingId,
        booking,
        status,
        jobPaymentStatus,
        {
          paymentMethod: booking.paymentMethod,
        },
        request.auth!.uid,
        sendSms,
      ));
    }

    if (booking.status === "payment_pending") {
      throw new HttpsError("failed-precondition", "Payment must be authorized before dispatch.");
    }

    if (booking.paymentStatus === "captured" && status !== "completed") {
      throw new HttpsError(
        "failed-precondition",
        "Captured payments must be refunded manually in Stripe before changing this status.",
      );
    }

    const stripe = getStripeClient();

    if (status === "completed") {
      if (booking.paymentStatus === "captured") {
        return withStatusEmail(persistCompletedStatusWithSms(
          bookingId,
          booking,
          "captured",
          {
            paymentMethod: "online",
            capturedAt: FieldValue.serverTimestamp(),
          },
          request.auth!.uid,
          sendSms,
        ));
      }

      if (!booking.stripePaymentIntentId || booking.paymentStatus !== "authorized") {
        throw new HttpsError("failed-precondition", "This booking does not have an active authorization.");
      }

      await persistAdminStatus(bookingId, booking.status, "capturing", {
        paymentMethod: "online",
      });

      try {
        const paymentIntent = await stripe.paymentIntents.capture(
          booking.stripePaymentIntentId,
          {},
          { idempotencyKey: `booking-${bookingId}-capture` },
        );

        if (paymentIntent.status !== "succeeded") {
          throw new Error(`PaymentIntent finished with status ${paymentIntent.status}.`);
        }

        return withStatusEmail(persistCompletedStatusWithSms(
          bookingId,
          booking,
          "captured",
          {
            paymentMethod: "online",
            stripePaymentIntentId: paymentIntent.id,
            capturedAt: FieldValue.serverTimestamp(),
          },
          request.auth!.uid,
          sendSms,
        ));
      } catch (error) {
        await persistAdminStatus(bookingId, booking.status, "capture_failed", {
          paymentMethod: "online",
          captureError: serializeStripeError(error),
        });
        throw new HttpsError("internal", "Unable to capture Stripe payment for this booking.");
      }
    }

    if (status === "rejected" || status === "cancelled") {
      if (
        booking.stripePaymentIntentId &&
        (booking.paymentStatus === "authorized" || booking.paymentStatus === "capture_failed")
      ) {
        await cancelAuthorization(stripe, bookingId, booking.stripePaymentIntentId);
      }

      const result = await withStatusEmail(persistAdminStatusWithSms(
        bookingId,
        booking,
        status,
        "authorization_cancelled",
        {
          paymentMethod: "online",
          authorizationCancelledAt: FieldValue.serverTimestamp(),
        },
        request.auth!.uid,
        sendSms,
      ));
      await cancelUnpaidReturnJob(booking);
      return result;
    }

    if (booking.paymentStatus !== "authorized" && booking.paymentStatus !== "captured") {
      throw new HttpsError("failed-precondition", "Payment must be authorized before dispatch.");
    }

    return withStatusEmail(persistAdminStatusWithSms(
      bookingId,
      booking,
      status,
      booking.paymentStatus,
      {
        paymentMethod: "online",
      },
      request.auth!.uid,
      sendSms,
    ));
  },
);

/** Sends a failed customer email again: same body and key, so it can only arrive once. */
export const resendBookingEmail = onCall(
  { region: REGION, secrets: bookingEmailSecrets },
  async (request) => {
    await assertAdmin(request.auth?.uid);
    const bookingId = readString(asObject(request.data, "email retry").bookingId, "bookingId", 120);
    const bookingSnapshot = await getDb().collection("bookings").doc(bookingId).get();

    if (!bookingSnapshot.exists) {
      throw new HttpsError("not-found", "Booking not found.");
    }

    const booking = bookingSnapshot.data() as BookingRecord;
    const failed = booking.lastCustomerEmail;
    if (failed?.status !== "failed" || !failed.text || !failed.html) {
      throw new HttpsError("failed-precondition", "This booking has no failed email to retry.");
    }

    const to = getValidBookingEmail(booking);
    if (!to) {
      throw new HttpsError("failed-precondition", "This booking has no valid email address.");
    }

    // A corrected address is a different email, so it needs its own provider key.
    const addressKey = createHash("sha256").update(to).digest("hex").slice(0, 16);
    const emailNotification = await sendCustomerEmail({
      bookingId,
      websiteId: booking.websiteId,
      to,
      kind: failed.kind,
      subject: failed.subject,
      text: failed.text,
      html: failed.html,
      idempotencyKey:
        to === failed.to ? failed.idempotencyKey : `${failed.idempotencyKey}-${addressKey}`,
    });

    return { bookingId, emailNotification };
  },
);

function readEditedContact(input: Record<string, unknown>, stored: ContactDetails): ContactDetails {
  const name = readString(input.name ?? "", "contact.name", 120, {
    required: Boolean(stored.name?.trim()),
  });
  const email = readString(input.email ?? "", "contact.email", 120, { required: false });
  const phone = typeof input.phone === "string" ? input.phone.trim() : "";

  if (email && !isValidContactEmail(email)) {
    throw new HttpsError("invalid-argument", "Enter a valid email address.");
  }

  if (!phone && stored.phone) {
    throw new HttpsError("invalid-argument", "A contact number is required.");
  }

  if (!phone || phone === stored.phoneE164 || phone === stored.phone) {
    return { ...stored, name, email };
  }

  const contact = readContact(
    {
      name,
      phone,
      email,
      phoneE164: "",
      countryCode: stored.countryCode || "+61",
      countryIso: stored.countryIso ?? "",
    },
    { nameRequired: false },
  );
  const parsedPhone = contact.phoneE164 ? parsePhoneNumberFromString(contact.phoneE164) : null;

  if (!parsedPhone) {
    throw new HttpsError("invalid-argument", "Enter a valid contact number.");
  }

  return {
    ...contact,
    email,
    countryCode: `+${parsedPhone.countryCallingCode}`,
    ...(parsedPhone.country ? { countryIso: parsedPhone.country } : {}),
  };
}

function getPickupTimeMs(booking: Pick<BookingRecord, "bookingType" | "scheduledAt">) {
  return booking.bookingType === "later" && booking.scheduledAt
    ? parseSydneyDateTimeLocal(booking.scheduledAt)?.getTime()
    : Date.now();
}

function assertEditedPickupTime(next: Pick<BookingRecord, "bookingType" | "scheduledAt">) {
  const pickupTime = getPickupTimeMs(next);

  if (next.bookingType === "later" && pickupTime === undefined) {
    throw new HttpsError("invalid-argument", "scheduledAt must be a valid Sydney date and time.");
  }
  if (pickupTime !== undefined && pickupTime < Date.now() - 5 * 60 * 1000) {
    throw new HttpsError("failed-precondition", "Pickup time must be in the future.");
  }
  if (pickupTime !== undefined && pickupTime > Date.now() + MAX_BOOKING_WINDOW_MS) {
    throw new HttpsError("failed-precondition", "Pickup time must be within the next 90 days.");
  }
}

function assertReturnLegOrder(
  outbound: Pick<BookingRecord, "bookingType" | "scheduledAt">,
  returnScheduledAt: string,
) {
  const outboundTime = getPickupTimeMs(outbound);
  const returnTime = parseSydneyDateTimeLocal(returnScheduledAt)?.getTime();

  if (outboundTime !== undefined && returnTime !== undefined && returnTime <= outboundTime) {
    throw new HttpsError("failed-precondition", "Return time must be after the outbound pickup.");
  }
}

function toBookingEditSnapshot(
  booking: BookingRecord,
  fareCents: number,
): BookingEditSnapshot<Location> {
  return {
    name: booking.contact.name ?? "",
    phone: getBookingSmsPhone(booking) ?? booking.contact.phone ?? "",
    email: booking.contact.email ?? "",
    pickup: booking.pickup,
    destination: booking.destination,
    stops: booking.stops ?? [],
    bookingType: booking.bookingType,
    scheduledAt: booking.scheduledAt ?? null,
    vehicle: booking.vehicle,
    passengerCount: booking.passengerCount,
    luggage: booking.luggage,
    babySeat: booking.babySeat === true,
    notes: booking.notes ?? "",
    callBookingPaymentType: booking.callBookingPaymentType ?? null,
    fareCents,
  };
}

type BookingEditChannelStatus = "queued" | "not_requested" | "not_available";

interface BookingEditOperation {
  fingerprint: string;
  websiteId: WebsiteId;
  changed: string[];
  displayId: string;
  message: string;
  recipientEmail: string | null;
  emailStatus: CustomerEmailOutcome | "pending" | "not_requested";
  smsNotification: BookingEditChannelStatus;
  riderSmsNotification: BookingEditChannelStatus;
}

/**
 * Saves an admin's changes to an open booking, then sends the notifications they
 * chose. The audit record in `edits` doubles as the outbox: a retry of the same
 * request reuses its saved message and never applies the change twice.
 */
export const updateBookingDetails = onCall(
  { region: REGION, secrets: bookingEmailSecrets },
  async (request) => {
    await assertAdmin(request.auth?.uid);
    const uid = request.auth!.uid;
    const payload = readUpdateBookingDetailsPayload(request.data);
    const { bookingId, requestId, notify } = payload;
    const fingerprint = bookingRequestFingerprint({ ...payload, requestId: undefined });
    const bookingRef = getDb().collection("bookings").doc(bookingId);
    const editRef = bookingRef.collection("edits").doc(requestId);
    const customerSmsRef = getDb().collection("smsJobs").doc(`booking-edit-${bookingId}-${requestId}`);
    const riderSmsRef = getDb().collection("smsJobs").doc(`booking-edit-rider-${bookingId}-${requestId}`);
    const rateRef = getManualSmsRateLimitRef(uid);

    const operation = await getDb().runTransaction(async (transaction): Promise<BookingEditOperation> => {
      const [bookingSnapshot, previousEdit] = await Promise.all([
        transaction.get(bookingRef),
        transaction.get(editRef),
      ]);

      if (!bookingSnapshot.exists) {
        throw new HttpsError("not-found", "Booking not found.");
      }
      if (previousEdit.exists) {
        if (previousEdit.get("fingerprint") !== fingerprint) {
          throw new HttpsError("failed-precondition", "This request ID belongs to different details.");
        }
        return previousEdit.data() as BookingEditOperation;
      }

      const booking = bookingSnapshot.data() as BookingRecord;
      if (!isEditableBookingStatus(booking.status)) {
        throw new HttpsError("failed-precondition", "Only open bookings can be edited.");
      }

      const linkedRef = booking.tripLeg && booking.linkedBookingId
        ? getDb().collection("bookings").doc(booking.linkedBookingId)
        : null;
      const linkedSnapshot = linkedRef ? await transaction.get(linkedRef) : null;
      const linked = linkedSnapshot?.exists ? (linkedSnapshot.data() as BookingRecord) : null;

      if (booking.tripLeg === "return" && (payload.bookingType === "now" || payload.stops.length > 0)) {
        throw new HttpsError("invalid-argument", "A return job has a set pickup time and no stops.");
      }

      const contact = readEditedContact(payload.contact, booking.contact);
      const nextDetails = {
        contact,
        pickup: payload.pickup,
        destination: payload.destination,
        stops: payload.stops,
        bookingType: payload.bookingType,
        scheduledAt: payload.scheduledAt,
        vehicle: payload.vehicle,
        passengerCount: payload.passengerCount,
        luggage: payload.luggage,
        babySeat: payload.babySeat,
        notes: payload.notes,
        ...(booking.bookingSource === "call_booking" && payload.callBookingPaymentType
          ? { callBookingPaymentType: payload.callBookingPaymentType }
          : {}),
      };
      const currentFareCents = booking.jobFareCents ?? Math.round(booking.fare * 100);
      const before = toBookingEditSnapshot(booking, currentFareCents);
      const after = toBookingEditSnapshot({ ...booking, ...nextDetails }, payload.fareCents);
      const changed = summarizeBookingChanges(before, after);

      if (changed.length === 0) {
        throw new HttpsError("failed-precondition", "No changes to save.");
      }

      const fareChanged = before.fareCents !== after.fareCents;
      const fareLocked = isFareLocked(booking);
      if (fareChanged && fareLocked) {
        throw new HttpsError(
          "failed-precondition",
          "The fare can't change after a card payment. Use a refund to reduce it.",
        );
      }

      const timeChanged =
        before.bookingType !== after.bookingType || before.scheduledAt !== after.scheduledAt;
      if (timeChanged) {
        assertEditedPickupTime(payload);
        if (booking.tripLeg === "return" && linked && payload.scheduledAt) {
          assertReturnLegOrder(linked, payload.scheduledAt);
        }
        const returnScheduledAt = booking.tripLeg === "outbound" && linked?.scheduledAt
          ? linked.scheduledAt
          : booking.returnTrip?.scheduledAt;
        if (booking.tripLeg !== "return" && returnScheduledAt) {
          assertReturnLegOrder(payload, returnScheduledAt);
        }
      }

      const routeChanged = isRouteChanged(before, after);
      const now = Timestamp.now();
      // On card bookings the quote stays: it is the record of what was authorized.
      const replacesQuote = (routeChanged || fareChanged) && !fareLocked;
      const clearQuote = Object.fromEntries(
        FARE_QUOTE_FIELDS.map((field) => [field, FieldValue.delete()]),
      );
      const farePlan = fareChanged ? planFareEdit(booking, payload.fareCents, linked) : null;
      const bookingFareFields = farePlan?.bookingFields ?? {};
      const nextBooking: BookingRecord = {
        ...booking,
        ...nextDetails,
        ...bookingFareFields,
        ...(replacesQuote ? { fareEditedAt: now } : {}),
      };
      const message = buildBookingUpdatedMessage(nextBooking, fareChanged);
      const displayId = booking.displayId || bookingId;
      const phone = notify.sms ? getBookingSmsPhone(nextBooking) : null;
      const riderPhone = notify.rider ? booking.riderPhone ?? null : null;
      const smsCount = (phone ? 1 : 0) + (riderPhone ? 1 : 0);
      const rateSnapshot = smsCount > 0 ? await transaction.get(rateRef) : null;
      const rateCount = Number(rateSnapshot?.get("count") ?? 0);
      if (smsCount > 0) assertManualSmsRateLimitCount(rateCount);

      transaction.update(bookingRef, {
        ...nextDetails,
        ...bookingFareFields,
        ...(routeChanged
          ? {
              airportDirection: deriveAirportDirection(payload),
              airportTerminalId: null,
              routeMetricsStatus: payload.routeDistanceKm === null ? "unavailable" : "calculated",
              routeDistanceKm: payload.routeDistanceKm ?? 0,
              routeDistanceMeters: Math.round((payload.routeDistanceKm ?? 0) * 1000),
              routeDurationText: payload.routeDurationText,
            }
          : {}),
        ...(replacesQuote ? { ...clearQuote, fixedPrice: true, fareEditedAt: now } : {}),
        ...(booking.submissionFlow === "quick"
          ? { contactDetailsSaved: Boolean(contact.phoneE164) }
          : {}),
        lastEditedAt: now,
        lastEditedByUid: uid,
        updatedAt: now,
      });

      if (linkedRef && linked) {
        const contactChanged =
          before.name !== after.name || before.phone !== after.phone || before.email !== after.email;
        const syncsReturnTrip = booking.tripLeg === "return" && (routeChanged || timeChanged);
        const linkedFareFields = farePlan?.linkedFields ?? null;
        if (contactChanged || syncsReturnTrip || linkedFareFields) {
          transaction.update(linkedRef, {
            ...(contactChanged ? { contact } : {}),
            ...(syncsReturnTrip
              ? {
                  returnTrip: {
                    scheduledAt: payload.scheduledAt,
                    pickup: payload.pickup,
                    destination: payload.destination,
                  },
                }
              : {}),
            ...(linkedFareFields ? { ...linkedFareFields, ...clearQuote, fareEditedAt: now } : {}),
            updatedAt: now,
          });
        }
      }

      const smsMetadata = { id: bookingId, displayId };
      if (phone) {
        transaction.set(customerSmsRef, {
          ...buildSmsJob(phone, message, "manual", uid, smsMetadata),
          purpose: "booking_update",
          requestId,
          createdAt: now,
          updatedAt: now,
        });
      }
      if (riderPhone) {
        transaction.set(riderSmsRef, {
          ...buildSmsJob(riderPhone, buildRiderAssignmentMessage(nextBooking), "manual", uid, smsMetadata),
          purpose: "booking_update_rider",
          requestId,
          createdAt: now,
          updatedAt: now,
        });
      }
      if (smsCount > 0) {
        transaction.set(rateRef, { count: rateCount + smsCount, updatedAt: now }, { merge: true });
      }

      const recipientEmail = notify.email ? getValidBookingEmail(nextBooking) : null;
      const saved: BookingEditOperation = {
        fingerprint,
        websiteId: resolveStoredWebsiteId(booking.websiteId),
        changed,
        displayId,
        message,
        recipientEmail,
        emailStatus: recipientEmail ? "pending" : notify.email ? "no_email" : "not_requested",
        smsNotification: phone ? "queued" : notify.sms ? "not_available" : "not_requested",
        riderSmsNotification: riderPhone ? "queued" : notify.rider ? "not_available" : "not_requested",
      };
      transaction.set(editRef, { ...saved, before, after, requestId, createdByUid: uid, createdAt: now });
      return saved;
    });

    let emailNotification = operation.emailStatus;
    if (operation.recipientEmail && (emailNotification === "pending" || emailNotification === "failed")) {
      emailNotification = await sendCustomerEmail({
        bookingId,
        websiteId: operation.websiteId,
        to: operation.recipientEmail,
        kind: "booking_update",
        subject: `Booking updated – ${operation.displayId}`,
        text: operation.message,
        idempotencyKey: `booking-edit-${bookingId}-${requestId}`,
      });
      await editRef.set({ emailStatus: emailNotification }, { merge: true });
    }

    logger.info("Booking edited by admin", {
      adminUid: uid,
      bookingId,
      requestId,
      changed: operation.changed,
    });

    return {
      bookingId,
      changed: operation.changed,
      smsNotification: operation.smsNotification,
      riderSmsNotification: operation.riderSmsNotification,
      emailNotification,
    };
  },
);

export const stripeWebhook = onRequest(
  {
    region: REGION,
    secrets: [stripeSecretKey, stripeWebhookSecret, ...bookingEmailSecrets],
  },
  async (request, response) => {
    if (request.method !== "POST") {
      response.status(405).send("Method not allowed");
      return;
    }

    const signature = request.header("stripe-signature");
    const webhookSecret = stripeWebhookSecret.value();
    const rawBody = request.rawBody;

    if (!signature || !webhookSecret || !rawBody) {
      response.status(400).send("Missing Stripe webhook signature or body.");
      return;
    }

    let event: StripeWebhookEvent;

    try {
      event = getStripeClient().webhooks.constructEvent(
        rawBody,
        signature,
        webhookSecret,
      ) as StripeWebhookEvent;
    } catch (error) {
      logger.warn("Stripe webhook signature verification failed", {
        error: serializeStripeError(error),
      });
      response.status(400).send("Webhook signature verification failed.");
      return;
    }

    const { eventRef, shouldProcess } = await markStripeEventStarted(event);

    if (!shouldProcess) {
      response.json({ received: true, duplicate: true });
      return;
    }

    try {
      switch (event.type) {
        case "checkout.session.completed":
          await handleCheckoutSessionCompleted(event.data.object as StripeCheckoutSession);
          break;
        case "checkout.session.expired":
          await handleCheckoutSessionExpired(event.data.object as StripeCheckoutSession);
          break;
        case "checkout.session.async_payment_failed":
          await handlePaymentFailure(event.data.object as StripeCheckoutSession, event);
          break;
        case "payment_intent.succeeded":
          await handlePaymentIntentSucceeded(event.data.object as StripePaymentIntent, event);
          break;
        case "payment_intent.payment_failed":
          await handlePaymentFailure(event.data.object as StripePaymentIntent, event);
          break;
        case "payment_intent.canceled":
          await handlePaymentIntentCanceled(event.data.object as StripePaymentIntent);
          break;
        case "refund.created":
        case "refund.updated":
        case "refund.failed":
          await handleRefund(event.data.object as StripeRefund, event);
          break;
        default:
          logger.debug("Unhandled Stripe event", { type: event.type });
      }

      await eventRef.set(
        {
          processedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      response.json({ received: true });
    } catch (error) {
      await eventRef.set(
        {
          error: serializeStripeError(error),
          failedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
      logger.error("Stripe webhook handling failed", {
        eventId: event.id,
        type: event.type,
        error: serializeStripeError(error),
      });
      response.status(500).send("Webhook handler failed.");
    }
  },
);
