import type { QueryDocumentSnapshot } from "firebase/firestore";
import { PRICING_TIME_ZONE, parseSydneyDateTimeLocal } from "@/features/booking/lib/fare-config";
import { resolveWebsiteId, type WebsiteId } from "@/features/websites/websites";
import type {
  BookingRecord,
  BookingStatus,
  DispatchBookingStatus,
} from "@/features/booking/types/booking";

export function createDispatchRequestId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `dispatch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`;
}

export const statusLabels: Record<BookingStatus, string> = {
  payment_pending: "Payment pending",
  pending: "Pending",
  accepted: "Accepted",
  rejected: "Rejected",
  completed: "Completed",
  cancelled: "Canceled",
  tomorrow: "Tomorrow",
  future: "Future",
};

export const statusStyles: Record<BookingStatus, string> = {
  payment_pending: "border-blue-200 bg-blue-50 text-blue-950",
  pending: "border-amber-200 bg-amber-50 text-amber-900",
  accepted: "border-emerald-200 bg-emerald-50 text-emerald-900",
  rejected: "border-red-200 bg-red-50 text-red-900",
  completed: "border-navy/20 bg-navy/5 text-navy",
  cancelled: "border-slate-200 bg-slate-100 text-slate-700",
  tomorrow: "border-sky-200 bg-sky-50 text-sky-950",
  future: "border-violet-200 bg-violet-50 text-violet-950",
};

/** Solid swatch for each status, matching the hue of `statusStyles`. */
export const statusDotStyles: Record<DispatchBookingStatus, string> = {
  pending: "bg-amber-500",
  accepted: "bg-emerald-500",
  tomorrow: "bg-sky-500",
  future: "bg-violet-500",
  completed: "bg-navy",
  cancelled: "bg-slate-400",
  rejected: "bg-red-500",
};

/** Statuses shown on the booking calendar, in display order. */
export const CALENDAR_STATUSES: DispatchBookingStatus[] = [
  "pending",
  "accepted",
  "tomorrow",
  "future",
  "completed",
  "cancelled",
  "rejected",
];

export function getBookingCreatedAtMs(booking: BookingRecord): number | null {
  const createdAt = booking.createdAt as { toMillis?: () => number } | null | undefined;

  return typeof createdAt?.toMillis === "function" ? createdAt.toMillis() : null;
}

export function resolveBookingWebsiteId(booking: BookingRecord): WebsiteId | null {
  return resolveWebsiteId(booking.websiteId, getBookingCreatedAtMs(booking));
}

export function getCreatedSortValue(booking: BookingRecord) {
  return getBookingCreatedAtMs(booking) ?? 0;
}

export function toBookingRecord(bookingDoc: QueryDocumentSnapshot): BookingRecord {
  return {
    id: bookingDoc.id,
    ...(bookingDoc.data() as Omit<BookingRecord, "id">),
  };
}

export function visibleBookingRecords(docs: QueryDocumentSnapshot[]) {
  return docs
    .map(toBookingRecord)
    .filter((booking) => booking.status !== "payment_pending")
    .sort((first, second) => getCreatedSortValue(second) - getCreatedSortValue(first));
}

const PHONE_SEARCH_PATTERN = /^[\d\s()+-]+$/;
const MIN_PHONE_SEARCH_DIGITS = 3;

/**
 * Whether a booking matches the list search box. Phone numbers are compared by
 * digits and without the leading 0, so "0412 345 678" finds "+61412345678".
 */
export function matchesBookingSearch(booking: BookingRecord, search: string) {
  const term = search.trim().toLowerCase();
  if (!term) return true;

  const searchableText = [
    booking.contact.name,
    booking.displayId,
    booking.id,
    booking.pickup.label,
    booking.pickup.address,
    booking.destination.label,
    booking.destination.address,
  ]
    .join(" ")
    .toLowerCase();
  if (searchableText.includes(term)) return true;

  if (!PHONE_SEARCH_PATTERN.test(term)) return false;

  const digits = term.replace(/\D/g, "").replace(/^0+/, "");
  if (digits.length < MIN_PHONE_SEARCH_DIGITS) return false;

  return [`${booking.contact.countryCode ?? ""}${booking.contact.phone ?? ""}`, booking.contact.phoneE164 ?? ""]
    .some((phone) => phone.replace(/\D/g, "").includes(digits));
}

/** Google Maps directions for the whole trip, including any stops. */
export function buildBookingDirectionsUrl(booking: BookingRecord) {
  const stops = (booking.stops ?? []).map((stop) => stop.address);
  const params = new URLSearchParams({
    api: "1",
    origin: booking.pickup.address,
    destination: booking.destination.address,
    ...(stops.length > 0 ? { waypoints: stops.join("|") } : {}),
  });

  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

function getSydneyYear(date: Date) {
  return new Intl.DateTimeFormat("en-AU", { timeZone: PRICING_TIME_ZONE, year: "numeric" }).format(date);
}

/**
 * When the booking reached the portal, in Sydney time — e.g. "Thu 10 Sep, 2:35 pm".
 * The year is added only for bookings received in an earlier or later year.
 */
export function formatBookingReceivedAt(booking: BookingRecord, now: Date = new Date()) {
  const createdAtMs = getBookingCreatedAtMs(booking);

  if (createdAtMs === null) {
    return null;
  }

  return formatSydneyMoment(new Date(createdAtMs), now);
}

/** The pickup in the same short Sydney form, whatever the device's own locale is. */
export function formatBookingPickupAt(booking: BookingRecord, now: Date = new Date()) {
  if (booking.bookingType === "now") {
    return "Book for now";
  }

  const pickup = booking.scheduledAt ? parseSydneyDateTimeLocal(booking.scheduledAt) : null;

  return pickup ? formatSydneyMoment(pickup, now) : "Not set";
}

function formatSydneyMoment(moment: Date, now: Date) {
  const showYear = getSydneyYear(moment) !== getSydneyYear(now);

  return new Intl.DateTimeFormat("en-AU", {
    timeZone: PRICING_TIME_ZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(showYear ? { year: "numeric" as const } : {}),
    hour: "numeric",
    minute: "2-digit",
  }).format(moment);
}

/**
 * One line for a place. The address usually already starts with the label, so
 * printing both just repeats it.
 */
export function getPlaceText({ label, address }: { label: string; address: string }) {
  return address.toLowerCase().includes(label.toLowerCase())
    ? address
    : [label, address].filter(Boolean).join(" · ");
}
