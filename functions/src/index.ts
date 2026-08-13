import { getApps, initializeApp } from "firebase-admin/app";
import { FieldValue, Timestamp, getFirestore } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { defineSecret, defineString } from "firebase-functions/params";
import { onInit } from "firebase-functions/v2/core";
import { HttpsError, onCall, onRequest } from "firebase-functions/v2/https";
import { randomBytes, timingSafeEqual } from "crypto";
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
  type FarePricingConfig,
  type FarePricingResult,
} from "./fare-pricing.js";

export {
  analyticsHeartbeat,
  analyticsReportCanary,
  cleanupExpiredAnalytics,
  getAnalyticsReport,
  getRecentAnalyticsActivity,
  ingestAnalyticsBatch,
  reconcileAnalyticsDaily,
  retryPendingAnalyticsAttribution,
} from "./analytics.js";

const googleMapsServerApiKey = defineSecret("GOOGLE_MAPS_SERVER_API_KEY");
const stripeSecretKey = defineSecret("STRIPE_SECRET_KEY");
const stripeWebhookSecret = defineSecret("STRIPE_WEBHOOK_SECRET");
const resendApiKey = defineSecret("RESEND_API_KEY");
const appBaseUrl = defineString("APP_BASE_URL", { default: "https://northernsilvertaxisydney.com.au" });
const resendAdminEmail = defineString("RESEND_ADMIN_EMAIL", {
  default: "silvercabsydney6@gmail.com",
});
const resendFromEmail = defineString("RESEND_FROM_EMAIL", {
  default: "Northern Silver Taxi Sydney <book@northernsilvertaxisydney.com.au>",
});
const REGION = "us-central1";
const BUSINESS_PHONE_DISPLAY = "1300 046 956";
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
// Pickup + up to 5 destinations per trip => at most 4 intermediate stops. Mirrors the frontend.
const MAX_STOPS = 4;
// Admin-controlled distance adjustments and minimums (see settings/fare).
const FARE_CONFIG_COLLECTION = "settings";
const FARE_CONFIG_DOCUMENT_ID = "fare";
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
const ACTIVE_AIRPORT_TERMINAL_IDS = new Set([
  "t1-international",
  "t2-domestic",
  "t3-domestic",
]);
const SYDNEY_AIRPORT_CENTER = { lat: -33.9399, lng: 151.1753 };
const SYDNEY_AIRPORT_RECOGNITION_RADIUS_KM = 2;
const AUTHORIZATION_MAX_MS = 6 * 24 * 60 * 60 * 1000;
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
  | "pay_to_driver";
type LocationSource = "places" | "map" | "preset" | "manual" | "current";
type PassengerCount = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;
type LuggageCount = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
type PaymentMethod = "online" | "pay_to_driver" | "cabcharge";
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

interface ContactDetails {
  name: string;
  countryIso?: string;
  countryCode: string;
  phone: string;
  phoneE164?: string;
  email?: string;
}

interface BookingRequestPayload {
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
  clientEstimatedFareCents: number | null;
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
}

interface FareBreakdown extends FarePricingResult {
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
  distanceKm: number;
  durationText: string | null;
}

interface UpdateBookingStatusPayload {
  bookingId: string;
  status: AdminBookingStatus;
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
}

interface CancelBookingPayload {
  bookingId: string;
  cancelToken: string;
}

interface BookingRecord extends BookingRequestPayload {
  bookingSource?: "call_booking";
  isReturn?: boolean;
  callBookingPaymentType?: CallBookingPaymentType;
  routeMetricsStatus?: "calculated" | "unavailable";
  status: BookingStatus;
  paymentStatus: BookingPaymentStatus;
  fare: number;
  currency: typeof CURRENCY;
  routeDistanceKm: number;
  routeDurationText: string | null;
  pricingVersion: "v1" | "v2" | "v3";
  fareBreakdown?: FareBreakdown;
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
}

interface CallBookingRequestPayload {
  phone: string;
  message: string;
  name: string;
  pickup: Location;
  destination: Location;
  stops: Location[];
  vehicle: string;
  passengerCount: PassengerCount;
  luggage: LuggageCount;
  callBookingPaymentType: CallBookingPaymentType;
  isReturn: boolean;
  fareCents: number;
  taxiNumber?: string;
  instructions: string;
  bookingType: BookingType;
  scheduledAt: string | null;
  routeDistanceKm: number | null;
  routeDurationText: string | null;
}

type SmsJobStatus = "pending" | "sending" | "sent" | "failed";
type SmsJobType =
  | "booking_confirmation"
  | "booking_completion"
  | "booking_status"
  | "booking_refund"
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
  purpose?: "rider_assignment" | "taxi_update";
  requestId?: string;
  createdByUid?: string | null;
  claimedByUid?: string | null;
  attempts: number;
  createdAt?: FirebaseFirestore.FieldValue;
  updatedAt?: FirebaseFirestore.FieldValue;
}

