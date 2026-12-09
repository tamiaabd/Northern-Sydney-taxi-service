"use client";

import {
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  Bell,
  CalendarClock,
  CarTaxiFront,
  CheckCircle2,
  ChevronDown,
  CircleDollarSign,
  ClipboardList,
  Clock,
  Pencil,
  Copy,
  Globe2,
  History,
  Home,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  Navigation,
  Phone,
  Search,
  ShieldCheck,
  Users,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  FormEvent,
  PointerEvent,
  ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from "firebase/auth";
import type { User } from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  startAfter,
  where,
} from "firebase/firestore";
import type { QueryDocumentSnapshot } from "firebase/firestore";
import {
  WEBSITE_IDS,
  WEBSITES,
  DEFAULT_WEBSITE_ID,
  isWebsiteId,
  resolveWebsiteLabel,
  type WebsiteId,
} from "@/features/websites/websites";
import {
  buildBookingDirectionsUrl,
  createDispatchRequestId,
  formatBookingPickupAt,
  formatBookingReceivedAt,
  getBookingCreatedAtMs,
  getPlaceText,
  matchesBookingSearch,
  resolveBookingWebsiteId,
  statusLabels,
  statusStyles,
  visibleBookingRecords,
} from "@/features/admin/lib/admin-bookings";
import {
  buildDatesQuery,
  compareByCalendarTime,
  getBookingCalendarTime,
  getBookingDateKey,
  getBookingQueue,
  getPickupCountdown,
  parseDatesParam,
  selectionBounds,
  selectionMatches,
  todayDateKey,
  type BookingQueue,
  type DateSelection,
  type PickupCountdownTone,
} from "@/features/admin/lib/booking-calendar";
import { formatContactPhone, getContactDialNumber } from "@/features/admin/lib/contact-phone";
import { useBookingsInDateRange } from "@/features/admin/hooks/use-bookings-in-date-range";
import {
  useCloseMissingDetail,
  useMobileDetailRoute,
} from "@/features/admin/hooks/use-mobile-detail-route";
import { useUnreadMessageCount } from "@/features/admin/hooks/use-unread-message-count";
import { AdminBookingCalendar } from "@/features/admin/components/admin-booking-calendar";
import { AdminFilterSelect } from "@/features/admin/components/admin-filter-select";
import { BookingDateFilter } from "@/features/admin/components/booking-date-filter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AdminContentEditor } from "@/features/admin/components/admin-content-editor";
import { AdminAnalytics } from "@/features/admin/components/admin-analytics";
import { AdminFareControl } from "@/features/admin/components/admin-fare-control";
import { AdminVeloraFareControl } from "@/features/admin/components/admin-velora-fare-control";
import { WebsiteBadge } from "./website-badge";
import { AdminMessages } from "@/features/admin/components/admin-messages";
import { AdminArrivalForm } from "./admin-arrival-form";
import {
  AdminBookingEditDialog,
  canEditBooking,
  getBookingEditNotice,
} from "@/features/admin/components/admin-booking-edit-dialog";
import {
  getEmailNotice,
  getNotificationNotice,
  useNotificationChoice,
} from "@/features/admin/components/admin-notification-choice";
import { AdminSmsPanel } from "@/features/admin/components/admin-sms-panel";
import { AdminBookingRecipients } from "@/features/admin/components/admin-booking-recipients";
import { toSydneyDateTimeLocalValue } from "@/features/booking/lib/fare-config";
import { normalizePhoneNumber } from "@/features/booking/lib/phone-number";
import { getClientAuth, getClientDb, isFirebaseConfigured } from "@/lib/firebase";
import { cn } from "@/lib/utils";
import type {
  AssignBookingRiderResult,
  BookingPaymentStatus,
  BookingRecord,
  BookingStatus,
  DispatchBookingStatus,
  UpdateBookingDetailsResult,
  UpdateBookingTaxiResult,
} from "@/features/booking/types/booking";

const bookingStatuses: DispatchBookingStatus[] = [
  "pending",
  "accepted",
  "rejected",
  "completed",
  "cancelled",
  "tomorrow",
  "future",
];

const BOOKINGS_PAGE_SIZE = 100;
const COPIED_MESSAGE_TIMEOUT = 2200;
const COPY_HOLD_DURATION = 650;
const FULL_BOOKING_COPY_HEADING = "New Northern Silver Taxi Sydney booking request";
const JOB_COPY_HEADING = "Northern Silver Taxi Sydney – Job";

const ACTIVE_DISPATCH_STATUSES = new Set<BookingStatus>([
  "pending",
  "accepted",
  "tomorrow",
  "future",
]);
const distanceBandLabels: Record<string, string> = {
  up_to_12_km: "≤12.0 km (legacy)",
  over_12_km: ">12.0 km (legacy)",
  under_12_km: "<12.0 km",
  up_to_20_km: "≤20.0 km",
  over_20_to_35_km: ">20-35 km",
  over_35_to_60_km: ">35-60 km",
  over_60_km: ">60 km",
};

interface StableDispatchRequest {
  key: string;
  requestId: string;
}

interface StableTaxiRequest extends StableDispatchRequest {
  sendSms: boolean;
  sendEmail: boolean;
}

interface StableRefundRequest {
  key: string;
  requestId: string;
  sendSms: boolean;
  sendEmail: boolean;
}

function getRiderAssignmentNotice(result: AssignBookingRiderResult) {
  if (result.smsNotification === "queued") {
    return "Rider assigned and the job SMS was queued.";
  }
  if (result.smsNotification === "already_exists") {
    return "Rider assigned; this job SMS was already queued.";
  }
  return "This rider number is already assigned to the booking.";
}

function getTaxiUpdateNotice(result: UpdateBookingTaxiResult) {
  const emailNotice = getEmailNotice(result.emailNotification);

  switch (result.delivery) {
    case "sms_queued":
      return `Taxi number updated and the customer SMS was queued. ${emailNotice}`.trim();
    case "sms_already_exists":
      return `Taxi number updated; the customer SMS was already queued. ${emailNotice}`.trim();
    case "email_sent":
      return "Taxi number updated and emailed to the customer.";
    case "email_already_exists":
      return "Taxi number updated; the customer email was already sent.";
    case "no_recipient":
      return "Taxi number updated, but the customer has no valid phone number or email.";
    case "no_notification":
      return "Taxi number updated. No message was sent.";
    case "unchanged":
      return "This taxi number is already assigned to the booking.";
  }
}

type BookingFilter = "all" | BookingQueue;
export type AdminPageView = "home" | "bookings" | "call-bookings" | "calendar" | "messages" | "fare" | "analytics" | "content" | "history" | "profile";
type BookingHubView = "all" | "website" | "call" | "recipients";
/** Website scope, independent of the status and call/website filters. */
type WebsiteFilter = "all" | WebsiteId;

const localWebsiteLinks = [
  { href: "https://silver-cab-sydney-2026.web.app/admin/content", label: "Silver Cab Sydney Content" },
  { href: "https://silver-cab-sydney-2026.web.app/admin/analytics", label: "Silver Cab Sydney Analytics" },
  { href: "https://velorachauffeurhirecars.com.au/admin/content", label: "Velora Hire Cars Content" },
  { href: "https://velorachauffeurhirecars.com.au/admin/analytics", label: "Velora Hire Cars Analytics" },
  { href: "https://velorachauffeurhirecars.com.au/admin/legacy", label: "Velora Booking History" },
];

const countdownStyles: Record<PickupCountdownTone, string> = {
  late: "border-red-200 bg-red-50 text-red-900",
  soon: "border-amber-200 bg-amber-50 text-amber-900",
  later: "border-slate-200 bg-slate-50 text-slate-600",
};

const adminDestinations: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/admin", label: "Home", icon: Home },
  { href: "/admin/bookings", label: "Bookings", icon: ClipboardList },
  { href: "/admin/call-bookings", label: "Call bookings", icon: Phone },
  { href: "/admin/messages", label: "Messages", icon: MessageSquare },
  { href: "/admin/fare", label: "Fare adjustment", icon: CircleDollarSign },
  { href: "/admin/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/admin/content", label: "Web content", icon: Globe2 },
  { href: "/admin/history", label: "History", icon: History },
  { href: "/admin/profile", label: "Profile", icon: UserRound },
];

const bookingFilters: { value: BookingFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "ready_now", label: "Ready now" },
  { value: "tomorrow", label: "Tomorrow" },
  { value: "future", label: "Future" },
];

const websiteFilters: { value: WebsiteFilter; label: string }[] = [
  { value: "all", label: "All websites" },
  ...WEBSITE_IDS.map((id) => ({ value: id as WebsiteFilter, label: WEBSITES[id].label })),
];

const WEBSITE_FILTER_STORAGE_KEY = "silver-taxi-sydney-admin-website-filter";
const WEBSITE_FILTER_CHANGE_EVENT = "silver-taxi-sydney-admin-website-filter-change";
const DEFAULT_WEBSITE_FILTER: WebsiteFilter = "all";

function isWebsiteFilter(value: unknown): value is WebsiteFilter {
  return value === "all" || isWebsiteId(value);
}

/**
 * Whether a website filter can be pushed down into the Firestore query.
 *
 * Only websites whose records are all tagged qualify. Northern's pre-rollout
 * bookings have no websiteId field at all, and Firestore cannot match a missing
 * field, so Northern is filtered in memory instead — lossless in practice because
 * it is the high-volume website and dominates the loaded window anyway.
 *
 * Pushing the newer, lower-volume websites down matters: the live subscription is
 * capped at BOOKINGS_PAGE_SIZE, so their bookings could otherwise be pushed out
 * of the window entirely and the filter would look empty.
 */
function canScopeQueryToWebsite(value: WebsiteFilter): value is WebsiteId {
  return value !== "all" && value !== DEFAULT_WEBSITE_ID;
}

function readPersistedWebsiteFilter(): WebsiteFilter {
  if (typeof window === "undefined") {
    return DEFAULT_WEBSITE_FILTER;
  }

  try {
    const stored = window.localStorage.getItem(WEBSITE_FILTER_STORAGE_KEY);
    return isWebsiteFilter(stored) ? stored : DEFAULT_WEBSITE_FILTER;
  } catch {
    return DEFAULT_WEBSITE_FILTER;
  }
}

function getDefaultWebsiteFilterSnapshot() {
  return DEFAULT_WEBSITE_FILTER;
}

function subscribePersistedWebsiteFilter(onStoreChange: () => void) {
  if (typeof window === "undefined") {
    return () => {};
  }

  function handleStorageChange(event: StorageEvent) {
    if (event.key === WEBSITE_FILTER_STORAGE_KEY) {
      onStoreChange();
    }
  }

  window.addEventListener("storage", handleStorageChange);
  window.addEventListener(WEBSITE_FILTER_CHANGE_EVENT, onStoreChange);

  return () => {
    window.removeEventListener("storage", handleStorageChange);
    window.removeEventListener(WEBSITE_FILTER_CHANGE_EVENT, onStoreChange);
  };
}

function writePersistedWebsiteFilter(websiteFilter: WebsiteFilter) {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(WEBSITE_FILTER_STORAGE_KEY, websiteFilter);
    window.dispatchEvent(new Event(WEBSITE_FILTER_CHANGE_EVENT));
  } catch {
    // Ignore storage errors (private mode, quota, etc.).
  }
}

const BOOKING_FILTER_STORAGE_KEY = "silver-taxi-sydney-admin-filter";
const BOOKING_FILTER_CHANGE_EVENT = "silver-taxi-sydney-admin-filter-change";
const DEFAULT_BOOKING_FILTER: BookingFilter = "all";

function isBookingFilter(value: unknown): value is BookingFilter {
  return (
    typeof value === "string" &&
    bookingFilters.some((option) => option.value === value)
  );
}

function readPersistedBookingFilter(): BookingFilter {
  if (typeof window === "undefined") {
    return DEFAULT_BOOKING_FILTER;
  }

  try {
    const stored = window.localStorage.getItem(BOOKING_FILTER_STORAGE_KEY);
    return isBookingFilter(stored) ? stored : DEFAULT_BOOKING_FILTER;
  } catch {
    return DEFAULT_BOOKING_FILTER;
  }
}

function getDefaultBookingFilterSnapshot() {
  return DEFAULT_BOOKING_FILTER;
}

function subscribePersistedBookingFilter(onStoreChange: () => void) {
  if (typeof window === "undefined") {
    return () => {};
  }

  function handleStorageChange(event: StorageEvent) {
    if (event.key === BOOKING_FILTER_STORAGE_KEY) {
      onStoreChange();
    }
  }

  window.addEventListener("storage", handleStorageChange);
  window.addEventListener(BOOKING_FILTER_CHANGE_EVENT, onStoreChange);

  return () => {
    window.removeEventListener("storage", handleStorageChange);
    window.removeEventListener(BOOKING_FILTER_CHANGE_EVENT, onStoreChange);
  };
}

function writePersistedBookingFilter(filter: BookingFilter) {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(BOOKING_FILTER_STORAGE_KEY, filter);
    window.dispatchEvent(new Event(BOOKING_FILTER_CHANGE_EVENT));
  } catch {
    // Ignore storage errors (private mode, quota, etc.).
  }
}

const NOW_REFRESH_INTERVAL = 60_000;

/** The current time, refreshed each minute for pickup countdowns and the midnight queue rollover. */
function useNowMs() {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), NOW_REFRESH_INTERVAL);
    return () => window.clearInterval(timer);
  }, []);

  return nowMs;
}

const paymentStatusLabels: Record<BookingPaymentStatus, string> = {
  checkout_created: "Checkout started",
  authorized: "Authorized",
  expired: "Expired",
  authorization_cancelled: "Authorization released",
  capturing: "Capturing",
  captured: "Captured",
  capture_failed: "Capture failed",
  payment_failed: "Payment failed",
  pay_to_driver: "Pay to driver",
  paid_with_outbound: "Paid with outbound job",
};