let stripeClient: Stripe.Stripe | null = null;
let resendClient: Resend | null = null;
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

function getResendClient() {
  if (!resendClient) {
    const apiKey = resendApiKey.value();

    if (!apiKey) {
      throw new Error("Resend API key is not configured.");
    }

    resendClient = new Resend(apiKey);
  }

  return resendClient;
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

function formatMoney(amount: number, currency: string) {
  return `${amount.toFixed(2)} ${currency}`;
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

  if (paymentMethod === "cabcharge") {
    return "Pay with Cabcharge";
  }

  return "Online payment";
}

function getOptionalText(value: string) {
  return value.trim() || "None";
}

function getAdminBookingEmailFields(booking: BookingRecord) {
  return [
    ["Booking ID", booking.displayId],
    ["Status", booking.status],
    ["Payment status", booking.paymentStatus],
    ["Payment method", getPaymentMethodLabel(booking.paymentMethod)],
    ["Fare", formatMoney(booking.fare, booking.currency)],
    ["Route", formatRouteMetrics(booking)],
    ["Pickup", booking.pickup.address],
    ...(booking.stops ?? []).map((stop, index): [string, string] => [
      `Stop ${index + 1}`,
      stop.address,
    ]),
    ["Destination", booking.destination.address],
    ["Pickup time", formatBookingTime(booking)],
    ["Customer", booking.contact.name],
    ["Phone", `${booking.contact.countryCode} ${booking.contact.phone}`],
    ["Email", getOptionalText(booking.contact.email ?? "")],
    ["Vehicle", booking.vehicle],
    ["Passengers", getPassengerPreference(booking)],
    ["Luggage", `${booking.luggage} bag${booking.luggage === 1 ? "" : "s"}`],
    ["Fixed price", booking.fixedPrice ? "Yes" : "No"],
    ["Notes", getOptionalText(booking.notes)],
  ];
}

function buildAdminBookingEmail(booking: BookingRecord) {
  const fields = getAdminBookingEmailFields(booking);
  const subject = `New booking request ${booking.displayId} - ${formatMoney(booking.fare, booking.currency)}`;
  const text = [
    "New Silver taxi Sydney booking request",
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
      <h1 style="font-size:20px;margin:0 0 16px">New Silver taxi Sydney booking request</h1>
      <table style="border-collapse:collapse;width:100%;max-width:720px;border:1px solid #e5e7eb">
        <tbody>${rows}</tbody>
      </table>
    </div>`;

  return { html, subject, text };
}

async function sendAdminBookingEmail(bookingId: string, booking: BookingRecord) {
  const from = resendFromEmail.value().trim();
  const to = resendAdminEmail.value().trim();

  if (!from || !to) {
    throw new Error("Resend sender or admin recipient is not configured.");
  }

  const email = buildAdminBookingEmail(booking);
  const response = await getResendClient().emails.send(
    {
      from,
      to,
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
    { idempotencyKey: `admin-booking-${bookingId}` },
  );

  if (response.error) {
    throw new Error(response.error.message);
  }

  logger.info("Admin booking email sent", {
    bookingId,
    emailId: response.data?.id,
  });
}

async function trySendAdminBookingEmail(bookingId: string, booking: BookingRecord) {
  try {
    await sendAdminBookingEmail(bookingId, booking);
  } catch (error) {
    logger.error("Admin booking email failed", {
      bookingId,
      error: error instanceof Error ? error.message : "Unknown Resend error.",
    });
  }
}

function buildCustomerBookingEmail(booking: BookingRecord) {
  const stops = booking.stops ?? [];
  const subject = `Booking confirmed – ${booking.pickup.label} to ${booking.destination.label}${
    stops.length > 0 ? ` (+${stops.length} stop${stops.length === 1 ? "" : "s"})` : ""
  }`;
  const fields: [string, string][] = [
    ["Booking ID", booking.displayId],
    ["Route", formatRouteMetrics(booking)],
    ["Pickup", booking.pickup.address],
    ...stops.map((stop, index): [string, string] => [`Stop ${index + 1}`, stop.address]),
    ["Destination", booking.destination.address],
    ["Pickup time", formatBookingTime(booking)],
    ["Vehicle", booking.vehicle],
    ["Fare", formatMoney(booking.fare, booking.currency)],
    [
      "Payment",
      booking.paymentMethod === "online"
        ? "Online (card)"
        : booking.paymentMethod === "cabcharge"
          ? "Cabcharge"
          : "Pay to driver",
    ],
  ];
  const text = [
    `Hi ${booking.contact.name},`,
    "",
    "Thank you for your booking with Silver taxi Sydney.",
    "",
    ...fields.map(([label, value]) => `${label}: ${value}`),
    "",
    "We'll be in touch with driver details closer to your pickup.",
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
      <h1 style="font-size:20px;margin:0 0 8px">Booking confirmed</h1>
      <p style="margin:0 0 16px">Hi ${escapeHtml(booking.contact.name)}, thank you for booking with Silver taxi Sydney.</p>
      <table style="border-collapse:collapse;width:100%;max-width:720px;border:1px solid #e5e7eb">
        <tbody>${rows}</tbody>
      </table>
      <p style="margin:16px 0 0;color:#64748b;font-size:14px">We'll be in touch with driver details closer to your pickup.</p>
    </div>`;
  return { html, subject, text };
}

function buildBookingConfirmedEmail(booking: BookingRecord, taxiNumber?: string) {
  const subject = `Booking confirmed – ${booking.pickup.label} to ${booking.destination.label}`;
  const text = buildBookingConfirmedMessage(booking, taxiNumber);
  const html = `
    <div style="font-family:Arial,sans-serif;line-height:1.5;color:#0f172a">
      ${text
        .split("\n")
        .map((line) => `<p style="margin:0 0 2px">${escapeHtml(line) || "&nbsp;"}</p>`)
        .join("\n      ")}
    </div>`;
  return { html, subject, text };
}

async function trySendBookingConfirmedEmail(
  bookingId: string,
  booking: BookingRecord,
  taxiNumber?: string,
) {
  const email = booking.contact.email;
  if (!email) return;
  try {
    const from = resendFromEmail.value().trim();
    const content = buildBookingConfirmedEmail(booking, taxiNumber);
    const response = await getResendClient().emails.send(
      {
        from,
        to: email,
        subject: content.subject,
        text: content.text,
        html: content.html,
        tags: [{ name: "booking_id", value: bookingId }],
      },
      { idempotencyKey: `booking-confirmed-${bookingId}` },
    );
    if (response.error) throw new Error(response.error.message);
    logger.info("Booking confirmed email sent", { bookingId, emailId: response.data?.id });
  } catch (error) {
    logger.error("Booking confirmed email failed", {
      bookingId,
      error: error instanceof Error ? error.message : "Unknown Resend error.",
    });
  }
}

function getValidBookingEmail(booking: BookingRecord): string | null {
  const email =
    booking.contact && typeof booking.contact.email === "string"
      ? booking.contact.email.trim()
      : "";

  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

async function sendTaxiNumberUpdateEmail(
  bookingId: string,
  displayId: string,
  recipientEmail: string,
  taxiNumber: string,
  requestId: string,
) {
  const from = resendFromEmail.value().trim();
  if (!from) {
    throw new Error("Resend sender is not configured.");
  }

  const message = buildTaxiNumberUpdateMessage(taxiNumber);
  const response = await getResendClient().emails.send(
    {
      from,
      to: recipientEmail,
      subject: `Taxi number update – ${displayId}`,
      text: message,
      html: `<p>${escapeHtml(message)}</p>`,
      tags: [{ name: "booking_id", value: bookingId }],
    },
    { idempotencyKey: `taxi-update-${bookingId}-${requestId}` },
  );

  if (response.error) {
    throw new Error(response.error.message);
  }

  logger.info("Taxi number update email sent", {
    bookingId,
    requestId,
    emailId: response.data?.id,
  });
}

async function trySendCustomerBookingEmail(bookingId: string, booking: BookingRecord) {
  const email = booking.contact.email;
  if (!email) return;
  try {
    const from = resendFromEmail.value().trim();
    const content = buildCustomerBookingEmail(booking);
    const response = await getResendClient().emails.send(
      {
        from,
        to: email,
        subject: content.subject,
        text: content.text,
        html: content.html,
        tags: [{ name: "booking_id", value: bookingId }],
      },
      { idempotencyKey: `customer-booking-${bookingId}` },
    );
    if (response.error) throw new Error(response.error.message);
    logger.info("Customer booking email sent", { bookingId, emailId: response.data?.id });
  } catch (error) {
    logger.error("Customer booking email failed", {
      bookingId,
      error: error instanceof Error ? error.message : "Unknown Resend error.",
    });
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

function isValidFareTime(value: unknown): value is string {
  return typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function normalizeFareConfig(value: Record<string, unknown> | undefined): FareConfig {
  const fareMultiplier = normalizeFareMultiplier(value?.fareMultiplier);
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
    fareMultiplier,
    shortTripFareMultiplier: normalizeFareMultiplier(
      value?.shortTripFareMultiplier ?? fareMultiplier,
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
  };
}

function readFareConfigUpdate(data: unknown): FareConfig {
  const input = asObject(data, "fare settings");
  const fareMultiplier = readNumber(
    input.fareMultiplier,
    "fareMultiplier",
    MIN_FARE_MULTIPLIER,
    MAX_FARE_MULTIPLIER,
  );
  const shortTripFareMultiplier = readNumber(
    input.shortTripFareMultiplier,
    "shortTripFareMultiplier",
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

  if (typeof input.eveningPricingEnabled !== "boolean") {
    throw new HttpsError("invalid-argument", "eveningPricingEnabled must be true or false.");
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
    fareMultiplier,
    shortTripFareMultiplier,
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
  };
}

async function getFareConfig(): Promise<FareConfig> {
  try {
    const snapshot = await getDb()
      .collection(FARE_CONFIG_COLLECTION)
      .doc(FARE_CONFIG_DOCUMENT_ID)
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

function locationDistanceKm(first: Location, second: Pick<Location, "lat" | "lng">) {
  const earthRadiusKm = 6371;
  const latitudeDelta = ((second.lat - first.lat) * Math.PI) / 180;
  const longitudeDelta = ((second.lng - first.lng) * Math.PI) / 180;
  const firstLatitude = (first.lat * Math.PI) / 180;
  const secondLatitude = (second.lat * Math.PI) / 180;
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(firstLatitude) *
      Math.cos(secondLatitude) *
      Math.sin(longitudeDelta / 2) ** 2;

  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

function isRecognizedAirportLocation(location: Location) {
  return (
    location.id === "sydney-airport" ||
    location.id.startsWith("terminal-") ||
    locationDistanceKm(location, SYDNEY_AIRPORT_CENTER) <=
      SYDNEY_AIRPORT_RECOGNITION_RADIUS_KM
  );
}

function deriveAirportDirection(payload: BookingRequestPayload): AirportDirection | null {
  // Pickup wins when both endpoints are airport locations, enforcing the higher minimum.
  if (isRecognizedAirportLocation(payload.pickup)) {
    return "pickup";
  }
  if (isRecognizedAirportLocation(payload.destination)) {
    return "dropoff";
  }
  return null;
}

function validateAndDeriveAirport(payload: BookingRequestPayload) {
  if (
    payload.airportTerminalId &&
    !ACTIVE_AIRPORT_TERMINAL_IDS.has(payload.airportTerminalId)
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
  distanceKm: number,
  payload: BookingRequestPayload,
  fareConfig: FareConfig,
  airportDirection: AirportDirection | null,
): FareBreakdown {
  const eveningPricingApplied = isEveningFareActive(fareConfig, payload);
  const amounts = calculateFareAmounts(
    {
      distanceKm,
      fixedPrice: payload.fixedPrice,
      vehicle: payload.vehicle,
      passengerCount: payload.passengerCount,
      babySeat: payload.babySeat,
      airportDirection,
      eveningPricingApplied,
    },
    fareConfig,
  );

  return {
    ...amounts,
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

function readContact(value: unknown): ContactDetails {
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

  const phone = readString(input.phone, "contact.phone", 40);
  const submittedPhoneE164 = readString(input.phoneE164 ?? "", "contact.phoneE164", 20, {
    required: false,
  });
  const parsedPhoneE164 = submittedPhoneE164
    ? parsePhoneNumberFromString(submittedPhoneE164)
    : null;
  const phoneE164 = parsedPhoneE164?.isValid() ? parsedPhoneE164.number : null;

  return {
    name: readString(input.name, "contact.name", 120),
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

function readBookingPayload(data: unknown): ParsedBookingRequestPayload {
  const input = asObject(data, "booking");
  const bookingType = readBookingType(input.bookingType);
  const paymentMethod = readPaymentMethod(input.paymentMethod);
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

  if (typeof input.fixedPrice !== "boolean") {
    throw new HttpsError("invalid-argument", "fixedPrice must be true or false.");
  }

  if (input.legalAccepted !== true) {
    throw new HttpsError("failed-precondition", "Legal terms must be accepted before booking.");
  }

  return {
    pickup: readLocation(input.pickup, "pickup"),
    destination: readLocation(input.destination, "destination"),
    stops: readStops(input.stops),
    bookingType,
    scheduledAt,
    fixedPrice: input.fixedPrice,
    paymentMethod,
    vehicle: readString(input.vehicle ?? VEHICLE_NAME, "vehicle", 80),
    passengerCount: readPassengerCount(input.passengerCount ?? 1),
    luggage: readLuggage(input.luggage),
    bookFullVehicle: input.bookFullVehicle === true,
    babySeat: input.babySeat === true,
    airportDirection,
    airportTerminalId,
    clientEstimatedFareCents,
    contact: readContact(input.contact),
    notes: readString(input.notes ?? "", "notes", 320, { required: false }),
    legalAccepted: true,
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

  if (typeof input.isReturn !== "boolean") {
    throw new HttpsError("invalid-argument", "isReturn must be true or false.");
  }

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
    pickup: readLocation(input.pickup, "pickup"),
    destination: readLocation(input.destination, "destination"),
    stops: readStops(input.stops),
    vehicle: readString(input.vehicle, "vehicle", 80),
    passengerCount: readPassengerCount(input.passengerCount),
    luggage: readLuggage(input.luggage),
    callBookingPaymentType: readCallBookingPaymentType(input.callBookingPaymentType),
    isReturn: input.isReturn,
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
  };
}

function buildCallBookingContact(name: string, phone: string): ContactDetails {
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
    email: "",
  };
}

function readUpdateBookingStatusPayload(data: unknown): UpdateBookingStatusPayload {
  const input = asObject(data, "status update");

  return {
    bookingId: readString(input.bookingId, "bookingId", 120),
    status: readAdminBookingStatus(input.status),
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
): Promise<RouteMetrics> {
  const apiKey = googleMapsServerApiKey.value();

  if (!apiKey) {
    throw new HttpsError("failed-precondition", "Server Maps key is not configured.");
  }

  const params = new URLSearchParams({
    origin: `${pickup.lat},${pickup.lng}`,
    destination: `${destination.lat},${destination.lng}`,
    mode: "driving",
    units: "metric",
    key: apiKey,
  });

  if (stops.length > 0) {
    params.set("waypoints", stops.map((stop) => `${stop.lat},${stop.lng}`).join("|"));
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
    distanceKm: distanceMeters / 1000,
    durationText: formatRouteDuration(durationSeconds),
  };
}

function getReturnUrl(bookingId: string) {
  const baseUrl = appBaseUrl.value().replace(/\/+$/, "");

  return `${baseUrl}/?booking_id=${encodeURIComponent(
    bookingId,
  )}&checkout_session_id={CHECKOUT_SESSION_ID}`;
}

function getCancelUrl(bookingId: string) {
  const baseUrl = appBaseUrl.value().replace(/\/+$/, "");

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
  const taxiLine = taxiNumber
    ? `🚖 Taxi ${truncateSmsField(taxiNumber, 20)} has been assigned. Your driver will contact you when safe to do so; timing may vary.`
    : "🚖 A taxi has been assigned. Your driver will contact you when safe to do so; timing may vary.";

  return readSmsMessage(
    [
      `Dear ${truncateSmsField(booking.contact.name, 60)},`,
      "",
      "✅ Your booking is confirmed.",
      "",
      `📍 Pickup: ${truncateSmsField(booking.pickup.label, 60)}`,
      `📍 Destination: ${truncateSmsField(booking.destination.label, 60)}`,
      `💲 Fare: $${booking.fare.toFixed(2)}`,
      "",
      taxiLine,
      "",
      "Need assistance or booking your next ride?",
      `📞 ${BUSINESS_PHONE_DISPLAY}`,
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
  // Reserve a shared address budget so every stop remains present while the complete
  // dispatch message always fits the gateway's 640-character ceiling.
  const addressCount = stops.length + 2;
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
      `Instructions: ${truncateSmsField(notes, 100) || "None"}`,
    ].join("\n"),
    640,
  );
}

function buildTaxiNumberUpdateMessage(taxiNumber: string) {
  return `Your Taxi no is ${taxiNumber}.`;
}

function buildBookingReceivedMessage(booking: BookingRecord): string {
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
  return readSmsMessage(
    [
      `Dear ${truncateSmsField(booking.contact.name, 60)},`,
      "",
      "Thank you for travelling with Northern Silver Taxi Sydney. We appreciate your business and look forward to serving you again.",
      "",
      `Need another ride? Reply to this message or call ${BUSINESS_PHONE_DISPLAY}.`,
    ].join("\n"),
  );
}

function buildBookingRejectedMessage(booking: BookingRecord): string {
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

export const createCallBookingWithSms = onCall({ region: REGION }, async (request) => {
  await assertAdmin(request.auth?.uid);
  const payload = readCallBookingRequest(request.data);
  const uid = request.auth!.uid;
  await assertManualSmsRateLimit(uid);

  const contact = buildCallBookingContact(payload.name, payload.phone);
  const bookingPayload: BookingRequestPayload = {
    pickup: payload.pickup,
    destination: payload.destination,
    stops: payload.stops,
    bookingType: payload.bookingType,
    scheduledAt: payload.scheduledAt,
    fixedPrice: true,
    paymentMethod: "pay_to_driver",
    vehicle: payload.vehicle,
    passengerCount: payload.passengerCount,
    luggage: payload.luggage,
    bookFullVehicle: false,
    babySeat: false,
    airportDirection: null,
    airportTerminalId: null,
    clientEstimatedFareCents: payload.fareCents,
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
  batch.set(getDb().collection("bookingStatuses").doc(bookingRef.id), {
    status: "accepted",
    paymentStatus: "pay_to_driver",
    paymentMethod: "pay_to_driver",
    updatedAt: FieldValue.serverTimestamp(),
  });
  batch.set(smsRef, {
    ...smsJob,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  await batch.commit();

  logger.info("Call booking and confirmation SMS queued", {
    adminUid: uid,
    bookingId: bookingRef.id,
    displayId,
    smsJobId: smsRef.id,
    amountCents: payload.fareCents,
    routeMetricsStatus,
  });

  return {
    bookingId: bookingRef.id,
    displayId,
    jobId: smsRef.id,
    status: "accepted" as const,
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

export const updateBookingTaxi = onCall(
  { region: REGION, secrets: [resendApiKey] },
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

    const transactionResult = await getDb().runTransaction(async (transaction) => {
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

        return {
          bookingId: payload.bookingId,
          taxiNumber: payload.taxiNumber,
          delivery: "sms_already_exists" as const,
          jobId: smsRef.id,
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
            delivery: "email_already_exists" as const,
          };
        }
        if (delivery === "no_recipient") {
          return {
            bookingId: payload.bookingId,
            taxiNumber: payload.taxiNumber,
            delivery: "no_recipient" as const,
          };
        }
        if (delivery === "email_pending") {
          const recipientEmail = operationSnapshot.get("recipientEmail");
          const displayId = operationSnapshot.get("bookingDisplayId");
          if (
            typeof recipientEmail !== "string" ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail) ||
            typeof displayId !== "string" ||
            !displayId
          ) {
            throw new HttpsError("internal", "The pending taxi email record is invalid.");
          }

          return {
            bookingId: payload.bookingId,
            taxiNumber: payload.taxiNumber,
            delivery: "email_pending" as const,
            recipientEmail,
            displayId,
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
          delivery: "unchanged" as const,
        };
      }

      const customerPhone = getBookingSmsPhone(booking);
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

        return {
          bookingId: payload.bookingId,
          taxiNumber: payload.taxiNumber,
          delivery: "sms_queued" as const,
          jobId: smsRef.id,
        };
      }

      const recipientEmail =
        booking.bookingSource !== "call_booking" ? getValidBookingEmail(booking) : null;
      transaction.update(bookingRef, bookingUpdate);

      if (recipientEmail) {
        transaction.set(operationRef, {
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
        });
        return {
          bookingId: payload.bookingId,
          taxiNumber: payload.taxiNumber,
          delivery: "email_pending" as const,
          recipientEmail,
          displayId,
        };
      }

      transaction.set(operationRef, {
        purpose: "taxi_update",
        bookingId: payload.bookingId,
        bookingDisplayId: displayId,
        taxiNumber: payload.taxiNumber,
        requestId: payload.requestId,
        delivery: "no_recipient",
        createdByUid: uid,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return {
        bookingId: payload.bookingId,
        taxiNumber: payload.taxiNumber,
        delivery: "no_recipient" as const,
      };
    });

    if (transactionResult.delivery !== "email_pending") {
      logger.info("Booking taxi update processed", {
        adminUid: uid,
        bookingId: payload.bookingId,
        requestId: payload.requestId,
        delivery: transactionResult.delivery,
        jobId: transactionResult.jobId,
      });
      return transactionResult;
    }

    try {
      await sendTaxiNumberUpdateEmail(
        payload.bookingId,
        transactionResult.displayId,
        transactionResult.recipientEmail,
        payload.taxiNumber,
        payload.requestId,
      );
    } catch (error) {
      logger.error("Taxi number update email failed", {
        bookingId: payload.bookingId,
        requestId: payload.requestId,
        error: error instanceof Error ? error.message : "Unknown Resend error.",
      });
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
      bookingId: payload.bookingId,
      taxiNumber: payload.taxiNumber,
      delivery: "email_sent" as const,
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

  await getDb().runTransaction(async (transaction) => {
    const bookingSnapshot = await transaction.get(bookingRef);

    if (!bookingSnapshot.exists) {
      logger.warn("Checkout completed for missing booking", { bookingId, sessionId: session.id });
      return;
    }

    const currentStatus = bookingSnapshot.get("status") as BookingStatus | undefined;
    const nextStatus = currentStatus === "payment_pending" ? status : currentStatus ?? status;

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
      updatedAt: FieldValue.serverTimestamp(),
    });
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
  });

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
  await recordOperationalEvent({
    id: `taxi:${bookingRef.id}:online_payment_captured`,
    eventType: "online_payment_captured",
    bookingId: bookingRef.id,
    eventAt: capturedAt,
    analyticsSessionId,
    amountCents: paymentIntent.amount_received,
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
  await recordOperationalEvent({
    id: `taxi:${bookingRef.id}:online_payment_refunded:${refund.id}`,
    eventType: "online_payment_refunded",
    bookingId: bookingRef.id,
    eventAt: refundedAt,
    analyticsSessionId,
    amountCents: refund.amount,
    currency: refund.currency?.toUpperCase() ?? CURRENCY,
  });

  const bookingSnapshot = await bookingRef.get();
  const amountCents = refund.amount;
  if (!bookingSnapshot.exists || typeof amountCents !== "number" || amountCents <= 0) {
    logger.warn("Refund SMS skipped because booking data or refund amount is unavailable", {
      bookingId: bookingRef.id,
      refundId: refund.id,
    });
    return;
  }

  const booking = bookingSnapshot.data() as BookingRecord;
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
) {
  const bookingRef = getDb().collection("bookings").doc(bookingId);
  const publicStatusRef = getDb().collection("bookingStatuses").doc(bookingId);
  const smsJobRef = getDb().collection("smsJobs").doc(`booking-status-${bookingId}-${status}`);
  const phone = getBookingSmsPhone(booking);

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
        buildBookingStatusMessage(booking, status),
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

    if (!phone) return "skipped_invalid_phone" as const;
    return existingJob.exists ? "already_exists" as const : "queued" as const;
  });

  if (!phone) {
    logger.warn("Booking status SMS skipped: invalid phone number.", { bookingId, status });
  } else {
    logger.info("Booking status SMS ensured.", { bookingId, status, jobId: smsJobRef.id });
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
) {
  return persistAdminStatusWithSms(
    bookingId,
    booking,
    "completed",
    paymentStatus,
    extraFields,
    adminUid,
  );
}

export const updateFareSettings = onCall(
  {
    region: REGION,
  },
  async (request) => {
    await assertAdmin(request.auth?.uid);
    const fareConfig = readFareConfigUpdate(request.data);

    await getDb()
      .collection(FARE_CONFIG_COLLECTION)
      .doc(FARE_CONFIG_DOCUMENT_ID)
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
      ...fareConfig,
    });

    return fareConfig;
  },
);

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
    secrets: [googleMapsServerApiKey, stripeSecretKey, resendApiKey],
  },
  async (request) => {
    const payload = readBookingPayload(request.data);
    const { analyticsSessionId, ...bookingPayload } = payload;
    const routeMetrics = await fetchRouteMetrics(
      payload.pickup,
      payload.stops,
      payload.destination,
    );
    const fareConfig = await getFareConfig();
    const airportDirection = validateAndDeriveAirport(payload);
    const fareBreakdown = calculateFare(
      routeMetrics.distanceKm,
      payload,
      fareConfig,
      airportDirection,
    );
    const fare = fareBreakdown.finalFareCents / 100;
    const amountCents = fareBreakdown.finalFareCents;
    if (
      payload.clientEstimatedFareCents !== null &&
      payload.clientEstimatedFareCents !== amountCents
    ) {
      logger.warn("Client/server fare mismatch", {
        clientEstimatedFareCents: payload.clientEstimatedFareCents,
        serverFareCents: amountCents,
        airportDirection,
      });
    }
    const bookingRef = getDb().collection("bookings").doc();
    const customerCancelToken = createCustomerCancelToken();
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
    const fullRouteLabels = [
      payload.pickup.label,
      ...payload.stops.map((stop) => stop.label),
      payload.destination.label,
    ].join(" → ");
    // Stripe caps product descriptions, so summarize long multi-stop routes.
    const routeSummary =
      fullRouteLabels.length <= 800
        ? fullRouteLabels
        : `${payload.pickup.label} → +${payload.stops.length} stops → ${payload.destination.label}`;

    if (payload.paymentMethod === "online") {
      const stripe = getStripeClient();
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        success_url: getReturnUrl(bookingRef.id),
        cancel_url: getCancelUrl(bookingRef.id),
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: CURRENCY.toLowerCase(),
              unit_amount: amountCents,
              product_data: {
                name: `${payload.vehicle} ride`,
                description: `${routeSummary} - ${servicePreferences}`,
              },
            },
          },
        ],
        metadata: {
          bookingId: bookingRef.id,
        },
        payment_intent_data: {
          capture_method: "manual",
          metadata: {
            bookingId: bookingRef.id,
          },
        },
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

    // Generated after Stripe so a checkout failure (which throws above) never burns a number.
    const displayId = await generateDisplayBookingId();
    const bookingCreatedAt = new Date();
    const bookingRecord: BookingRecord = {
      ...bookingPayload,
      status,
      paymentStatus,
      fare,
      currency: CURRENCY,
      routeDistanceKm: routeMetrics.distanceKm,
      routeDurationText: routeMetrics.durationText,
      pricingVersion: "v3",
      airportDirection,
      fareBreakdown,
      displayId,
      stripeCheckoutSessionId,
      stripePaymentIntentId,
      customerCancelToken,
      amountCents,
    };
    const bookingSmsPhone = getBookingSmsPhone(bookingRecord);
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
    const batch = getDb().batch();

    batch.set(bookingRef, {
      ...bookingRecord,
      createdAt: Timestamp.fromDate(bookingCreatedAt),
      updatedAt: Timestamp.fromDate(bookingCreatedAt),
    });
    batch.set(getDb().collection("bookingStatuses").doc(bookingRef.id), {
      status,
      paymentStatus,
      paymentMethod: payload.paymentMethod,
      updatedAt: FieldValue.serverTimestamp(),
    });
    if (bookingSmsRef && bookingSmsJob) {
      batch.set(bookingSmsRef, {
        ...bookingSmsJob,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else {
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
      currency: CURRENCY,
    });

    await batch.commit();
    if (analyticsSessionId) {
      await reconcileAttribution(requestOperationalEventId).catch((error) => {
        logger.warn("Initial booking attribution remains pending", {
          bookingId: bookingRef.id,
          error: serializeStripeError(error),
        });
      });
    }
    await trySendAdminBookingEmail(bookingRef.id, bookingRecord);
    await trySendCustomerBookingEmail(bookingRef.id, bookingRecord);

    logger.info("Booking request created", {
      bookingId: bookingRef.id,
      paymentMethod: payload.paymentMethod,
      sessionId: stripeCheckoutSessionId,
      amountCents,
    });

    return {
      bookingId: bookingRef.id,
      displayId,
      checkoutUrl,
      status,
      paymentStatus,
      paymentMethod: payload.paymentMethod,
      fare,
      currency: CURRENCY,
      routeDistanceKm: routeMetrics.distanceKm,
      routeDurationText: routeMetrics.durationText,
      fareBreakdown,
      cancelToken: customerCancelToken,
    };
  },
);

export const cancelBooking = onCall(
  {
    region: REGION,
    secrets: [stripeSecretKey],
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

    await getDb().runTransaction(async (transaction) => {
      const latestSnapshot = await transaction.get(bookingRef);

      if (!latestSnapshot.exists) {
        throw new HttpsError("not-found", "Booking not found.");
      }

      const latestStatus = latestSnapshot.get("status") as BookingStatus | undefined;
      const latestPaymentStatus = latestSnapshot.get("paymentStatus") as
        | BookingPaymentStatus
        | undefined;
      const existingCancellationSms = await transaction.get(cancellationSmsRef);

      if (latestStatus === "cancelled") {
        if (!existingCancellationSms.exists && cancellationSmsJob) {
          transaction.set(cancellationSmsRef, {
            ...cancellationSmsJob,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
        return;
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
    });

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
    secrets: [stripeSecretKey, resendApiKey],
  },
  async (request) => {
    await assertAdmin(request.auth?.uid);

    const { bookingId, status } = readUpdateBookingStatusPayload(request.data);
    const bookingRef = getDb().collection("bookings").doc(bookingId);
    const bookingSnapshot = await bookingRef.get();

    if (!bookingSnapshot.exists) {
      throw new HttpsError("not-found", "Booking not found.");
    }

    const booking = bookingSnapshot.data() as BookingRecord;
    const isPayToDriver =
      booking.paymentMethod === "pay_to_driver" || booking.paymentStatus === "pay_to_driver";

    if (booking.status === status && status !== "completed") {
      return {
        bookingId,
        status: booking.status,
        paymentStatus: booking.paymentStatus,
      };
    }

    if (isPayToDriver) {
      if (status === "completed") {
        return persistCompletedStatusWithSms(
          bookingId,
          booking,
          "pay_to_driver",
          {
            paymentMethod: booking.paymentMethod,
          },
          request.auth!.uid,
        );
      }
      const result = await persistAdminStatusWithSms(
        bookingId,
        booking,
        status,
        "pay_to_driver",
        {
          paymentMethod: booking.paymentMethod,
        },
        request.auth!.uid,
      );
      if (status === "accepted") {
        await trySendBookingConfirmedEmail(bookingId, booking);
      }
      return result;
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
        return persistCompletedStatusWithSms(
          bookingId,
          booking,
          "captured",
          {
            paymentMethod: "online",
            capturedAt: FieldValue.serverTimestamp(),
          },
          request.auth!.uid,
        );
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

        return persistCompletedStatusWithSms(
          bookingId,
          booking,
          "captured",
          {
            paymentMethod: "online",
            stripePaymentIntentId: paymentIntent.id,
            capturedAt: FieldValue.serverTimestamp(),
          },
          request.auth!.uid,
        );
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

      return persistAdminStatusWithSms(
        bookingId,
        booking,
        status,
        "authorization_cancelled",
        {
          paymentMethod: "online",
          authorizationCancelledAt: FieldValue.serverTimestamp(),
        },
        request.auth!.uid,
      );
    }

    if (booking.paymentStatus !== "authorized" && booking.paymentStatus !== "captured") {
      throw new HttpsError("failed-precondition", "Payment must be authorized before dispatch.");
    }

    const result = await persistAdminStatusWithSms(
      bookingId,
      booking,
      status,
      booking.paymentStatus,
      {
        paymentMethod: "online",
      },
      request.auth!.uid,
    );
    if (status === "accepted") {
      await trySendBookingConfirmedEmail(bookingId, booking);
    }
    return result;
  },
);

export const stripeWebhook = onRequest(
  {
    region: REGION,
    secrets: [stripeSecretKey, stripeWebhookSecret],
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