function formatDateTime(value: unknown) {
  if (!value) {
    return "Not set";
  }

  if (typeof value === "string") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString();
  }

  if (value instanceof Date) {
    return value.toLocaleString();
  }

  if (
    typeof value === "object" &&
    "toDate" in value &&
    typeof value.toDate === "function"
  ) {
    return value.toDate().toLocaleString();
  }

  return "Not set";
}

function getBookingTime(booking: BookingRecord) {
  return booking.bookingType === "now" ? "Book for now" : formatDateTime(booking.scheduledAt);
}

function getPassengerPreference(booking: BookingRecord) {
  const passengerCount = booking.passengerCount ?? 1;
  const passengerPreference = booking.bookFullVehicle
    ? "Full vehicle"
    : `${passengerCount} passenger${passengerCount === 1 ? "" : "s"}`;
  const luggage = booking.luggage ?? 0;
  const preference = `${passengerPreference}, ${luggage} bag${luggage === 1 ? "" : "s"}`;

  return booking.babySeat ? `${preference}, baby seat` : preference;
}

function getPaymentMethodLabel(paymentMethod: BookingRecord["paymentMethod"]) {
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

function getBookingPaymentLabel(booking: BookingRecord) {
  if (booking.callBookingPaymentType === "cash") return "Cash (pay to driver)";
  if (booking.callBookingPaymentType === "card") return "Card (pay to driver)";
  if (booking.callBookingPaymentType === "cabcharge") return "Cabcharge (pay to driver)";
  return getPaymentMethodLabel(booking.paymentMethod);
}

function getBookingSourceLabel(booking: BookingRecord) {
  return booking.bookingSource === "call_booking" ? "Call booking" : "Website booking";
}

/**
 * Which website a booking came from.
 *
 * Independent of `getBookingSourceLabel`, which says call vs website. A Silver
 * Cab phone booking is a "Call booking" from "Silver Cab Sydney".
 *
 * Returns null when the origin is genuinely unknown so the UI can say so rather
 * than guess — see resolveWebsiteId for why untagged records are only treated as
 * Northern before the rollout cutoff.
 */
function getBookingWebsiteId(booking: BookingRecord): WebsiteId | null {
  return resolveBookingWebsiteId(booking);
}

function getBookingWebsiteLabel(booking: BookingRecord) {
  return resolveWebsiteLabel(booking.websiteId, getBookingCreatedAtMs(booking));
}

function getTripTypeLabel(booking: BookingRecord) {
  if (booking.tripLeg === "outbound") return "Return trip – outbound job";
  if (booking.tripLeg === "return") return "Return trip – return job";
  return booking.isReturn ? "Return" : "One way";
}

/**
 * What this job pays: the one-way fare for either job of a split return trip,
 * otherwise the booking fare.
 */
function getJobFare(booking: BookingRecord) {
  return typeof booking.jobFareCents === "number" ? booking.jobFareCents / 100 : booking.fare;
}

function getFareFacts(booking: BookingRecord): InfoBlockProps[] {
  return [
    {
      icon: CheckCircle2,
      label: booking.tripLeg ? "Job fare" : "Fare",
      value: `$${formatMoney(getJobFare(booking), booking.currency)}`,
      detail:
        booking.tripLeg === "outbound"
          ? `One way · customer total $${formatMoney(booking.fare, booking.currency)} for both trips`
          : booking.tripLeg === "return"
            ? "One way · half of the return-trip total"
            : booking.fixedPrice
              ? "Fixed price"
              : "Metered estimate",
    },
    {
      icon: CheckCircle2,
      label: "Payment",
      value: booking.paymentStatus ? paymentStatusLabels[booking.paymentStatus] : "Not available",
      detail:
        booking.paymentStatus === "pay_to_driver"
          ? "Collected by driver"
          : booking.paymentStatus === "paid_with_outbound"
            ? `Card payment held on ${booking.linkedDisplayId ?? "the outbound booking"}`
            : booking.captureDeadline
              ? `Capture by ${formatDateTime(booking.captureDeadline)}`
              : booking.stripePaymentIntentId ?? "Stripe intent pending",
    },
    {
      icon: MapPin,
      label: "Distance",
      value: booking.routeMetricsStatus === "unavailable" ? "Unavailable" : `${booking.routeDistanceKm.toFixed(1)} km`,
      detail:
        booking.routeMetricsStatus === "unavailable"
          ? "Manual fare"
          : booking.routeDurationText ?? "Duration unavailable",
    },
  ];
}

function getTripFacts(booking: BookingRecord): InfoBlockProps[] {
  return [
    { icon: Phone, label: "Vehicle", value: booking.vehicle },
    {
      icon: Users,
      label: "Passengers",
      value: getPassengerPreference(booking),
      detail: booking.bookFullVehicle ? "Whole vehicle reserved" : undefined,
    },
    {
      icon: ClipboardList,
      label: "Trip type",
      value: getTripTypeLabel(booking),
      detail: getBookingSourceLabel(booking),
    },
  ];
}

function getOptionalText(value: string) {
  return value.trim() || "None";
}

function formatMoney(amount: number, currency: string) {
  return `${amount.toFixed(2)} ${currency}`;
}

function formatFareCents(cents: number) {
  return (cents / 100).toFixed(2);
}

function formatRouteMetrics(booking: BookingRecord) {
  if (booking.routeMetricsStatus === "unavailable") {
    return "Route unavailable — manual fare";
  }

  const distance = `${booking.routeDistanceKm.toFixed(1)} km`;

  return booking.routeDurationText ? `${distance}, ${booking.routeDurationText}` : distance;
}

function formatBookingCopyTime(booking: BookingRecord) {
  if (booking.bookingType === "now") {
    return "Book for now";
  }

  if (!booking.scheduledAt) {
    return "Not provided";
  }

  return booking.scheduledAt.replace("T", " ");
}

function formatReturnCopyTime(booking: BookingRecord) {
  return booking.returnTrip?.scheduledAt
    ? booking.returnTrip.scheduledAt.replace("T", " ")
    : "Arrange with customer";
}

function getReturnCopyFields(booking: BookingRecord): BookingCopyField[] {
  // A split return trip is two jobs; each copy describes only its own leg.
  if (booking.tripLeg) {
    return booking.linkedDisplayId ? [["Linked Job", booking.linkedDisplayId]] : [];
  }
  if (!booking.isReturn) return [];

  return [
    ["Return Time", formatReturnCopyTime(booking)],
    ...(booking.returnTrip
      ? ([
          ["Return Pickup", booking.returnTrip.pickup.address],
          ["Return Drop-off", booking.returnTrip.destination.address],
        ] as BookingCopyField[])
      : []),
  ];
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

type BookingCopyField = readonly [label: string, value: string];

function getAdminBookingCopyFields(booking: BookingRecord): BookingCopyField[] {
  return [
    ["Booking ID", booking.displayId ?? booking.id],
    ["Internal ID", booking.id],
    ["Booking source", getBookingSourceLabel(booking)],
    ["Website", getBookingWebsiteLabel(booking)],
    ["Trip type", getTripTypeLabel(booking)],
    ["Status", booking.status],
    ["Payment status", booking.paymentStatus ?? "Not available"],
    ["Payment method", getBookingPaymentLabel(booking)],
    ["Fare", formatMoney(getJobFare(booking), booking.currency)],
    ...(booking.tripLeg === "outbound"
      ? ([["Customer total (both trips)", formatMoney(booking.fare, booking.currency)]] as BookingCopyField[])
      : []),
    ["Route", formatRouteMetrics(booking)],
    ["Pickup", booking.pickup.address],
    ...(booking.stops ?? []).map(
      (stop, index): BookingCopyField => [`Stop ${index + 1}`, stop.address],
    ),
    ["Destination", booking.destination.address],
    ["Pickup time", formatBookingCopyTime(booking)],
    ...getReturnCopyFields(booking),
    ["Customer", booking.contact.name || "Contact details not provided"],
    ["Phone", formatContactPhone(booking.contact)],
    ["Vehicle", booking.vehicle],
    ["Passengers", getPassengerPreference(booking)],
    ["Fixed price", booking.fixedPrice ? "Yes" : "No"],
    ["Notes", getOptionalText(booking.notes)],
  ];
}

function getAdminJobCopyFields(booking: BookingRecord): BookingCopyField[] {
  const pickupTime: BookingCopyField[] =
    booking.bookingType === "later" && booking.scheduledAt
      ? [["Pickup Time", formatBookingCopyTime(booking)]]
      : [];

  return [
    ["Booking Source", getBookingSourceLabel(booking)],
    ["Website", getBookingWebsiteLabel(booking)],
    ["Customer Name", booking.contact.name || "Contact details not provided"],
    ["Pickup", booking.pickup.address],
    ["Drop-off", booking.destination.address],
    ...pickupTime,
    ["Vehicle Type", booking.vehicle],
    ["Trip Type", getTripTypeLabel(booking)],
    ...getReturnCopyFields(booking),
    ["Contact Number", formatContactPhone(booking.contact)],
    ["Fare", formatMoney(getJobFare(booking), booking.currency)],
  ];
}

function buildBookingCopyText(fields: BookingCopyField[], heading: string) {
  return [
    heading,
    "",
    ...fields.map(([label, value]) => `${label}: ${value}`),
  ].join("\n");
}

function buildBookingCopyHtml(fields: BookingCopyField[], heading: string) {
  const rows = fields
    .map(
      ([label, value]) => `
        <tr>
          <th align="left" style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:#334155;width:160px">${escapeHtml(label)}</th>
          <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:#0f172a">${escapeHtml(value)}</td>
        </tr>`,
    )
    .join("");

  return `
    <div style="font-family:Arial,sans-serif;line-height:1.5;color:#0f172a">
      <h1 style="font-size:20px;margin:0 0 16px">${escapeHtml(heading)}</h1>
      <table style="border-collapse:collapse;width:100%;max-width:720px;border:1px solid #e5e7eb">
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

async function copyBookingToClipboard(booking: BookingRecord, includeAllDetails = false) {
  const fields = includeAllDetails ? getAdminBookingCopyFields(booking) : getAdminJobCopyFields(booking);
  const heading = includeAllDetails ? FULL_BOOKING_COPY_HEADING : JOB_COPY_HEADING;
  const text = buildBookingCopyText(fields, heading);
  const html = buildBookingCopyHtml(fields, heading);

  if (
    "clipboard" in navigator &&
    "write" in navigator.clipboard &&
    typeof ClipboardItem !== "undefined"
  ) {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob([text], { type: "text/plain" }),
      }),
    ]);
    return;
  }

  if (!("clipboard" in navigator)) {
    throw new Error("Clipboard is not available in this browser.");
  }

  await navigator.clipboard.writeText(text);
}

function isClosedStatus(status: BookingStatus) {
  return status === "completed" || status === "cancelled" || status === "rejected";
}

function isClosedBooking(booking: BookingRecord) {
  return isClosedStatus(booking.status);
}

const pageTitles: Record<AdminPageView, string> = {
  home: "Admin dashboard",
  bookings: "All bookings",
  "call-bookings": "Call bookings",
  calendar: "Booking calendar",
  messages: "Messages",
  fare: "Fare adjustment",
  analytics: "Analytics",
  content: "Website content",
  history: "Booking history",
  profile: "Admin profile",
};

export function AdminDashboard({ view = "home" }: { view?: AdminPageView }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminChecked, setAdminChecked] = useState(false);
  const [liveBookings, setLiveBookings] = useState<BookingRecord[]>([]);
  const [olderBookings, setOlderBookings] = useState<BookingRecord[]>([]);
  const [olderCursor, setOlderCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [hasOlderBookings, setHasOlderBookings] = useState(false);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const filter = useSyncExternalStore(
    subscribePersistedBookingFilter,
    readPersistedBookingFilter,
    getDefaultBookingFilterSnapshot,
  );
  const websiteFilter = useSyncExternalStore(
    subscribePersistedWebsiteFilter,
    readPersistedWebsiteFilter,
    getDefaultWebsiteFilterSnapshot,
  );
  // Which website scope the currently loaded pages were fetched under.
  const loadedWebsiteScopeRef = useRef<WebsiteFilter>(websiteFilter);
  const nowMs = useNowMs();
  const today = todayDateKey(new Date(nowMs));
  const [bookingHubView, setBookingHubView] = useState<BookingHubView>("all");
  const [callPageMode, setCallPageMode] = useState<"records" | "sms">("records");
  const [menuOpen, setMenuOpen] = useState(false);
  const [bookingSearch, setBookingSearch] = useState("");
  // Pickup-date filter for the booking list; null shows the newest-first paged list.
  // Seeded from ?dates= / ?from=&to= so the calendar can deep-link a day.
  const searchParams = useSearchParams();
  const [dateSelection, setDateSelection] = useState<DateSelection>(() =>
    parseDatesParam(searchParams.toString()),
  );
  const bookingDetail = useMobileDetailRoute("booking");
  // Home's next-pickup link selects its booking on desktop too.
  const linkedBookingIdRef = useRef(searchParams.get("booking"));
  const unreadMessageCount = useUnreadMessageCount({ enabled: isAdmin && view !== "messages" });

  function handleDateSelectionChange(next: DateSelection) {
    setDateSelection(next);
    window.history.replaceState(null, "", `${window.location.pathname}${buildDatesQuery(next)}`);
  }

  function handleFilterChange(next: BookingFilter) {
    writePersistedBookingFilter(next);
  }

  function handleWebsiteFilterChange(next: WebsiteFilter) {
    writePersistedWebsiteFilter(next);
  }
  const [copiedBookingId, setCopiedBookingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState<DispatchBookingStatus | null>(null);
  const [riderPhone, setRiderPhone] = useState("");
  const [taxiNumber, setTaxiNumber] = useState("");
  const [assigningRiderBookingId, setAssigningRiderBookingId] = useState<string | null>(null);
  const [updatingTaxiBookingId, setUpdatingTaxiBookingId] = useState<string | null>(null);
  const [riderNotice, setRiderNotice] = useState<string | null>(null);
  const [riderError, setRiderError] = useState<string | null>(null);
  const [taxiNotice, setTaxiNotice] = useState<string | null>(null);
  const [taxiNoticeIsWarning, setTaxiNoticeIsWarning] = useState(false);
  const [taxiError, setTaxiError] = useState<string | null>(null);
  const [dispatchBookingId, setDispatchBookingId] = useState<string | null>(null);
  const [riderPhoneDefault, setRiderPhoneDefault] = useState("");
  const [taxiNumberDefault, setTaxiNumberDefault] = useState("");
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [statusNoticeIsWarning, setStatusNoticeIsWarning] = useState(false);
  const [editingBooking, setEditingBooking] = useState<BookingRecord | null>(null);
  const [isRetryingEmail, setIsRetryingEmail] = useState(false);
  const { askNotificationChoice, notificationChoiceDialog } = useNotificationChoice();
  // Closing a booking removes it from the queue (and the detail panel), so its
  // confirmation is shown above the list instead of on the booking itself.
  const [historyNotice, setHistoryNotice] = useState<string | null>(null);
  const [refundRideFare, setRefundRideFare] = useState("");
  const [isRefunding, setIsRefunding] = useState(false);
  const [refundNotice, setRefundNotice] = useState<string | null>(null);
  const [refundError, setRefundError] = useState<string | null>(null);
  const hasLoadedOlderBookingsRef = useRef(false);
  const copiedMessageTimerRef = useRef<number | null>(null);
  const copyHoldStartedAtRef = useRef<number | null>(null);
  const didCopyFullDetailsRef = useRef(false);
  const riderRequestRef = useRef<StableDispatchRequest | null>(null);
  const taxiRequestRef = useRef<StableTaxiRequest | null>(null);
  const selectedBookingIdRef = useRef<string | null>(null);
  const refundRequestRef = useRef<StableRefundRequest | null>(null);

  const auth = useMemo(() => (isFirebaseConfigured ? getClientAuth() : null), []);
  const db = useMemo(() => (isFirebaseConfigured ? getClientDb() : null), []);

  useEffect(() => {
    if (!auth) {
      return;
    }

    return onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      setIsAdmin(false);
      setAdminChecked(false);
      setLiveBookings([]);
      setOlderBookings([]);
      setOlderCursor(null);
      setHasOlderBookings(false);
      hasLoadedOlderBookingsRef.current = false;
      setSelectedBookingId(null);
      setBookingHubView("all");
      setCallPageMode("records");
      setError(null);
    });
  }, [auth]);

  useEffect(() => {
    if (!db || !user) {
      return;
    }

    const currentDb = db;
    const currentUser = user;
    let cancelled = false;

    async function checkAdmin() {
      try {
        const adminSnapshot = await getDoc(doc(currentDb, "admins", currentUser.uid));

        if (!cancelled) {
          setIsAdmin(adminSnapshot.exists());
        }
      } catch (adminError) {
        if (!cancelled) {
          setError(adminError instanceof Error ? adminError.message : "Unable to verify admin access.");
        }
      } finally {
        if (!cancelled) {
          setAdminChecked(true);
        }
      }
    }

    void checkAdmin();

    return () => {
      cancelled = true;
    };
  }, [db, user]);

  useEffect(() => {
    if (!db || !isAdmin) {
      return;
    }

    const scopedWebsiteId = canScopeQueryToWebsite(websiteFilter) ? websiteFilter : null;
    const bookingsQuery = query(
      collection(db, "bookings"),
      ...(scopedWebsiteId ? [where("websiteId", "==", scopedWebsiteId)] : []),
      orderBy("createdAt", "desc"),
      limit(BOOKINGS_PAGE_SIZE),
    );

    return onSnapshot(
      bookingsQuery,
      (snapshot) => {
        const nextBookings = visibleBookingRecords(snapshot.docs);

        // Changing the website scope changes the query, so anything paged in
        // under the previous scope no longer belongs to these results.
        if (loadedWebsiteScopeRef.current !== websiteFilter) {
          loadedWebsiteScopeRef.current = websiteFilter;
          hasLoadedOlderBookingsRef.current = false;
          setOlderBookings([]);
        }

        setLiveBookings(nextBookings);
        if (!hasLoadedOlderBookingsRef.current) {
          setOlderCursor(snapshot.docs.at(-1) ?? null);
          setHasOlderBookings(snapshot.docs.length === BOOKINGS_PAGE_SIZE);
        }
        setSelectedBookingId((currentId) => currentId ?? linkedBookingIdRef.current ?? nextBookings[0]?.id ?? null);
      },
      (snapshotError) => {
        setError(snapshotError.message);
      },
    );
  }, [db, isAdmin, websiteFilter]);

  useEffect(() => {
    return () => {
      if (copiedMessageTimerRef.current !== null) {
        window.clearTimeout(copiedMessageTimerRef.current);
      }
    };
  }, []);

  const pagedBookings = useMemo(() => {
    const liveIds = new Set(liveBookings.map((booking) => booking.id));
    return [
      ...liveBookings,
      ...olderBookings.filter((booking) => !liveIds.has(booking.id)),
    ];
  }, [liveBookings, olderBookings]);

  // A date filter swaps the paged list for a dedicated range query, so the
  // selected days are complete however far back or ahead they are.
  const isListView =
    (view === "bookings" && bookingHubView !== "recipients") ||
    view === "call-bookings" ||
    view === "history";
  const activeDateSelection = isListView ? dateSelection : null;
  const dateBounds = useMemo(() => selectionBounds(activeDateSelection), [activeDateSelection]);
  const dateRange = useBookingsInDateRange(isAdmin ? db : null, dateBounds);

  const bookings = useMemo(() => {
    if (!activeDateSelection) return pagedBookings;

    // Earliest pickup first: the order a dispatcher works through a day.
    return dateRange.bookings
      .filter((booking) => selectionMatches(activeDateSelection, getBookingDateKey(booking)))
      .sort(compareByCalendarTime);
  }, [activeDateSelection, dateRange.bookings, pagedBookings]);

  // Applied on top of the view, the call/website hub tabs, and the status filter,
  // so all of them keep composing.
  const websiteScopedBookings = useMemo(() => {
    if (websiteFilter === "all") return bookings;

    return bookings.filter((booking) => getBookingWebsiteId(booking) === websiteFilter);
  }, [bookings, websiteFilter]);

  const scopedBookings = useMemo(() => {
    if (view === "history") return websiteScopedBookings.filter(isClosedBooking);

    // Completed, cancelled and rejected bookings live only in History.
    const openBookings = websiteScopedBookings.filter((booking) => !isClosedBooking(booking));
    if (view === "call-bookings" || bookingHubView === "call") {
      return openBookings.filter((booking) => booking.bookingSource === "call_booking");
    }
    if (view === "bookings" && bookingHubView === "all") return openBookings;

    return openBookings.filter((booking) => booking.bookingSource !== "call_booking");
  }, [bookingHubView, websiteScopedBookings, view]);

  const openBookingCount = useMemo(
    () => pagedBookings.filter((booking) => !isClosedBooking(booking)).length,
    [pagedBookings],
  );
  // History has no queue filter, so it always lists everything in scope.
  const effectiveFilter: BookingFilter = view === "history" ? "all" : filter;

  const listBookings = useMemo(
    () => scopedBookings.filter((booking) => matchesBookingSearch(booking, bookingSearch)),
    [bookingSearch, scopedBookings],
  );

  const bookingQueues = useMemo(
    () => new Map(listBookings.map((booking) => [booking.id, getBookingQueue(booking, today)])),
    [listBookings, today],
  );

  const filterCounts = useMemo(() => {
    const counts: Record<BookingFilter, number> = {
      all: listBookings.length,
      ready_now: 0,
      tomorrow: 0,
      future: 0,
    };

    for (const queue of bookingQueues.values()) {
      if (queue) {
        counts[queue] += 1;
      }
    }

    return counts;
  }, [bookingQueues, listBookings.length]);

  const filteredBookings = useMemo(
    () => effectiveFilter === "all"
      ? listBookings
      : listBookings.filter((booking) => bookingQueues.get(booking.id) === effectiveFilter),
    [bookingQueues, effectiveFilter, listBookings],
  );

  // The URL decides which booking is open on phones, so back steps through them.
  if (bookingDetail.openId !== null && bookingDetail.openId !== selectedBookingId) {
    setSelectedBookingId(bookingDetail.openId);
  }

  const effectiveSelectedBookingId = useMemo(() => {
    if (filteredBookings.length === 0) {
      return null;
    }

    return filteredBookings.some((booking) => booking.id === selectedBookingId)
      ? selectedBookingId
      : filteredBookings[0].id;
  }, [filteredBookings, selectedBookingId]);

  const selectedBooking =
    filteredBookings.find((booking) => booking.id === effectiveSelectedBookingId) ?? null;

  const isBookingDetailOpen =
    bookingDetail.openId !== null && selectedBooking?.id === bookingDetail.openId;
  // Selection falls through to the next booking when one leaves the list. That is
  // fine beside the list, but a phone must not swap in another customer's job.
  const isListLoading = liveBookings.length === 0 || (activeDateSelection !== null && dateRange.loading);
  useCloseMissingDetail(
    isListView && bookingDetail.openId !== null && !isBookingDetailOpen && !isListLoading,
    bookingDetail.close,
  );

  const selectedBookingKey = selectedBooking?.id ?? null;
  const selectedRiderPhone = selectedBooking?.riderPhone ?? "";
  const selectedTaxiNumber = selectedBooking?.taxiNumber ?? "";
  const canManageSelectedDispatch = selectedBooking
    ? ACTIVE_DISPATCH_STATUSES.has(selectedBooking.status)
    : false;

  if (selectedBookingKey !== dispatchBookingId) {
    setDispatchBookingId(selectedBookingKey);
    setRiderPhoneDefault(selectedRiderPhone);
    setTaxiNumberDefault(selectedTaxiNumber);
    setRiderPhone(selectedRiderPhone);
    setTaxiNumber(selectedTaxiNumber);
    setRiderNotice(null);
    setRiderError(null);
    setTaxiNotice(null);
    setTaxiNoticeIsWarning(false);
    setTaxiError(null);
    setStatusNotice(null);
  } else {
    if (selectedRiderPhone !== riderPhoneDefault) {
      setRiderPhoneDefault(selectedRiderPhone);
      if (riderPhone === riderPhoneDefault) {
        setRiderPhone(selectedRiderPhone);
      }
    }
    if (selectedTaxiNumber !== taxiNumberDefault) {
      setTaxiNumberDefault(selectedTaxiNumber);
      if (taxiNumber === taxiNumberDefault) {
        setTaxiNumber(selectedTaxiNumber);
      }
    }
  }

  useEffect(() => {
    selectedBookingIdRef.current = selectedBookingKey;
  }, [selectedBookingKey]);

  async function handleSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!auth) {
      setError("Firebase is not configured.");
      return;
    }

    setIsSigningIn(true);
    setError(null);

    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (signInError) {
      setError(signInError instanceof Error ? signInError.message : "Unable to sign in.");
    } finally {
      setIsSigningIn(false);
    }
  }

  async function handleSignOut() {
    if (auth) {
      await signOut(auth);
    }
  }

  function handleRiderPhoneChange(value: string) {
    setRiderPhone(value);
    setRiderError(null);
    setRiderNotice(null);
    riderRequestRef.current = null;
  }

  function handleTaxiNumberChange(value: string) {
    setTaxiNumber(value);
    setTaxiError(null);
    setTaxiNotice(null);
    setTaxiNoticeIsWarning(false);
    taxiRequestRef.current = null;
  }

  async function handleAssignRider() {
    const booking = selectedBooking;
    if (!booking || !ACTIVE_DISPATCH_STATUSES.has(booking.status)) {
      return;
    }

    setRiderError(null);
    setRiderNotice(null);

    const normalizedPhone = normalizePhoneNumber(riderPhone, "AU");
    if (normalizedPhone.status !== "valid") {
      setRiderError(
        "Enter a valid Australian number such as 0412 345 678, or an international number beginning with +.",
      );
      return;
    }

    const requestKey = `${booking.id}:${normalizedPhone.e164}`;
    const currentRequest = riderRequestRef.current;
    const stableRequest =
      currentRequest?.key === requestKey
        ? currentRequest
        : { key: requestKey, requestId: createDispatchRequestId() };
    riderRequestRef.current = stableRequest;
    setAssigningRiderBookingId(booking.id);

    try {
      const { assignBookingRider } = await import("@/features/booking/lib/booking-service");
      const result = await assignBookingRider({
        bookingId: booking.id,
        riderPhone: normalizedPhone.e164,
        requestId: stableRequest.requestId,
      });

      if (riderRequestRef.current?.requestId === stableRequest.requestId) {
        riderRequestRef.current = null;
      }
      if (selectedBookingIdRef.current === booking.id) {
        setRiderPhone(result.riderPhone);
        setRiderNotice(getRiderAssignmentNotice(result));
      }
    } catch (assignmentError) {
      if (selectedBookingIdRef.current === booking.id) {
        setRiderError(
          assignmentError instanceof Error
            ? assignmentError.message
            : "Unable to assign this rider.",
        );
      }
    } finally {
      setAssigningRiderBookingId((currentId) =>
        currentId === booking.id ? null : currentId,
      );
    }
  }

  async function handleTaxiUpdate() {
    const booking = selectedBooking;
    if (!booking || !ACTIVE_DISPATCH_STATUSES.has(booking.status)) {
      return;
    }

    setTaxiError(null);
    setTaxiNotice(null);
    setTaxiNoticeIsWarning(false);

    const nextTaxiNumber = taxiNumber.trim();
    if (!nextTaxiNumber) {
      setTaxiError("Enter the new taxi number.");
      return;
    }
    if (nextTaxiNumber.length > 40) {
      setTaxiError("Taxi number must be 40 characters or fewer.");
      return;
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9 /-]{0,39}$/.test(nextTaxiNumber)) {
      setTaxiError(
        "Taxi number may contain only letters, numbers, spaces, slashes, and hyphens.",
      );
      return;
    }

    const requestKey = `${booking.id}:${nextTaxiNumber}`;
    const currentRequest = taxiRequestRef.current;
    const persistedRequestId =
      booking.taxiNumber === nextTaxiNumber &&
      typeof booking.taxiUpdateRequestId === "string" &&
      /^[A-Za-z0-9_-]{8,80}$/.test(booking.taxiUpdateRequestId)
        ? booking.taxiUpdateRequestId
        : null;
    // A retry of the same update keeps the admin's first answer instead of asking again.
    let stableRequest = currentRequest?.key === requestKey ? currentRequest : null;
    if (!stableRequest) {
      const choice =
        booking.taxiNumber === nextTaxiNumber
          ? { sendSms: false, sendEmail: false }
          : await askNotificationChoice({
              title: `Update taxi number to ${nextTaxiNumber}?`,
              contact: booking.contact,
            });
      if (choice === null) return;
      stableRequest = {
        key: requestKey,
        requestId: persistedRequestId ?? createDispatchRequestId(),
        ...choice,
      };
    }
    taxiRequestRef.current = stableRequest;
    setUpdatingTaxiBookingId(booking.id);

    try {
      const { updateBookingTaxi } = await import("@/features/booking/lib/booking-service");
      const result = await updateBookingTaxi({
        bookingId: booking.id,
        taxiNumber: nextTaxiNumber,
        requestId: stableRequest.requestId,
        sendSms: stableRequest.sendSms,
        sendEmail: stableRequest.sendEmail,
      });

      if (taxiRequestRef.current?.requestId === stableRequest.requestId) {
        taxiRequestRef.current = null;
      }
      if (selectedBookingIdRef.current === booking.id) {
        setTaxiNumber(result.taxiNumber);
        setTaxiNotice(getTaxiUpdateNotice(result));
        setTaxiNoticeIsWarning(
          result.delivery === "no_recipient" || result.emailNotification === "failed",
        );
      }
    } catch (updateError) {
      if (selectedBookingIdRef.current === booking.id) {
        setTaxiError(
          updateError instanceof Error
            ? updateError.message
            : "Unable to update the taxi number.",
        );
      }
    } finally {
      setUpdatingTaxiBookingId((currentId) =>
        currentId === booking.id ? null : currentId,
      );
    }
  }

  async function handleStatusUpdate(status: DispatchBookingStatus) {
    if (!db || !selectedBooking || selectedBooking.status === status) {
      return;
    }

    // Releasing a card-paid outbound's authorization leaves its return leg unpaid,
    // so the server cancels that job too — make sure the dispatcher means it.
    if (
      (status === "cancelled" || status === "rejected") &&
      selectedBooking.tripLeg === "outbound" &&
      selectedBooking.paymentMethod === "online" &&
      selectedBooking.paymentStatus !== "captured" &&
      !window.confirm(
        `This releases the card payment for both trips and also cancels return job ${selectedBooking.linkedDisplayId ?? ""}. Continue?`,
      )
    ) {
      return;
    }

    const choice = await askNotificationChoice({
      title: `Mark this booking as ${statusLabels[status]}?`,
      contact: selectedBooking.contact,
      note: [
        selectedBooking.tripLeg && "Each trip of a return booking is messaged separately.",
        status === "accepted" &&
          selectedBooking.websiteId !== "velora" &&
          selectedBooking.fareEditedAt &&
          selectedBooking.tripLeg !== "return" &&
          "The selected messages will include the fare saved by dispatch.",
      ].filter(Boolean).join(" "),
    });
    if (choice === null) return;

    setUpdatingStatus(status);
    setError(null);
    setStatusNotice(null);
    setStatusNoticeIsWarning(false);
    setHistoryNotice(null);

    try {
      const { updateBookingStatus: updateBookingStatusRequest } = await import(
        "@/features/booking/lib/booking-service"
      );
      const result = await updateBookingStatusRequest(
        selectedBooking.id,
        status,
        { ...choice, requestId: createDispatchRequestId() },
      );
      const notifications = getNotificationNotice(result.smsNotification, result.emailNotification);
      setStatusNoticeIsWarning(result.emailNotification === "failed");
      if (status === "accepted") {
        setStatusNotice(`Booking accepted — ${notifications}`);
      } else if (isClosedStatus(status) && view !== "history") {
        setHistoryNotice(`Booking ${selectedBooking.displayId ?? selectedBooking.id} marked ${statusLabels[status].toLowerCase()} and moved to History — ${notifications}`);
      } else {
        setStatusNotice(`${statusLabels[status]} — ${notifications}`);
      }
    } catch (statusError) {
      setError(statusError instanceof Error ? statusError.message : "Unable to update booking status.");
    } finally {
      setUpdatingStatus(null);
    }
  }

  function handleBookingEdited(result: UpdateBookingDetailsResult) {
    setEditingBooking(null);
    setError(null);
    setStatusNotice(getBookingEditNotice(result));
    setStatusNoticeIsWarning(result.emailNotification === "failed");
  }

  async function handleRetryEmail() {
    if (!selectedBooking) return;

    setIsRetryingEmail(true);
    setError(null);
    setStatusNotice(null);
    try {
      const { resendBookingEmail } = await import("@/features/booking/lib/booking-service");
      const result = await resendBookingEmail(selectedBooking.id);
      setStatusNotice(getEmailNotice(result.emailNotification));
      setStatusNoticeIsWarning(result.emailNotification === "failed");
    } catch (retryError) {
      setError(retryError instanceof Error ? retryError.message : "Unable to resend the email.");
    } finally {
      setIsRetryingEmail(false);
    }
  }

  async function handleRefundPayment(fullRefund: boolean) {
    if (!selectedBooking || isRefunding) return;
    const remainingRideFareCents =
      selectedBooking.remainingRideFareCents ??
      Math.max(0, (selectedBooking.rideFareCents ?? 0) - (selectedBooking.rideFareRefundedCents ?? 0));
    const rideFareRefundCents = fullRefund
      ? remainingRideFareCents
      : Math.round(Number(refundRideFare) * 100);
    if (!Number.isInteger(rideFareRefundCents) || rideFareRefundCents <= 0) {
      setRefundError("Enter a positive ride-fare refund amount.");
      return;
    }
    const key = `${selectedBooking.id}:${rideFareRefundCents}:${fullRefund}`;
    if (refundRequestRef.current?.key !== key) {
      const choice = await askNotificationChoice({
        title: `Refund $${formatFareCents(rideFareRefundCents)} of the ride fare?`,
        contact: selectedBooking.contact,
      });
      if (choice === null) return;
      refundRequestRef.current = { key, requestId: createDispatchRequestId(), ...choice };
    }
    const { requestId, sendSms, sendEmail } = refundRequestRef.current;
    setIsRefunding(true);
    setRefundError(null);
    setRefundNotice(null);
    try {
      const { refundBookingPayment } = await import("@/features/booking/lib/booking-service");
      const result = await refundBookingPayment({
        bookingId: selectedBooking.id,
        rideFareRefundCents,
        fullRefund,
        requestId,
        sendSms,
        sendEmail,
      });
      setRefundNotice(
        `Refund created: $${formatFareCents(result.rideFareRefundCents)} ride fare + $${formatFareCents(result.surchargeRefundCents)} surcharge.${sendSms || sendEmail ? " The customer is told when Stripe confirms it." : ""}`,
      );
      setRefundRideFare("");
      refundRequestRef.current = null;
    } catch (refundFailure) {
      setRefundError(
        refundFailure instanceof Error ? refundFailure.message : "Unable to create the refund.",
      );
    } finally {
      setIsRefunding(false);
    }
  }

  async function handleCopyBooking(booking: BookingRecord, includeAllDetails = false) {
    setError(null);

    try {
      await copyBookingToClipboard(booking, includeAllDetails);
      setCopiedBookingId(booking.id);

      if (copiedMessageTimerRef.current !== null) {
        window.clearTimeout(copiedMessageTimerRef.current);
      }

      copiedMessageTimerRef.current = window.setTimeout(() => {
        setCopiedBookingId((currentId) => (currentId === booking.id ? null : currentId));
      }, COPIED_MESSAGE_TIMEOUT);
    } catch (copyError) {
      setError(copyError instanceof Error ? copyError.message : "Unable to copy booking details.");
    }
  }

  function handleCopyPointerDown(event: PointerEvent<HTMLButtonElement>) {
    didCopyFullDetailsRef.current = false;
    copyHoldStartedAtRef.current = event.timeStamp;
  }

  function handleCopyPointerUp(booking: BookingRecord, event: PointerEvent<HTMLButtonElement>) {
    const heldFor = copyHoldStartedAtRef.current
      ? event.timeStamp - copyHoldStartedAtRef.current
      : 0;
    copyHoldStartedAtRef.current = null;

    if (heldFor >= COPY_HOLD_DURATION) {
      didCopyFullDetailsRef.current = true;
      void handleCopyBooking(booking, true);
    }
  }

  function handleCopyPointerCancel() {
    copyHoldStartedAtRef.current = null;
  }

  function handleEditClick(booking: BookingRecord) {
    setSelectedBookingId(booking.id);
    setEditingBooking(booking);
  }

  function openBooking(bookingId: string) {
    setSelectedBookingId(bookingId);
    bookingDetail.open(bookingId);
  }

  function handleCopyClick(booking: BookingRecord) {
    if (didCopyFullDetailsRef.current) {
      didCopyFullDetailsRef.current = false;
      return;
    }

    void handleCopyBooking(booking);
  }

  async function handleLoadOlderBookings() {
    if (!db || !olderCursor || isLoadingOlder) {
      return;
    }

    setIsLoadingOlder(true);
    setError(null);

    try {
      const scopedWebsiteId = canScopeQueryToWebsite(websiteFilter) ? websiteFilter : null;
      const olderQuery = query(
        collection(db, "bookings"),
        ...(scopedWebsiteId ? [where("websiteId", "==", scopedWebsiteId)] : []),
        orderBy("createdAt", "desc"),
        startAfter(olderCursor),
        limit(BOOKINGS_PAGE_SIZE),
      );
      const snapshot = await getDocs(olderQuery);
      const nextOlderBookings = visibleBookingRecords(snapshot.docs);

      hasLoadedOlderBookingsRef.current = true;
      setOlderBookings((currentBookings) => {
        const bookingIds = new Set(currentBookings.map((booking) => booking.id));
        return [
          ...currentBookings,
          ...nextOlderBookings.filter((booking) => !bookingIds.has(booking.id)),
        ];
      });
      setOlderCursor(snapshot.docs.at(-1) ?? null);
      setHasOlderBookings(snapshot.docs.length === BOOKINGS_PAGE_SIZE);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load older bookings.");
    } finally {
      setIsLoadingOlder(false);
    }
  }

  if (!isFirebaseConfigured) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
        <div className="w-full max-w-md rounded-md border border-amber-200 bg-amber-50 p-5 text-amber-900">
          <h1 className="text-lg font-bold">Firebase configuration missing</h1>
          <p className="mt-2 text-sm leading-6">
            Add the NEXT_PUBLIC_FIREBASE_* values to .env.local, then restart the dev server.
          </p>
        </div>
      </main>
    );
  }

  if (!authReady || (user && !adminChecked)) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
        <div className="rounded-md border border-slate-200 bg-white px-5 py-4 text-sm font-semibold text-navy">
          Loading admin workspace...
        </div>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
        <form
          onSubmit={handleSignIn}
          className="w-full max-w-sm rounded-md border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="flex items-center gap-3 text-navy">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-navy/[0.08]">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-bold">Admin sign in</h1>
              <p className="text-sm text-slate-500">Northern Silver Taxi Sydney dispatch</p>
            </div>
          </div>

          <div className="mt-5 space-y-3">
            <Input
              type="email"
              autoComplete="email"
              placeholder="Email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
            <Input
              type="password"
              autoComplete="current-password"
              placeholder="Password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </div>

          {error && (
            <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-900">
              {error}
            </div>
          )}

          <Button type="submit" className="mt-5 w-full" disabled={isSigningIn}>
            {isSigningIn ? "Signing in..." : "Sign in"}
          </Button>
        </form>
      </main>
    );
  }

  if (!isAdmin) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
        <div className="w-full max-w-md rounded-md border border-red-200 bg-white p-5 shadow-sm">
          <h1 className="text-xl font-bold text-red-900">Access denied</h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            This user is signed in but is not allowlisted in Firestore admins.
          </p>
          {error && <p className="mt-3 text-sm font-semibold text-red-900">{error}</p>}
          <Button type="button" variant="outline" className="mt-5" onClick={handleSignOut}>
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </Button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100 pb-24 xl:pb-0">
      <header className="sticky top-0 z-50 border-b border-slate-200 bg-white/95 pt-[env(safe-area-inset-top)] text-navy backdrop-blur">
        <div className="mx-auto flex h-[68px] max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-md text-navy transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold xl:hidden" aria-label="Open admin menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((current) => !current)}><Menu className="h-5 w-5" aria-hidden="true" /></button>
          <Link href="/admin" className="flex min-w-0 items-center gap-2 rounded-md text-left transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 sm:gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-navy text-gold"><CarTaxiFront className="h-5 w-5" aria-hidden="true" /></span>
            <div className="hidden min-w-0 sm:block"><p className="truncate text-sm font-bold text-navy">Northern Silver Taxi Sydney</p><p className="truncate text-xs font-medium text-slate-500">{pageTitles[view]}</p></div>
          </Link>
          <nav className="hidden items-center gap-1 xl:flex" aria-label="Admin navigation">
            {adminDestinations.filter((item) => item.href !== "/admin/profile").map((item) => { const Icon = item.icon; const active = item.href === "/admin" ? view === "home" : item.href === `/admin/${view}`; return <Link key={item.href} href={item.href} className={cn("inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-md px-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2", active ? "bg-navy text-white" : "text-navy hover:bg-slate-100")}><Icon className="h-4 w-4" aria-hidden="true" />{item.label}</Link>; })}
          </nav>
          <div className="flex items-center gap-1">
            <Link href="/admin/bookings" className="relative inline-flex h-10 w-10 items-center justify-center rounded-md text-navy transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold" aria-label={`${openBookingCount} open bookings`}><Bell className="h-5 w-5" aria-hidden="true" />{openBookingCount > 0 && <span className="absolute right-0 top-0 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-gold px-1 text-[9px] font-extrabold text-navy ring-2 ring-white">{openBookingCount > 99 ? "99+" : openBookingCount}</span>}</Link>
            <Link href="/admin/profile" className="hidden h-10 w-10 items-center justify-center rounded-md text-navy transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold xl:inline-flex" aria-label="Admin profile"><UserRound className="h-5 w-5" aria-hidden="true" /></Link>
          </div>
        </div>
        {menuOpen && <nav className="viewport-menu border-t border-slate-200 bg-white px-4 py-3 shadow-lg xl:hidden" aria-label="Admin menu"><div className="mx-auto grid max-w-2xl grid-cols-2 gap-2">{adminDestinations.map((item) => { const Icon = item.icon; return <Link key={item.href} href={item.href} onClick={() => setMenuOpen(false)} className="inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-sm font-semibold text-navy transition-colors hover:bg-slate-50"><Icon className="h-4 w-4" aria-hidden="true" />{item.label}</Link>; })}</div><div className="mx-auto mt-3 max-w-2xl border-t border-slate-200 pt-3 lg:hidden"><p className="text-xs font-semibold text-slate-500">Use the admin account for the website you open.</p><div className="mt-2 grid grid-cols-2 gap-2">{localWebsiteLinks.map((item) => <a key={item.href} href={item.href} className="inline-flex min-h-11 items-center rounded-md border border-slate-200 bg-white px-3 text-sm font-semibold text-navy transition-colors hover:bg-slate-50">{item.label}</a>)}</div></div></nav>}
      </header>

      {view === "home" && <AdminHome user={user} openBookingCount={openBookingCount} bookings={pagedBookings} today={today} nowMs={nowMs} />}
      {view === "fare" && <div className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6"><AdminFareControl /><AdminVeloraFareControl /></div>}
      {view === "calendar" && (
        <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6">
          {db ? (
            <AdminBookingCalendar
              db={db}
              websiteFilter={websiteFilter}
              websiteFilters={websiteFilters}
              onWebsiteFilterChange={handleWebsiteFilterChange}
            />
          ) : (
            <section className="rounded-md border border-red-200 bg-white p-5 text-sm font-semibold text-red-900">
              Firebase database is not available.
            </section>
          )}
        </div>
      )}
      <nav aria-label="Website admin tools" className="mx-auto hidden max-w-7xl flex-wrap gap-4 px-4 pt-5 text-sm font-semibold text-navy sm:px-6 lg:flex">
        {localWebsiteLinks.map((item) => <a key={item.href} className="underline" href={item.href}>{item.label}</a>)}
        <span className="font-normal text-slate-500">Use the admin account for the website you open.</span>
      </nav>

      {view === "messages" && <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6"><AdminMessages /></div>}
      {view === "bookings" && !isBookingDetailOpen && <div className="mx-auto max-w-7xl px-4 pt-5 sm:px-6"><BookingHubTabs value={bookingHubView} onChange={setBookingHubView} /></div>}
      {view === "call-bookings" && !isBookingDetailOpen && <div className="mx-auto max-w-7xl px-4 pt-5 sm:px-6"><CallPageTabs value={callPageMode} onChange={setCallPageMode} /></div>}

      {view === "call-bookings" && callPageMode === "sms" ? (
        <AdminSmsPanel />
      ) : view === "bookings" && bookingHubView === "recipients" ? (
        <AdminBookingRecipients />
      ) : view === "bookings" || view === "call-bookings" || view === "history" ? (
        <>
        {isBookingDetailOpen && selectedBooking && (
          <div className="sticky top-[calc(68px+env(safe-area-inset-top))] z-40 flex items-center gap-2 border-b border-slate-200 bg-white/95 px-2 py-1.5 backdrop-blur lg:hidden">
            <button
              type="button"
              onClick={bookingDetail.close}
              className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-md px-2 text-sm font-bold text-navy transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
              {view === "history" ? "History" : "Bookings"}
            </button>
            <span className="min-w-0 flex-1 truncate text-right font-mono text-xs font-bold text-navy">
              {selectedBooking.displayId ?? selectedBooking.id}
            </span>
            <span className={cn("shrink-0 rounded-md border px-2 py-1 text-xs font-bold", statusStyles[selectedBooking.status])}>
              {statusLabels[selectedBooking.status]}
            </span>
          </div>
        )}
        <div className={cn("mx-auto grid max-w-7xl gap-5 px-5 pb-24 pt-5 lg:grid-cols-[380px_1fr] lg:pb-5", isBookingDetailOpen && "max-lg:px-0 max-lg:pt-0")}>
          <section className={cn("min-h-[320px] rounded-md border border-slate-200 bg-white", isBookingDetailOpen && "max-lg:hidden")}>
          <div className="border-b border-slate-200 px-4 py-3">
            <h2 className="font-bold text-navy">{view === "history" ? "Closed bookings" : view === "call-bookings" || bookingHubView === "call" ? "Call booking queue" : bookingHubView === "website" ? "Website booking queue" : "All booking queue"}</h2>
            <p className="text-sm text-slate-500">
              {activeDateSelection && dateRange.loading
                ? "Loading bookings for the selected dates..."
                : `${effectiveFilter === "all" && !bookingSearch.trim()
                    ? `${scopedBookings.length} total requests`
                    : `${filteredBookings.length} of ${scopedBookings.length} requests`}${activeDateSelection ? " on selected dates" : ""}`}
            </p>
            {dateRange.error && (
              <p className="mt-2 rounded-md border border-red-200 bg-red-50 p-2 text-xs font-semibold text-red-900">
                {dateRange.error}
              </p>
            )}
            {historyNotice && view !== "history" && (
              <div className="mt-2 flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-2 text-xs font-semibold text-emerald-900" role="status">
                <p className="min-w-0 flex-1">
                  {historyNotice}{" "}
                  <Link href="/admin/history" className="underline underline-offset-2 hover:text-emerald-700">
                    View history
                  </Link>
                </p>
                <button
                  type="button"
                  onClick={() => setHistoryNotice(null)}
                  className="shrink-0 rounded p-0.5 transition-colors hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
                  aria-label="Dismiss"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
            <div className="relative mt-3">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              {/* 16px below lg: iOS Safari zooms the page when a smaller input takes focus. */}
              <Input
                type="search"
                enterKeyHint="search"
                value={bookingSearch}
                onChange={(event) => setBookingSearch(event.target.value)}
                placeholder="Name, phone, ref or address"
                aria-label="Search bookings"
                className="pl-9 text-base lg:h-9 lg:text-xs"
              />
            </div>
            {bookingSearch.trim() && hasOlderBookings && !activeDateSelection && (
              <p className="mt-1 text-xs text-slate-500">
                Searching loaded bookings only. Use Load older to search further back.
              </p>
            )}
            <BookingDateFilter
              db={db}
              selection={dateSelection}
              onChange={handleDateSelectionChange}
            />
            <div className={cn("mt-3 grid gap-2", view !== "history" && "grid-cols-2")}>
              <AdminFilterSelect
                label="Filter by website"
                value={websiteFilter}
                options={websiteFilters}
                onChange={handleWebsiteFilterChange}
              />
              {view !== "history" && (
                <AdminFilterSelect
                  label="Filter by queue"
                  value={effectiveFilter}
                  options={bookingFilters.map((option) => ({ ...option, count: filterCounts[option.value] }))}
                  onChange={handleFilterChange}
                />
              )}
            </div>
          </div>
          <div className="p-3 lg:max-h-[calc(100svh-220px)] lg:overflow-y-auto">
            {filteredBookings.length === 0 ? (
              <div className="space-y-2">
                <p className="rounded-md bg-slate-50 p-4 text-sm text-slate-500">
                  {bookingSearch.trim()
                    ? "No bookings match your search."
                    : activeDateSelection
                    ? dateRange.loading
                      ? "Loading bookings..."
                      : "No bookings match the selected dates and filters."
                    : scopedBookings.length === 0
                      ? "No booking requests yet."
                      : "No booking requests match this filter."}
                </p>
                {hasOlderBookings && !activeDateSelection && (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    onClick={handleLoadOlderBookings}
                    disabled={isLoadingOlder}
                  >
                    {isLoadingOlder ? "Loading older..." : "Load older"}
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {filteredBookings.map((booking) => {
                  const isCopied = copiedBookingId === booking.id;
                  const receivedAt = formatBookingReceivedAt(booking);
                  const countdown = getPickupCountdown(booking, nowMs);

                  return (
                    <div
                      key={booking.id}
                      className={cn(
                        "grid grid-cols-[minmax(0,1fr)_auto] rounded-md border transition hover:border-navy/40",
                        effectiveSelectedBookingId === booking.id
                          ? "border-navy bg-navy/5"
                          : "border-slate-200 bg-white",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => openBooking(booking.id)}
                        className="min-w-0 p-3 text-left transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-inset"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex min-w-0 flex-wrap items-center gap-1.5 lg:flex-col lg:items-start lg:gap-2">
                              <p className="max-w-full truncate font-bold text-navy max-lg:w-full">{booking.contact.name || "Contact details not provided"}</p>
                              <WebsiteBadge websiteId={booking.websiteId} />
                              {booking.bookingSource === "call_booking" && (
                                <span className="shrink-0 rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-800">
                                  Call booking
                                </span>
                              )}
                              {booking.tripLeg && (
                                <span className="shrink-0 rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-800">
                                  {booking.tripLeg === "outbound" ? "Outbound" : "Return job"}
                                  {booking.linkedDisplayId ? ` · pairs with ${booking.linkedDisplayId}` : ""}
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-sm text-slate-600">
                              <span className="font-semibold text-slate-500">Pickup:</span>{" "}
                              {getBookingTime(booking)}
                            </p>
                            {countdown && (
                              <span className={cn("mt-1 inline-block rounded-md border px-2 py-0.5 text-[11px] font-bold", countdownStyles[countdown.tone])}>
                                {countdown.label}
                              </span>
                            )}
                            {receivedAt && (
                              <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                                <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                                <span className="font-semibold max-lg:sr-only">Received:</span> {receivedAt}
                              </p>
                            )}
                          </div>
                          <span
                            className={cn(
                              "shrink-0 rounded-md border px-2 py-1 text-xs font-bold",
                              statusStyles[booking.status],
                            )}
                          >
                            {statusLabels[booking.status]}
                          </span>
                        </div>
                        <p className="mt-3 truncate text-sm text-slate-600">{booking.pickup.label}</p>
                        {(booking.stops ?? []).length > 0 && (
                          <p className="truncate text-xs text-slate-400">
                            via {(booking.stops ?? []).length} stop
                            {(booking.stops ?? []).length === 1 ? "" : "s"}
                          </p>
                        )}
                        <p className="truncate text-sm text-slate-600">{booking.destination.label}</p>
                      </button>
                      <div className="flex flex-col items-stretch gap-2 p-3 pl-0">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-9 px-2 text-xs max-lg:h-11 max-lg:w-11"
                          aria-label={`Copy booking ${booking.displayId ?? booking.id}`}
                          title="Click to copy the job summary. Press and hold to copy all booking details."
                          onPointerDown={handleCopyPointerDown}
                          onPointerUp={(event) => handleCopyPointerUp(booking, event)}
                          onPointerLeave={handleCopyPointerCancel}
                          onPointerCancel={handleCopyPointerCancel}
                          onClick={() => handleCopyClick(booking)}
                        >
                          {isCopied ? (
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Copy className="h-4 w-4" aria-hidden="true" />
                          )}
                          <span className="max-lg:sr-only">{isCopied ? "Copied" : "Copy"}</span>
                        </Button>
                        {canEditBooking(booking) && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-9 px-2 text-xs max-lg:h-11 max-lg:w-11"
                            aria-label={`Edit booking ${booking.displayId ?? booking.id}`}
                            onClick={() => handleEditClick(booking)}
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                            <span className="max-lg:sr-only">Edit</span>
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
                {hasOlderBookings && !activeDateSelection && (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    onClick={handleLoadOlderBookings}
                    disabled={isLoadingOlder}
                  >
                    {isLoadingOlder ? "Loading older..." : "Load older"}
                  </Button>
                )}
              </div>
            )}
          </div>
        </section>

        <section className={cn("rounded-md border border-slate-200 bg-white max-lg:rounded-none max-lg:border-x-0 max-lg:border-t-0 max-lg:bg-transparent", !isBookingDetailOpen && "max-lg:hidden")}>
          {!selectedBooking ? (
            <div className="p-5 text-sm text-slate-500">Select a booking request.</div>
          ) : (
            <div>
              <div className="border-b border-slate-200 p-5 max-lg:bg-white max-lg:p-4">
                <div className="flex flex-wrap items-start justify-between gap-4 max-lg:flex-nowrap max-lg:gap-3">
                  <div className="min-w-0">
                    {/* Phones already show the reference in the bar above, so lead with the customer. */}
                    <div className="lg:hidden">
                      <p className="break-words text-lg font-bold leading-6 text-navy">
                        {selectedBooking.contact.name || "Contact details not provided"}
                      </p>
                      <p className="mt-0.5 break-words text-sm text-slate-500">
                        {[formatContactPhone(selectedBooking.contact), selectedBooking.contact.email]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <WebsiteBadge websiteId={selectedBooking.websiteId} />
                        {selectedBooking.bookingSource === "call_booking" && (
                          <span className="rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-800">
                            Call booking
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="max-lg:hidden">
                      <p className="text-sm font-semibold text-slate-500">Reference</p>
                      <h2 className="mt-1 font-mono text-xl font-bold text-navy">
                        {selectedBooking.displayId ?? selectedBooking.id}
                      </h2>
                    </div>
                    {selectedBooking.lastEditedAt != null && (
                      <p className="mt-1 text-xs text-slate-500">
                        Edited {formatDateTime(selectedBooking.lastEditedAt)}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 max-lg:shrink-0">
                    <span className="contents max-lg:hidden">
                      <WebsiteBadge websiteId={selectedBooking.websiteId} size="md" />
                    </span>
                    {selectedBooking.bookingSource === "call_booking" && (
                      <span className="rounded-md border border-violet-200 bg-violet-50 px-3 py-2 text-sm font-bold text-violet-800 max-lg:hidden">
                        Call booking
                      </span>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="max-lg:hidden"
                      title="Click to copy the job summary. Press and hold to copy all booking details."
                      onPointerDown={handleCopyPointerDown}
                      onPointerUp={(event) => handleCopyPointerUp(selectedBooking, event)}
                      onPointerLeave={handleCopyPointerCancel}
                      onPointerCancel={handleCopyPointerCancel}
                      onClick={() => handleCopyClick(selectedBooking)}
                    >
                      {copiedBookingId === selectedBooking.id ? (
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Copy className="h-4 w-4" aria-hidden="true" />
                      )}
                      {copiedBookingId === selectedBooking.id ? "Copied" : "Copy"}
                    </Button>
                    {canEditBooking(selectedBooking) && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleEditClick(selectedBooking)}
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                        Edit
                      </Button>
                    )}
                    <span
                      className={cn(
                        "rounded-md border px-3 py-2 text-sm font-bold max-lg:hidden",
                        statusStyles[selectedBooking.status],
                      )}
                    >
                      {statusLabels[selectedBooking.status]}
                    </span>
                  </div>
                </div>
              </div>

              {/* Phones put the who and where first, then dispatch, then everything else. */}
              <div className="grid gap-5 p-5 max-lg:gap-3 max-lg:p-3 xl:grid-cols-[1fr_280px]">
                <div className="max-lg:contents lg:space-y-5">
                  {bookingDetail.isCompact ? (
                    <MobileTripCard booking={selectedBooking} nowMs={nowMs} className="max-lg:order-1" />
                  ) : (
                    <>
                      <div className="grid gap-3 md:grid-cols-2">
                        <InfoBlock
                          icon={UserRound}
                          label="Passenger"
                          value={selectedBooking.contact.name || "Contact details not provided"}
                          detail={[formatContactPhone(selectedBooking.contact), selectedBooking.contact.email]
                            .filter(Boolean)
                            .join(" · ")}
                        />
                        <InfoBlock
                          icon={CalendarClock}
                          label="Pickup time"
                          value={getBookingTime(selectedBooking)}
                          detail={`Received ${formatBookingReceivedAt(selectedBooking) ?? "time not recorded"}`}
                        />
                      </div>

                      <div className="grid gap-3 md:grid-cols-2">
                        <InfoBlock
                          icon={MapPin}
                          label="Pickup"
                          value={selectedBooking.pickup.label}
                          detail={selectedBooking.pickup.address}
                        />
                        {(selectedBooking.stops ?? []).map((stop, index) => (
                          <InfoBlock
                            key={stop.id ? `${stop.id}-${index}` : `stop-${index}`}
                            icon={MapPin}
                            label={`Stop ${index + 1}`}
                            value={stop.label}
                            detail={stop.address}
                          />
                        ))}
                        <InfoBlock
                          icon={MapPin}
                          label="Destination"
                          value={selectedBooking.destination.label}
                          detail={selectedBooking.destination.address}
                        />
                      </div>
                    </>
                  )}

                  {selectedBooking.tripLeg && selectedBooking.linkedBookingId && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-sky-200 bg-sky-50 p-4 max-lg:order-1">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-navy">
                          {selectedBooking.tripLeg === "outbound"
                            ? `Return trip: the return leg is job ${selectedBooking.linkedDisplayId ?? ""}`
                            : `Return leg of booking ${selectedBooking.linkedDisplayId ?? ""}`}
                        </p>
                        <p className="mt-1 text-xs leading-5 text-slate-600">
                          Each leg is dispatched separately with its own status, rider and taxi.
                          {selectedBooking.paymentStatus === "paid_with_outbound"
                            ? " The card payment is held on the outbound booking."
                            : ""}
                        </p>
                      </div>
                      {filteredBookings.some((booking) => booking.id === selectedBooking.linkedBookingId) ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            if (selectedBooking.linkedBookingId) {
                              openBooking(selectedBooking.linkedBookingId);
                            }
                          }}
                        >
                          Open {selectedBooking.tripLeg === "outbound" ? "return" : "outbound"} job
                        </Button>
                      ) : (
                        <p className="text-xs font-semibold text-slate-500">
                          Not in the current list — find it by its pickup date.
                        </p>
                      )}
                    </div>
                  )}

                  {selectedBooking.isReturn && (
                    <div className="rounded-md border border-blue-200 bg-blue-50 p-4 max-lg:order-1">
                      <p className="text-sm font-bold text-navy">
                        {selectedBooking.tripLeg === "outbound" ? "Return leg (separate job)" : "Return trip"}
                      </p>
                      {bookingDetail.isCompact ? (
                        <div className="mt-2 text-sm">
                          <p className="font-semibold text-navy">{formatReturnCopyTime(selectedBooking)}</p>
                          <p className="text-xs text-slate-500">
                            {selectedBooking.returnTrip ? "Sydney time" : "Confirm with customer"}
                          </p>
                          {selectedBooking.returnTrip && (
                            <div className="mt-3">
                              <RouteTimeline
                                places={[
                                  { key: "return-pickup", label: "Return pickup", location: selectedBooking.returnTrip.pickup },
                                  { key: "return-destination", label: "Return destination", location: selectedBooking.returnTrip.destination },
                                ]}
                              />
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="mt-3 grid gap-3 md:grid-cols-2">
                          <InfoBlock
                            icon={CalendarClock}
                            label="Return time"
                            value={formatReturnCopyTime(selectedBooking)}
                            detail={selectedBooking.returnTrip ? "Sydney time" : "Confirm with customer"}
                          />
                          {selectedBooking.returnTrip && (
                            <>
                              <InfoBlock
                                icon={MapPin}
                                label="Return pickup"
                                value={selectedBooking.returnTrip.pickup.label}
                                detail={selectedBooking.returnTrip.pickup.address}
                              />
                              <InfoBlock
                                icon={MapPin}
                                label="Return destination"
                                value={selectedBooking.returnTrip.destination.label}
                                detail={selectedBooking.returnTrip.destination.address}
                              />
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {bookingDetail.isCompact ? (
                    <MobileFactList
                      facts={[...getFareFacts(selectedBooking), ...getTripFacts(selectedBooking)]}
                      className="max-lg:order-3"
                    />
                  ) : (
                    <div className="grid gap-3 md:grid-cols-3">
                      {getFareFacts(selectedBooking).map((fact) => <InfoBlock key={fact.label} {...fact} />)}
                    </div>
                  )}

                  {selectedBooking.veloraFareBreakdown && (() => {
                    const fare = selectedBooking.veloraFareBreakdown;
                    const rows = [
                      ["Calculated fare", fare.calculatedFareCents],
                      ["Applicable minimum", fare.applicableMinimumFareCents],
                      ["Minimum adjustment", fare.minimumAdjustmentCents],
                      ["Night surcharge", fare.eveningSurchargeCents],
                      ["Airport pickup toll", fare.airportPickupTollCents],
                      ["Calculated total", fare.finalFareCents],
                    ] as const;
                    return (
                      <section className="rounded-lg border border-slate-200 bg-white p-4">
                        <h3 className="mb-2 text-sm font-bold text-navy">Velora fare breakdown</h3>
                        <dl className="space-y-1 text-sm">
                          {rows.map(([label, cents]) => (
                            <div key={label} className="flex justify-between gap-3">
                              <dt>{label}</dt><dd>{formatMoney(cents / 100, "AUD")}</dd>
                            </div>
                          ))}
                        </dl>
                      </section>
                    );
                  })()}

                  {selectedBooking.fareBreakdown && (
                    <CollapsibleOnMobile
                      isCompact={bookingDetail.isCompact}
                      title="Fare breakdown"
                      className="rounded-md border border-slate-200 bg-slate-50 p-4 max-lg:order-3"
                    >
                      <dl className="mt-3 grid gap-2 text-sm text-slate-600 sm:grid-cols-2">
                        <div className="flex justify-between gap-3">
                          <dt>Calculated fare</dt>
                          <dd>${formatFareCents(selectedBooking.fareBreakdown.calculatedFareCents)}</dd>
                        </div>
                        {(selectedBooking.fareBreakdown.tripMultiplier ?? 1) > 1 && (
                          <>
                            {typeof selectedBooking.fareBreakdown.oneWayFareCents === "number" && (
                              <div className="flex justify-between gap-3">
                                <dt>One-way fare</dt>
                                <dd>${formatFareCents(selectedBooking.fareBreakdown.oneWayFareCents)}</dd>
                              </div>
                            )}
                            <div className="flex justify-between gap-3">
                              <dt>Return-trip multiplier</dt>
                              <dd>×{selectedBooking.fareBreakdown.tripMultiplier}</dd>
                            </div>
                          </>
                        )}
                        {selectedBooking.fareBreakdown.distanceBand &&
                          selectedBooking.fareBreakdown.appliedFareMultiplier !== undefined && (
                            <div className="flex justify-between gap-3">
                              <dt>
                                Distance adjustment (
                                {distanceBandLabels[selectedBooking.fareBreakdown.distanceBand] ??
                                  selectedBooking.fareBreakdown.distanceBand}
                                )
                              </dt>
                              <dd>
                                ×{selectedBooking.fareBreakdown.appliedFareMultiplier.toFixed(2)}
                              </dd>
                            </div>
                          )}
                        <div className="flex justify-between gap-3">
                          <dt>Applicable minimum</dt>
                          <dd>${formatFareCents(selectedBooking.fareBreakdown.applicableMinimumFareCents)}</dd>
                        </div>
                        {selectedBooking.fareBreakdown.minimumAdjustmentCents > 0 && (
                          <div className="flex justify-between gap-3">
                            <dt>Minimum adjustment</dt>
                            <dd>+${formatFareCents(selectedBooking.fareBreakdown.minimumAdjustmentCents)}</dd>
                          </div>
                        )}
                        {selectedBooking.fareBreakdown.eveningSurchargeCents > 0 && (
                          <div className="flex justify-between gap-3">
                            <dt>
                              Night increase (
                              {selectedBooking.fareBreakdown.eveningSurchargePercent}%)
                            </dt>
                            <dd>+${formatFareCents(selectedBooking.fareBreakdown.eveningSurchargeCents)}</dd>
                          </div>
                        )}
                        {selectedBooking.fareBreakdown.airportPickupTollCents > 0 && (
                          <div className="flex justify-between gap-3">
                            <dt>Airport pickup toll</dt>
                            <dd>+${formatFareCents(selectedBooking.fareBreakdown.airportPickupTollCents)}</dd>
                          </div>
                        )}
                        <div className="flex justify-between gap-3 font-bold text-navy">
                          <dt>Final fare</dt>
                          <dd>${formatFareCents(selectedBooking.fareBreakdown.finalFareCents)}</dd>
                        </div>
                      </dl>
                    </CollapsibleOnMobile>
                  )}

                  {selectedBooking.paymentStatus === "captured" &&
                    typeof selectedBooking.rideFareCents === "number" && (
                      <CollapsibleOnMobile
                        isCompact={bookingDetail.isCompact}
                        title="Payment refund adjustment"
                        className="rounded-md border border-slate-200 bg-white p-4 max-lg:order-3"
                      >
                        <p className="mt-1 text-xs leading-5 text-slate-500">
                          Enter the ride-fare portion. The corresponding cumulative surcharge
                          reduction is calculated automatically to avoid rounding drift.
                        </p>
                        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                          <Input
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={refundRideFare}
                            onChange={(event) => {
                              setRefundRideFare(event.target.value);
                              setRefundError(null);
                            }}
                            placeholder="Ride fare amount"
                            aria-label="Partial ride fare refund amount"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => handleRefundPayment(false)}
                            disabled={isRefunding || !refundRideFare}
                          >
                            Partial refund
                          </Button>
                          <Button
                            type="button"
                            onClick={() => handleRefundPayment(true)}
                            disabled={isRefunding}
                          >
                            Full remaining refund
                          </Button>
                        </div>
                        <p className="mt-3 text-xs text-slate-500">
                          Refunded: ${formatFareCents(selectedBooking.rideFareRefundedCents ?? 0)} ride
                          fare + ${formatFareCents(selectedBooking.onlinePaymentSurchargeRefundedCents ?? 0)} surcharge.
                        </p>
                        {selectedBooking.refundReconciliationRequired && (
                          <p className="mt-2 text-xs font-bold text-amber-800">
                            Manual Stripe refund detected; allocation requires reconciliation.
                          </p>
                        )}
                        {refundNotice && <p className="mt-2 text-sm font-semibold text-emerald-700">{refundNotice}</p>}
                        {refundError && <p className="mt-2 text-sm font-semibold text-red-700">{refundError}</p>}
                      </CollapsibleOnMobile>
                    )}

                  {!bookingDetail.isCompact && (
                    <>
                      <div className="grid gap-3 md:grid-cols-3">
                        {getTripFacts(selectedBooking).map((fact) => <InfoBlock key={fact.label} {...fact} />)}
                      </div>

                      <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
                        <p className="text-sm font-bold text-navy">Driver notes</p>
                        <p className="mt-2 min-h-10 text-sm leading-6 text-slate-600">
                          {selectedBooking.notes || "No notes provided."}
                        </p>
                      </div>
                    </>
                  )}
                </div>

                <aside className="space-y-4 max-lg:order-2 max-lg:space-y-3">
                  <section className="rounded-md border border-slate-200 p-4 max-lg:bg-white">
                    <h3 className="font-bold text-navy">Dispatch assignment</h3>
                    <p className="mt-1 text-xs leading-5 text-slate-500 max-lg:hidden">
                      Send dispatch details to a rider, or notify the customer when their taxi changes.
                    </p>

                    {canManageSelectedDispatch ? (
                      <div className="mt-4 space-y-5 max-lg:mt-3 max-lg:space-y-3">
                        <form
                          onSubmit={(event) => {
                            event.preventDefault();
                            void handleAssignRider();
                          }}
                        >
                          <label className="text-sm font-bold text-navy" htmlFor="rider-phone">
                            Rider number
                          </label>
                          <div className="mt-1 flex gap-2">
                            <Input
                              id="rider-phone"
                              type="tel"
                              inputMode="tel"
                              autoComplete="off"
                              maxLength={40}
                              value={riderPhone}
                              onChange={(event) => handleRiderPhoneChange(event.target.value)}
                              placeholder="0412 345 678"
                              aria-invalid={Boolean(riderError)}
                              aria-describedby="rider-phone-help"
                            />
                            <Button
                              type="submit"
                              className="shrink-0 px-3"
                              disabled={assigningRiderBookingId === selectedBooking.id}
                            >
                              {assigningRiderBookingId === selectedBooking.id
                                ? "Assigning..."
                                : "Assign"}
                            </Button>
                          </div>
                          <p id="rider-phone-help" className="mt-1 text-xs text-slate-500 max-lg:sr-only">
                            Sends this booking&apos;s job details to the rider by SMS.
                          </p>
                          {riderNotice && (
                            <p
                              className="mt-2 rounded-md border border-emerald-200 bg-emerald-50 p-2 text-xs font-semibold text-emerald-900"
                              role="status"
                            >
                              {riderNotice}
                            </p>
                          )}
                          {riderError && (
                            <p
                              className="mt-2 rounded-md border border-red-200 bg-red-50 p-2 text-xs font-semibold text-red-900"
                              role="alert"
                            >
                              {riderError}
                            </p>
                          )}
                        </form>

                        <form
                          className="border-t border-slate-200 pt-5 max-lg:border-t-0 max-lg:pt-0"
                          onSubmit={(event) => {
                            event.preventDefault();
                            void handleTaxiUpdate();
                          }}
                        >
                          <label className="text-sm font-bold text-navy" htmlFor="taxi-number">
                            Taxi number
                          </label>
                          <div className="mt-1 flex gap-2">
                            <Input
                              id="taxi-number"
                              maxLength={40}
                              value={taxiNumber}
                              onChange={(event) => handleTaxiNumberChange(event.target.value)}
                              placeholder="e.g. T4796"
                              aria-invalid={Boolean(taxiError)}
                              aria-describedby="taxi-number-help"
                            />
                            <Button
                              type="submit"
                              className="shrink-0 px-3"
                              disabled={updatingTaxiBookingId === selectedBooking.id}
                            >
                              {updatingTaxiBookingId === selectedBooking.id
                                ? "Updating..."
                                : "Update"}
                            </Button>
                          </div>
                          <p id="taxi-number-help" className="mt-1 text-xs text-slate-500 max-lg:sr-only">
                            Saves the replacement taxi. You choose whether to tell the customer.
                          </p>
                          {taxiNotice && (
                            <p
                              className={cn(
                                "mt-2 rounded-md border p-2 text-xs font-semibold",
                                taxiNoticeIsWarning
                                  ? "border-amber-200 bg-amber-50 text-amber-900"
                                  : "border-emerald-200 bg-emerald-50 text-emerald-900",
                              )}
                              role="status"
                            >
                              {taxiNotice}
                            </p>
                          )}
                          {taxiError && (
                            <p
                              className="mt-2 rounded-md border border-red-200 bg-red-50 p-2 text-xs font-semibold text-red-900"
                              role="alert"
                            >
                              {taxiError}
                            </p>
                          )}
                        </form>
                      </div>
                    ) : (
                      <div className="mt-4 space-y-3">
                        <div>
                          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                            Rider number
                          </p>
                          <p className="mt-1 text-sm font-semibold text-navy">
                            {selectedBooking.riderPhone || "Not assigned"}
                          </p>
                          {selectedBooking.riderAssignedAt != null && (
                            <p className="mt-0.5 text-xs text-slate-500">
                              Assigned {formatDateTime(selectedBooking.riderAssignedAt)}
                            </p>
                          )}
                        </div>
                        <div className="border-t border-slate-200 pt-3">
                          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                            Taxi number
                          </p>
                          <p className="mt-1 text-sm font-semibold text-navy">
                            {selectedBooking.taxiNumber || "Not assigned"}
                          </p>
                          {selectedBooking.taxiNumberUpdatedAt != null && (
                            <p className="mt-0.5 text-xs text-slate-500">
                              Updated {formatDateTime(selectedBooking.taxiNumberUpdatedAt)}
                            </p>
                          )}
                        </div>
                        <p className="rounded-md bg-slate-100 p-2 text-xs font-medium text-slate-600">
                          Dispatch assignments are read-only for closed bookings.
                        </p>
                      </div>
                    )}
                    {bookingDetail.isCompact ? (
                      <CollapsibleOnMobile
                        isCompact
                        title="Driver arrival"
                        className="mt-3 border-t border-slate-200 pt-3"
                      >
                        <div className="mt-2">
                          <AdminArrivalForm key={selectedBooking.id} booking={selectedBooking} compact />
                        </div>
                      </CollapsibleOnMobile>
                    ) : (
                      <AdminArrivalForm key={selectedBooking.id} booking={selectedBooking} />
                    )}
                  </section>

                  <section className="rounded-md border border-slate-200 p-4 max-lg:bg-white">
                    <h3 className="font-bold text-navy">Update status</h3>
                    {bookingDetail.isCompact ? (
                      <div className="mt-2 grid">
                        {/* Stays on the current status until the admin confirms the choice dialog. */}
                        <Select
                          value={selectedBooking.status}
                          onValueChange={(next) => void handleStatusUpdate(next as DispatchBookingStatus)}
                          disabled={updatingStatus !== null}
                        >
                          <SelectTrigger aria-label="Update status" className="font-bold text-navy">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="z-[90] min-w-[var(--radix-select-trigger-width)]">
                            {bookingStatuses.map((status) => (
                              <SelectItem
                                key={status}
                                value={status}
                                disabled={selectedBooking.paymentStatus === "captured" && status !== "completed"}
                              >
                                {statusLabels[status]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {updatingStatus !== null && (
                          <p className="mt-2 text-xs font-semibold text-slate-500" role="status">Updating...</p>
                        )}
                      </div>
                    ) : (
                      <div className="mt-4 grid gap-2">
                        {bookingStatuses.map((status) => (
                          <Button
                            key={status}
                            type="button"
                            variant={selectedBooking.status === status ? "default" : "outline"}
                            onClick={() => handleStatusUpdate(status)}
                            disabled={
                              updatingStatus !== null ||
                              selectedBooking.status === status ||
                              (selectedBooking.paymentStatus === "captured" && status !== "completed")
                            }
                          >
                            {updatingStatus === status ? "Updating..." : statusLabels[status]}
                          </Button>
                        ))}
                      </div>
                    )}
                    {statusNotice && (
                      <div
                        className={cn(
                          "mt-4 rounded-md border p-3 text-sm font-semibold",
                          statusNoticeIsWarning
                            ? "border-amber-200 bg-amber-50 text-amber-900"
                            : "border-emerald-200 bg-emerald-50 text-emerald-900",
                        )}
                      >
                        {statusNotice}
                      </div>
                    )}
                    {selectedBooking.lastCustomerEmail && (
                      <div className="mt-4 border-t border-slate-200 pt-4">
                        <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                          Last customer email
                        </p>
                        <p className="mt-1 text-sm font-semibold text-navy">
                          {selectedBooking.lastCustomerEmail.subject}
                        </p>
                        <p className="mt-0.5 break-all text-xs text-slate-500">
                          {selectedBooking.lastCustomerEmail.status === "sent" ? "Sent to" : "Failed for"}{" "}
                          {selectedBooking.lastCustomerEmail.to}
                          {selectedBooking.lastCustomerEmail.at != null
                            ? ` · ${formatDateTime(selectedBooking.lastCustomerEmail.at)}`
                            : ""}
                        </p>
                        {selectedBooking.lastCustomerEmail.status === "failed" && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="mt-2 w-full"
                            disabled={isRetryingEmail}
                            onClick={() => void handleRetryEmail()}
                          >
                            {isRetryingEmail ? "Sending..." : "Retry email"}
                          </Button>
                        )}
                      </div>
                    )}
                    {error && (
                      <div className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-900">
                        {error}
                      </div>
                    )}
                  </section>
                </aside>
              </div>
            </div>
          )}
          </section>
        </div>
        </>
      ) : view === "analytics" ? (
        <AdminAnalytics />
      ) : view === "content" ? (
        <div className="mx-auto max-w-7xl px-5 py-5">
          {db ? (
            <AdminContentEditor db={db} />
          ) : (
            <section className="rounded-md border border-red-200 bg-white p-5 text-sm font-semibold text-red-900">
              Firebase database is not available.
            </section>
          )}
        </div>
      ) : view === "profile" ? (
        <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
          <section className="rounded-3xl bg-white p-5 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-4"><div className="flex items-center gap-3"><div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-navy/10 text-navy"><UserRound className="h-6 w-6" aria-hidden="true" /></div><div><p className="text-xs font-bold uppercase text-slate-500">Signed in as</p><p className="font-bold text-navy">{user.email ?? "Admin account"}</p></div></div><Button type="button" variant="outline" onClick={handleSignOut}><LogOut className="h-4 w-4" aria-hidden="true" />Sign out</Button></div><Link href="/admin/call-bookings" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-navy px-4 text-sm font-bold text-white"><MessageSquare className="h-4 w-4" aria-hidden="true" />Open SMS and Call bookings</Link></section>
        </div>
      ) : null}

      {notificationChoiceDialog}
      {editingBooking && (
        <AdminBookingEditDialog
          key={editingBooking.id}
          booking={editingBooking}
          onClose={() => setEditingBooking(null)}
          onSaved={handleBookingEdited}
        />
      )}
      {isBookingDetailOpen && selectedBooking ? (
        <MobileBookingActions
          booking={selectedBooking}
          isCopied={copiedBookingId === selectedBooking.id}
          onCopyPointerDown={handleCopyPointerDown}
          onCopyPointerUp={(event) => handleCopyPointerUp(selectedBooking, event)}
          onCopyPointerCancel={handleCopyPointerCancel}
          onCopyClick={() => handleCopyClick(selectedBooking)}
        />
      ) : (
        <MobileAdminNav view={view} unreadMessageCount={unreadMessageCount ?? 0} />
      )}
    </main>
  );
}

interface HomeStat {
  label: string;
  detail: string;
  value: number;
  filter: BookingFilter;
  isAlert?: boolean;
}

function getHomeStats(bookings: BookingRecord[], today: string): HomeStat[] {
  const openBookings = bookings.filter((booking) => !isClosedBooking(booking));
  const readyNow = openBookings.filter((booking) => getBookingQueue(booking, today) === "ready_now");

  return [
    { label: "Ready now", detail: "Today's pickups", value: readyNow.length, filter: "ready_now" },
    {
      label: "Tomorrow",
      detail: "Pickups tomorrow",
      value: openBookings.filter((booking) => getBookingQueue(booking, today) === "tomorrow").length,
      filter: "tomorrow",
    },
    {
      label: "No rider",
      detail: "Ready now, unassigned",
      value: readyNow.filter((booking) => !booking.riderPhone).length,
      filter: "ready_now",
      isAlert: true,
    },
  ];
}

/** The soonest upcoming scheduled pickup, in Sydney time. */
function getNextPickup(bookings: BookingRecord[], nowMs: number) {
  const now = toSydneyDateTimeLocalValue(new Date(nowMs));

  return bookings
    .filter(
      (booking) =>
        !isClosedBooking(booking) &&
        booking.bookingType === "later" &&
        (getBookingCalendarTime(booking) ?? "") >= now,
    )
    .sort(compareByCalendarTime)[0] ?? null;
}

interface AdminHomeProps {
  user: User;
  openBookingCount: number;
  bookings: BookingRecord[];
  today: string;
  nowMs: number;
}

function AdminHome({ user, openBookingCount, bookings, today, nowMs }: AdminHomeProps) {
  const rawName = user.displayName?.trim() || user.email?.split("@")[0] || "Admin";
  const name = rawName.charAt(0).toUpperCase() + rawName.slice(1);
  const stats = useMemo(() => getHomeStats(bookings, today), [bookings, today]);
  const nextPickup = useMemo(() => getNextPickup(bookings, nowMs), [bookings, nowMs]);
  const nextPickupCountdown = nextPickup ? getPickupCountdown(nextPickup, nowMs) : null;
  const cards = [
    { href: "/admin/bookings", label: "All bookings", description: "Review and manage active requests", icon: ClipboardList },
    { href: "/admin/call-bookings", label: "Call bookings", description: "Call records and SMS bookings", icon: Phone },
    { href: "/admin/fare", label: "Fare adjustment", description: "Pricing, tolls and surcharges", icon: CircleDollarSign },
    { href: "/admin/analytics", label: "Analytics", description: "Website and booking performance", icon: BarChart3 },
    { href: "/admin/content", label: "Website content", description: "Manage public website copy", icon: Globe2 },
    { href: "/admin/history", label: "Booking history", description: "Completed, cancelled and rejected bookings", icon: History },
  ];
  return (
    <div className="bg-gradient-to-b from-white to-backgroundLight px-4 pb-10 pt-8 sm:px-6 sm:pb-14 sm:pt-12">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500">Dispatch workspace</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy sm:text-4xl">Welcome back, {name}</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-slate-600 sm:text-base">Manage bookings, pricing, customer communication and website performance.</p>
          </div>
          <Link href="/admin/bookings" className="inline-flex h-10 items-center gap-2 rounded-md bg-navy px-4 text-sm font-semibold text-white transition-colors hover:bg-[#073B70] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"><span className="h-2 w-2 rounded-full bg-gold" />{openBookingCount} open booking{openBookingCount === 1 ? "" : "s"}</Link>
        </div>

        <section className="mt-6" aria-label="Live dispatch summary">
          <div className="grid grid-cols-3 gap-2 sm:gap-4">
            {stats.map((stat) => (
              <Link
                key={stat.label}
                href="/admin/bookings"
                onClick={() => writePersistedBookingFilter(stat.filter)}
                className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm transition hover:border-navy/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 sm:p-4"
              >
                <p className={cn("text-2xl font-bold text-navy sm:text-3xl", stat.isAlert && stat.value > 0 && "text-red-700")}>{stat.value}</p>
                <p className="mt-1 text-xs font-bold text-navy sm:text-sm">{stat.label}</p>
                <p className="mt-0.5 hidden text-xs text-slate-500 sm:block">{stat.detail}</p>
              </Link>
            ))}
          </div>
          {nextPickup && (
            <Link
              href={`/admin/bookings?booking=${encodeURIComponent(nextPickup.id)}`}
              onClick={() => writePersistedBookingFilter("all")}
              className="mt-2 block rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-navy/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 sm:mt-4"
            >
              <span className="flex items-center justify-between gap-3">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Next pickup</span>
                {nextPickupCountdown && (
                  <span className={cn("shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-bold", countdownStyles[nextPickupCountdown.tone])}>
                    {nextPickupCountdown.label}
                  </span>
                )}
              </span>
              <span className="mt-1 block truncate font-bold text-navy">{nextPickup.contact.name || "Contact details not provided"}</span>
              <span className="block truncate text-sm text-slate-600">{getBookingTime(nextPickup)} · {nextPickup.pickup.label}</span>
            </Link>
          )}
        </section>

        <section className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3" aria-label="Admin tools">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <Link key={card.href} href={card.href} className="group relative min-h-36 overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-navy/30 hover:shadow-panel focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 sm:min-h-44 sm:p-5">
                <span className="absolute inset-x-0 top-0 h-1 bg-gold opacity-0 transition-opacity group-hover:opacity-100" />
                <div className="flex items-start justify-between gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-navy text-gold"><Icon className="h-5 w-5" aria-hidden="true" /></span>
                  <ArrowUpRight className="h-5 w-5 text-slate-300 transition group-hover:text-navy" aria-hidden="true" />
                </div>
                <h2 className="mt-5 text-sm font-bold leading-5 text-navy sm:text-lg">{card.label}</h2>
                <p className="mt-1 hidden text-sm leading-5 text-slate-500 sm:block">{card.description}</p>
              </Link>
            );
          })}
        </section>
      </div>
    </div>
  );
}

function BookingHubTabs({ value, onChange }: { value: BookingHubView; onChange: (value: BookingHubView) => void }) {
  const items: Array<{ value: BookingHubView; label: string }> = [{ value: "all", label: "All" }, { value: "website", label: "Website" }, { value: "call", label: "Call" }, { value: "recipients", label: "Recipients" }];
  return <div className="grid grid-cols-4 gap-1 rounded-2xl bg-white p-1 shadow-sm sm:gap-2 sm:p-2" role="tablist" aria-label="Booking sources and recipients">{items.map((item) => <button key={item.value} type="button" role="tab" aria-selected={value === item.value} onClick={() => onChange(item.value)} className={cn("min-h-11 min-w-0 rounded-xl px-1 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold sm:px-3 sm:text-sm", value === item.value ? "bg-navy text-white" : "text-slate-600 hover:bg-slate-100")}>{item.label}</button>)}</div>;
}

function CallPageTabs({ value, onChange }: { value: "records" | "sms"; onChange: (value: "records" | "sms") => void }) {
  return <div className="grid grid-cols-2 gap-2 rounded-2xl bg-white p-2 shadow-sm" role="tablist" aria-label="Call booking tools"><button type="button" role="tab" aria-selected={value === "records"} onClick={() => onChange("records")} className={cn("min-h-11 rounded-xl px-3 text-sm font-bold", value === "records" ? "bg-navy text-white" : "text-slate-600")}>Call bookings</button><button type="button" role="tab" aria-selected={value === "sms"} onClick={() => onChange("sms")} className={cn("min-h-11 rounded-xl px-3 text-sm font-bold", value === "sms" ? "bg-navy text-white" : "text-slate-600")}>Create / SMS</button></div>;
}

function MobileAdminNav({ view, unreadMessageCount }: { view: AdminPageView; unreadMessageCount: number }) {
  const items = [{ href: "/admin", label: "Home", icon: Home, active: view === "home" }, { href: "/admin/bookings", label: "Bookings", icon: CalendarClock, active: view === "bookings" || view === "calendar" || view === "history" }, { href: "/admin/call-bookings", label: "Calls", icon: Phone, active: view === "call-bookings" }, { href: "/admin/messages", label: "Messages", icon: MessageSquare, active: view === "messages", badge: view === "messages" ? 0 : unreadMessageCount }, { href: "/admin/profile", label: "Profile", icon: UserRound, active: view === "profile" }];
  return <nav className="admin-bottom-nav fixed inset-x-0 bottom-0 z-[80] grid grid-cols-5 border-t border-slate-200 bg-white/95 px-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-2 shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur xl:hidden" aria-label="Primary admin navigation">{items.map((item) => { const Icon = item.icon; const badge = item.badge ?? 0; return <Link key={item.href} href={item.href} aria-current={item.active ? "page" : undefined} aria-label={badge > 0 ? `${item.label}, ${badge} unread` : undefined} className={cn("relative flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-md text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold", item.active ? "text-navy" : "text-slate-500 hover:bg-slate-50")}><span className="relative"><Icon className="h-5 w-5" aria-hidden="true" />{badge > 0 && <span className="absolute -right-2.5 -top-1.5 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-gold px-1 text-[9px] font-extrabold text-navy ring-2 ring-white">{badge > 99 ? "99+" : badge}</span>}</span>{item.label}{item.active && <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-gold" />}</Link>; })}</nav>;
}

interface MobileBookingActionsProps {
  booking: BookingRecord;
  isCopied: boolean;
  onCopyPointerDown: (event: PointerEvent<HTMLButtonElement>) => void;
  onCopyPointerUp: (event: PointerEvent<HTMLButtonElement>) => void;
  onCopyPointerCancel: () => void;
  onCopyClick: () => void;
}

const bookingActionClass = "flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-md text-[11px] font-semibold text-navy transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold";

/**
 * Takes the bottom navigation's place on a phone's booking screen. Call and SMS
 * open the phone's own apps, so nothing reaches the customer until the admin
 * sends it there, and those texts are not logged in the portal.
 */
function MobileBookingActions({
  booking,
  isCopied,
  onCopyPointerDown,
  onCopyPointerUp,
  onCopyPointerCancel,
  onCopyClick,
}: MobileBookingActionsProps) {
  const dialNumber = getContactDialNumber(booking.contact);

  return (
    <nav
      className={cn(
        "admin-bottom-nav fixed inset-x-0 bottom-0 z-[80] grid border-t border-slate-200 bg-white/95 px-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-2 shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur lg:hidden",
        dialNumber ? "grid-cols-4" : "grid-cols-2",
      )}
      aria-label="Booking actions"
    >
      {dialNumber && (
        <>
          <a href={`tel:${dialNumber}`} className={bookingActionClass}>
            <Phone className="h-5 w-5" aria-hidden="true" />
            Call
          </a>
          <a href={`sms:${dialNumber}`} className={bookingActionClass}>
            <MessageSquare className="h-5 w-5" aria-hidden="true" />
            SMS
          </a>
        </>
      )}
      <a href={buildBookingDirectionsUrl(booking)} target="_blank" rel="noreferrer" className={bookingActionClass}>
        <Navigation className="h-5 w-5" aria-hidden="true" />
        Maps
      </a>
      <button
        type="button"
        className={bookingActionClass}
        title="Tap to copy the job summary. Press and hold to copy all booking details."
        onPointerDown={onCopyPointerDown}
        onPointerUp={onCopyPointerUp}
        onPointerLeave={onCopyPointerCancel}
        onPointerCancel={onCopyPointerCancel}
        onClick={onCopyClick}
      >
        {isCopied ? <CheckCircle2 className="h-5 w-5" aria-hidden="true" /> : <Copy className="h-5 w-5" aria-hidden="true" />}
        {isCopied ? "Copied" : "Copy"}
      </button>
    </nav>
  );
}

interface RoutePlace {
  key: string;
  label: string;
  location: { label: string; address: string };
}

/** Pickup, stops and destination as one connected line, instead of a card each. */
function RouteTimeline({ places }: { places: RoutePlace[] }) {
  return (
    <ol className="space-y-3">
      {places.map((place, index) => {
        const isFirst = index === 0;
        const isLast = index === places.length - 1;

        return (
          <li key={place.key} className="relative pl-6">
            {!isLast && <span className="absolute -bottom-3 left-[5px] top-4 w-0.5 bg-slate-200" aria-hidden="true" />}
            <span
              className={cn(
                "absolute left-0 top-1 h-3 w-3 rounded-full border-2",
                isFirst ? "border-navy bg-navy" : isLast ? "border-gold bg-gold" : "border-slate-400 bg-white",
              )}
              aria-hidden="true"
            />
            <span className="sr-only">{place.label}: </span>
            <p className="break-words text-sm font-semibold leading-5 text-navy">{getPlaceText(place.location)}</p>
          </li>
        );
      })}
    </ol>
  );
}

function getBookingRoutePlaces(booking: BookingRecord): RoutePlace[] {
  return [
    { key: "pickup", label: "Pickup", location: booking.pickup },
    ...(booking.stops ?? []).map((stop, index) => ({
      key: stop.id ? `${stop.id}-${index}` : `stop-${index}`,
      label: `Stop ${index + 1}`,
      location: stop,
    })),
    { key: "destination", label: "Destination", location: booking.destination },
  ];
}

interface MobileTripCardProps {
  booking: BookingRecord;
  nowMs: number;
  className?: string;
}

/** When and where in one card, plus any notes the driver needs to see. */
function MobileTripCard({ booking, nowMs, className }: MobileTripCardProps) {
  const countdown = getPickupCountdown(booking, nowMs);

  return (
    <div className={cn("rounded-md border border-slate-200 bg-white p-4", className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold leading-6 text-navy">{formatBookingPickupAt(booking)}</p>
          <p className="text-xs text-slate-500">
            Received {formatBookingReceivedAt(booking) ?? "time not recorded"}
          </p>
        </div>
        {countdown && (
          <span className={cn("shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-bold", countdownStyles[countdown.tone])}>
            {countdown.label}
          </span>
        )}
      </div>
      <div className="mt-3 border-t border-slate-100 pt-3">
        <RouteTimeline places={getBookingRoutePlaces(booking)} />
      </div>
      {booking.notes && (
        <p className="mt-3 break-words rounded-md bg-amber-50 px-3 py-2 text-sm leading-5 text-amber-950">
          <span className="font-bold">Driver notes:</span> {booking.notes}
        </p>
      )}
    </div>
  );
}

/** The booking's remaining facts as short label and value rows. */
function MobileFactList({ facts, className }: { facts: InfoBlockProps[]; className?: string }) {
  return (
    <dl className={cn("divide-y divide-slate-100 rounded-md border border-slate-200 bg-white px-4 text-sm", className)}>
      {facts.map((fact) => (
        <div key={fact.label} className="flex items-baseline justify-between gap-4 py-2">
          <dt className="shrink-0 text-slate-500">{fact.label}</dt>
          <dd className="min-w-0 break-words text-right font-semibold text-navy">
            {fact.value}
            {fact.detail && <span className="block text-xs font-normal text-slate-500">{fact.detail}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

interface CollapsibleOnMobileProps {
  isCompact: boolean;
  title: string;
  className?: string;
  children: ReactNode;
}

/** Starts closed on phones to shorten the booking screen; always open on desktop. */
function CollapsibleOnMobile({ isCompact, title, className, children }: CollapsibleOnMobileProps) {
  return (
    <details open={!isCompact} className={cn("group", className)}>
      <summary
        onClick={(event) => {
          if (!isCompact) event.preventDefault();
        }}
        className="flex list-none items-center justify-between gap-3 text-sm font-bold text-navy max-lg:min-h-6 lg:cursor-default [&::-webkit-details-marker]:hidden"
      >
        {title}
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-open:rotate-180 lg:hidden" aria-hidden="true" />
      </summary>
      {children}
    </details>
  );
}

interface InfoBlockProps {
  icon: LucideIcon;
  label: string;
  value: string;
  detail?: string;
}

function InfoBlock({ icon: Icon, label, value, detail }: InfoBlockProps) {
  return (
    <div className="rounded-md border border-slate-200 bg-white p-4">
      <div className="flex gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-navy/[0.08] text-navy">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase text-slate-500">{label}</p>
          <p className="mt-1 break-words font-bold text-navy">{value}</p>
          {detail && <p className="mt-1 break-words text-sm leading-5 text-slate-500">{detail}</p>}
        </div>
      </div>
    </div>
  );
}
