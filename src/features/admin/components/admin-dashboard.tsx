"use client";

import {
  ArrowUpRight,
  BarChart3,
  Bell,
  CalendarClock,
  CarTaxiFront,
  CheckCircle2,
  CircleDollarSign,
  ClipboardList,
  Copy,
  Globe2,
  History,
  Home,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  Phone,
  ShieldCheck,
  Users,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import {
  FormEvent,
  PointerEvent,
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
} from "firebase/firestore";
import type { QueryDocumentSnapshot } from "firebase/firestore";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminContentEditor } from "@/features/admin/components/admin-content-editor";
import { AdminAnalytics } from "@/features/admin/components/admin-analytics";
import { AdminFareControl } from "@/features/admin/components/admin-fare-control";
import { AdminSmsPanel } from "@/features/admin/components/admin-sms-panel";
import { normalizePhoneNumber } from "@/features/booking/lib/phone-number";
import { getClientAuth, getClientDb, isFirebaseConfigured } from "@/lib/firebase";
import { cn } from "@/lib/utils";
import type {
  AssignBookingRiderResult,
  BookingPaymentStatus,
  BookingRecord,
  BookingStatus,
  DispatchBookingStatus,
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

interface StableRefundRequest {
  key: string;
  requestId: string;
}

function createDispatchRequestId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `dispatch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`;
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
  switch (result.delivery) {
    case "sms_queued":
      return "Taxi number updated and the customer SMS was queued.";
    case "sms_already_exists":
      return "Taxi number updated; the customer SMS was already queued.";
    case "email_sent":
      return "Taxi number updated and emailed to the customer.";
    case "email_already_exists":
      return "Taxi number updated; the customer email was already sent.";
    case "no_recipient":
      return "Taxi number updated, but the customer has no valid phone number or email.";
    case "unchanged":
      return "This taxi number is already assigned to the booking.";
  }
}

type BookingFilter = "all" | "ready_now" | "past" | "tomorrow" | "future";
export type AdminPageView = "home" | "bookings" | "call-bookings" | "fare" | "analytics" | "content" | "history" | "profile";
type BookingHubView = "all" | "website" | "call";

const adminDestinations: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/admin", label: "Home", icon: Home },
  { href: "/admin/bookings", label: "Bookings", icon: ClipboardList },
  { href: "/admin/call-bookings", label: "Call bookings", icon: Phone },
  { href: "/admin/fare", label: "Fare adjustment", icon: CircleDollarSign },
  { href: "/admin/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/admin/content", label: "Web content", icon: Globe2 },
  { href: "/admin/history", label: "History", icon: History },
  { href: "/admin/profile", label: "Profile", icon: UserRound },
];

const bookingFilters: { value: BookingFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "ready_now", label: "Ready now" },
  { value: "past", label: "Past" },
  { value: "tomorrow", label: "Tomorrow" },
  { value: "future", label: "Future" },
];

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

function startOfDay(date: Date) {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next;
}

function parseScheduledAt(scheduledAt: string | null) {
  if (!scheduledAt) {
    return null;
  }

  const parsed = new Date(scheduledAt);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function getBookingFilterCategory(booking: BookingRecord): Exclude<BookingFilter, "all"> | null {
  if (
    booking.status === "completed" ||
    booking.status === "cancelled" ||
    booking.status === "rejected"
  ) {
    return "past";
  }

  if (booking.status === "tomorrow" || booking.status === "future") {
    return booking.status;
  }

  if (booking.bookingType === "now") {
    return "ready_now";
  }

  const scheduled = parseScheduledAt(booking.scheduledAt);

  if (!scheduled) {
    return null;
  }

  const now = new Date();

  if (scheduled.getTime() < now.getTime()) {
    return "past";
  }

  const today = startOfDay(now);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const dayAfter = new Date(tomorrow);
  dayAfter.setDate(dayAfter.getDate() + 1);

  if (scheduled.getTime() >= tomorrow.getTime() && scheduled.getTime() < dayAfter.getTime()) {
    return "tomorrow";
  }

  return "future";
}

function matchesBookingFilter(booking: BookingRecord, filter: BookingFilter) {
  if (filter === "all") {
    return true;
  }

  return getBookingFilterCategory(booking) === filter;
}

const statusLabels: Record<BookingStatus, string> = {
  payment_pending: "Payment pending",
  pending: "Pending",
  accepted: "Accepted",
  rejected: "Rejected",
  completed: "Completed",
  cancelled: "Canceled",
  tomorrow: "Tomorrow",
  future: "Future",
};

const statusStyles: Record<BookingStatus, string> = {
  payment_pending: "border-blue-200 bg-blue-50 text-blue-950",
  pending: "border-amber-200 bg-amber-50 text-amber-900",
  accepted: "border-emerald-200 bg-emerald-50 text-emerald-900",
  rejected: "border-red-200 bg-red-50 text-red-900",
  completed: "border-navy/20 bg-navy/5 text-navy",
  cancelled: "border-slate-200 bg-slate-100 text-slate-700",
  tomorrow: "border-sky-200 bg-sky-50 text-sky-950",
  future: "border-violet-200 bg-violet-50 text-violet-950",
};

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

function getTripTypeLabel(booking: BookingRecord) {
  return booking.isReturn ? "Return" : "One way";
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
    ["Trip type", getTripTypeLabel(booking)],
    ["Status", booking.status],
    ["Payment status", booking.paymentStatus ?? "Not available"],
    ["Payment method", getBookingPaymentLabel(booking)],
    ["Fare", formatMoney(booking.fare, booking.currency)],
    ["Route", formatRouteMetrics(booking)],
    ["Pickup", booking.pickup.address],
    ...(booking.stops ?? []).map(
      (stop, index): BookingCopyField => [`Stop ${index + 1}`, stop.address],
    ),
    ["Destination", booking.destination.address],
    ["Pickup time", formatBookingCopyTime(booking)],
    ["Customer", booking.contact.name],
    ["Phone", `${booking.contact.countryCode} ${booking.contact.phone}`],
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
    ["Customer Name", booking.contact.name],
    ["Pickup", booking.pickup.address],
    ["Drop-off", booking.destination.address],
    ...pickupTime,
    ["Vehicle Type", booking.vehicle],
    ["Trip Type", getTripTypeLabel(booking)],
    ["Contact Number", `${booking.contact.countryCode} ${booking.contact.phone}`],
    ["Fare", formatMoney(booking.fare, booking.currency)],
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

function getCreatedSortValue(booking: BookingRecord) {
  const value = booking.createdAt;

  if (
    value &&
    typeof value === "object" &&
    "toMillis" in value &&
    typeof value.toMillis === "function"
  ) {
    return value.toMillis();
  }

  return 0;
}

function toBookingRecord(bookingDoc: QueryDocumentSnapshot): BookingRecord {
  return {
    id: bookingDoc.id,
    ...(bookingDoc.data() as Omit<BookingRecord, "id">),
  };
}

function visibleBookingRecords(docs: QueryDocumentSnapshot[]) {
  return docs
    .map(toBookingRecord)
    .filter((booking) => booking.status !== "payment_pending")
    .sort((first, second) => getCreatedSortValue(second) - getCreatedSortValue(first));
}

function isClosedBooking(booking: BookingRecord) {
  return booking.status === "completed" || booking.status === "cancelled" || booking.status === "rejected";
}

const pageTitles: Record<AdminPageView, string> = {
  home: "Admin dashboard",
  bookings: "All bookings",
  "call-bookings": "Call bookings",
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
  const [bookingHubView, setBookingHubView] = useState<BookingHubView>("all");
  const [callPageMode, setCallPageMode] = useState<"records" | "sms">("records");
  const [menuOpen, setMenuOpen] = useState(false);

  function handleFilterChange(next: BookingFilter) {
    writePersistedBookingFilter(next);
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
  const [refundRideFare, setRefundRideFare] = useState("");
  const [isRefunding, setIsRefunding] = useState(false);
  const [refundNotice, setRefundNotice] = useState<string | null>(null);
  const [refundError, setRefundError] = useState<string | null>(null);
  const hasLoadedOlderBookingsRef = useRef(false);
  const copiedMessageTimerRef = useRef<number | null>(null);
  const copyHoldStartedAtRef = useRef<number | null>(null);
  const didCopyFullDetailsRef = useRef(false);
  const riderRequestRef = useRef<StableDispatchRequest | null>(null);
  const taxiRequestRef = useRef<StableDispatchRequest | null>(null);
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

    const bookingsQuery = query(
      collection(db, "bookings"),
      orderBy("createdAt", "desc"),
      limit(BOOKINGS_PAGE_SIZE),
    );

    return onSnapshot(
      bookingsQuery,
      (snapshot) => {
        const nextBookings = visibleBookingRecords(snapshot.docs);

        setLiveBookings(nextBookings);
        if (!hasLoadedOlderBookingsRef.current) {
          setOlderCursor(snapshot.docs.at(-1) ?? null);
          setHasOlderBookings(snapshot.docs.length === BOOKINGS_PAGE_SIZE);
        }
        setSelectedBookingId((currentId) => currentId ?? nextBookings[0]?.id ?? null);
      },
      (snapshotError) => {
        setError(snapshotError.message);
      },
    );
  }, [db, isAdmin]);

  useEffect(() => {
    return () => {
      if (copiedMessageTimerRef.current !== null) {
        window.clearTimeout(copiedMessageTimerRef.current);
      }
    };
  }, []);

  const bookings = useMemo(() => {
    const liveIds = new Set(liveBookings.map((booking) => booking.id));
    return [
      ...liveBookings,
      ...olderBookings.filter((booking) => !liveIds.has(booking.id)),
    ];
  }, [liveBookings, olderBookings]);

  const scopedBookings = useMemo(() => {
    if (view === "history") return bookings.filter(isClosedBooking);
    if (view === "call-bookings" || bookingHubView === "call") {
      return bookings.filter((booking) => booking.bookingSource === "call_booking");
    }
    if (view === "bookings" && bookingHubView === "all") return bookings;

    const openBookings = bookings.filter((booking) => !isClosedBooking(booking));
    return openBookings.filter((booking) => booking.bookingSource !== "call_booking");
  }, [bookingHubView, bookings, view]);

  const openBookingCount = useMemo(
    () => bookings.filter((booking) => !isClosedBooking(booking)).length,
    [bookings],
  );
  const effectiveFilter: BookingFilter = view !== "history" && filter === "past" ? "all" : filter;

  const filterCounts = useMemo(() => {
    const counts: Record<BookingFilter, number> = {
      all: scopedBookings.length,
      ready_now: 0,
      past: 0,
      tomorrow: 0,
      future: 0,
    };

    for (const booking of scopedBookings) {
      const category = getBookingFilterCategory(booking);
      if (category) {
        counts[category] += 1;
      }
    }

    return counts;
  }, [scopedBookings]);

  const filteredBookings = useMemo(
    () => view === "history" ? scopedBookings : scopedBookings.filter((booking) => matchesBookingFilter(booking, effectiveFilter)),
    [effectiveFilter, scopedBookings, view],
  );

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
    const stableRequest =
      currentRequest?.key === requestKey
        ? currentRequest
        : {
            key: requestKey,
            requestId: persistedRequestId ?? createDispatchRequestId(),
          };
    taxiRequestRef.current = stableRequest;
    setUpdatingTaxiBookingId(booking.id);

    try {
      const { updateBookingTaxi } = await import("@/features/booking/lib/booking-service");
      const result = await updateBookingTaxi({
        bookingId: booking.id,
        taxiNumber: nextTaxiNumber,
        requestId: stableRequest.requestId,
      });

      if (taxiRequestRef.current?.requestId === stableRequest.requestId) {
        taxiRequestRef.current = null;
      }
      if (selectedBookingIdRef.current === booking.id) {
        setTaxiNumber(result.taxiNumber);
        setTaxiNotice(getTaxiUpdateNotice(result));
        setTaxiNoticeIsWarning(result.delivery === "no_recipient");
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

    setUpdatingStatus(status);
    setError(null);
    setStatusNotice(null);

    try {
      const { updateBookingStatus: updateBookingStatusRequest } = await import(
        "@/features/booking/lib/booking-service"
      );
      const result = await updateBookingStatusRequest(
        selectedBooking.id,
        status,
      );
      const smsNotice =
        result.smsNotification === "queued"
          ? "customer SMS queued."
          : result.smsNotification === "already_exists"
            ? "customer SMS was already queued previously."
            : "SMS skipped because the customer phone number is invalid.";
      if (status === "accepted") {
        setStatusNotice(`Booking accepted — confirmation email processed; ${smsNotice}`);
      } else {
        setStatusNotice(`${statusLabels[status]} — ${smsNotice}`);
      }
    } catch (statusError) {
      setError(statusError instanceof Error ? statusError.message : "Unable to update booking status.");
    } finally {
      setUpdatingStatus(null);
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
      refundRequestRef.current = { key, requestId: createDispatchRequestId() };
    }
    setIsRefunding(true);
    setRefundError(null);
    setRefundNotice(null);
    try {
      const { refundBookingPayment } = await import("@/features/booking/lib/booking-service");
      const result = await refundBookingPayment({
        bookingId: selectedBooking.id,
        rideFareRefundCents,
        fullRefund,
        requestId: refundRequestRef.current.requestId,
      });
      setRefundNotice(
        `Refund created: $${formatFareCents(result.rideFareRefundCents)} ride fare + $${formatFareCents(result.surchargeRefundCents)} surcharge.`,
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
      const olderQuery = query(
        collection(db, "bookings"),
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
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-navy/8">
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
        <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <button type="button" className="inline-flex h-10 w-10 items-center justify-center rounded-md text-navy transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold xl:hidden" aria-label="Open admin menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((current) => !current)}><Menu className="h-5 w-5" aria-hidden="true" /></button>
          <Link href="/admin" className="flex min-w-0 items-center gap-2 rounded-md text-left transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 sm:gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-navy text-gold"><CarTaxiFront className="h-5 w-5" aria-hidden="true" /></span>
            <div className="hidden min-w-0 sm:block"><p className="truncate text-sm font-bold text-navy">Northern Silver Taxi Sydney</p><p className="truncate text-xs font-medium text-slate-500">{pageTitles[view]}</p></div>
          </Link>
          <nav className="hidden items-center gap-1 xl:flex" aria-label="Admin navigation">
            {adminDestinations.slice(0, 7).map((item) => { const Icon = item.icon; const active = item.href === "/admin" ? view === "home" : item.href.endsWith(view); return <Link key={item.href} href={item.href} className={cn("inline-flex h-9 items-center gap-2 rounded-md px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2", active ? "bg-navy text-white" : "text-navy hover:bg-slate-100")}><Icon className="h-4 w-4" aria-hidden="true" />{item.label}</Link>; })}
          </nav>
          <div className="flex items-center gap-1">
            <Link href="/admin/bookings" className="relative inline-flex h-10 w-10 items-center justify-center rounded-md text-navy transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold" aria-label={`${openBookingCount} open bookings`}><Bell className="h-5 w-5" aria-hidden="true" />{openBookingCount > 0 && <span className="absolute right-0 top-0 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-gold px-1 text-[9px] font-extrabold text-navy ring-2 ring-white">{openBookingCount > 99 ? "99+" : openBookingCount}</span>}</Link>
            <Link href="/admin/profile" className="hidden h-10 w-10 items-center justify-center rounded-md text-navy transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold xl:inline-flex" aria-label="Admin profile"><UserRound className="h-5 w-5" aria-hidden="true" /></Link>
          </div>
        </div>
        {menuOpen && <nav className="border-t border-slate-200 bg-white px-4 py-3 shadow-lg xl:hidden" aria-label="Admin menu"><div className="mx-auto grid max-w-2xl grid-cols-2 gap-2">{adminDestinations.map((item) => { const Icon = item.icon; return <Link key={item.href} href={item.href} onClick={() => setMenuOpen(false)} className="inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-sm font-semibold text-navy transition-colors hover:bg-slate-50"><Icon className="h-4 w-4" aria-hidden="true" />{item.label}</Link>; })}</div></nav>}
      </header>

      {view === "home" && <AdminHome user={user} openBookingCount={openBookingCount} />}
      {view === "fare" && <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6"><AdminFareControl /></div>}
      {view === "bookings" && <div className="mx-auto max-w-7xl px-4 pt-5 sm:px-6"><BookingHubTabs value={bookingHubView} onChange={setBookingHubView} /></div>}
      {view === "call-bookings" && <div className="mx-auto max-w-7xl px-4 pt-5 sm:px-6"><CallPageTabs value={callPageMode} onChange={setCallPageMode} /></div>}

      {view === "call-bookings" && callPageMode === "sms" ? (
        <AdminSmsPanel />
      ) : view === "bookings" || view === "call-bookings" || view === "history" ? (
        <div className="mx-auto grid max-w-7xl gap-5 px-5 pb-24 pt-5 lg:grid-cols-[380px_1fr] lg:pb-5">
          <section className="min-h-[320px] rounded-md border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-4 py-3">
            <h2 className="font-bold text-navy">{view === "history" ? "Closed bookings" : view === "call-bookings" || bookingHubView === "call" ? "Call booking queue" : bookingHubView === "website" ? "Website booking queue" : "All booking queue"}</h2>
            <p className="text-sm text-slate-500">
              {view === "history" || effectiveFilter === "all"
                ? `${scopedBookings.length} total requests`
                : `${filteredBookings.length} of ${scopedBookings.length} requests`}
            </p>
            {view !== "history" && <div className="mt-3 flex flex-wrap gap-1.5">
              {bookingFilters.filter((option) => option.value !== "past").map((option) => {
                const isActive = effectiveFilter === option.value;
                const count = filterCounts[option.value];

                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => handleFilterChange(option.value)}
                    className={cn(
                      "flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold",
                      isActive
                        ? "border-navy bg-navy text-white"
                        : "border-slate-200 bg-white text-slate-600 hover:border-navy/40 hover:text-navy",
                    )}
                    aria-pressed={isActive}
                  >
                    {option.label}
                    <span
                      className={cn(
                        "rounded-md px-1.5 py-0.5 text-[10px]",
                        isActive ? "bg-white/15 text-white" : "bg-slate-100 text-slate-600",
                      )}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>}
          </div>
          <div className="max-h-[calc(100svh-220px)] overflow-y-auto p-3">
            {filteredBookings.length === 0 ? (
              <div className="space-y-2">
                <p className="rounded-md bg-slate-50 p-4 text-sm text-slate-500">
                  {scopedBookings.length === 0
                    ? "No booking requests yet."
                    : "No booking requests match this filter."}
                </p>
                {hasOlderBookings && (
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
                        onClick={() => setSelectedBookingId(booking.id)}
                        className="min-w-0 p-3 text-left transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-inset"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="truncate font-bold text-navy">{booking.contact.name}</p>
                              {booking.bookingSource === "call_booking" && (
                                <span className="shrink-0 rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-800">
                                  Call booking
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-sm text-slate-500">{getBookingTime(booking)}</p>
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
                      <div className="flex items-start p-3 pl-0">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-9 px-2 text-xs"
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
                          {isCopied ? "Copied" : "Copy"}
                        </Button>
                      </div>
                    </div>
                  );
                })}
                {hasOlderBookings && (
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

        <section className="rounded-md border border-slate-200 bg-white">
          {!selectedBooking ? (
            <div className="p-5 text-sm text-slate-500">Select a booking request.</div>
          ) : (
            <div>
              <div className="border-b border-slate-200 p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-slate-500">Reference</p>
                    <h2 className="mt-1 font-mono text-xl font-bold text-navy">
                      {selectedBooking.displayId ?? selectedBooking.id}
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedBooking.bookingSource === "call_booking" && (
                      <span className="rounded-md border border-violet-200 bg-violet-50 px-3 py-2 text-sm font-bold text-violet-800">
                        Call booking
                      </span>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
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
                    <span
                      className={cn(
                        "rounded-md border px-3 py-2 text-sm font-bold",
                        statusStyles[selectedBooking.status],
                      )}
                    >
                      {statusLabels[selectedBooking.status]}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid gap-5 p-5 xl:grid-cols-[1fr_280px]">
                <div className="space-y-5">
                  <div className="grid gap-3 md:grid-cols-2">
                    <InfoBlock
                      icon={UserRound}
                      label="Passenger"
                      value={selectedBooking.contact.name}
                      detail={`${selectedBooking.contact.countryCode} ${selectedBooking.contact.phone}`}
                    />
                    <InfoBlock
                      icon={CalendarClock}
                      label="Pickup time"
                      value={getBookingTime(selectedBooking)}
                      detail={`Created ${formatDateTime(selectedBooking.createdAt)}`}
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

                  <div className="grid gap-3 md:grid-cols-3">
                    <InfoBlock
                      icon={CheckCircle2}
                      label="Fare"
                      value={`$${formatMoney(selectedBooking.fare, selectedBooking.currency)}`}
                      detail={selectedBooking.fixedPrice ? "Fixed price" : "Metered estimate"}
                    />
                    <InfoBlock
                      icon={CheckCircle2}
                      label="Payment"
                      value={
                        selectedBooking.paymentStatus
                          ? paymentStatusLabels[selectedBooking.paymentStatus]
                          : "Not available"
                      }
                      detail={
                        selectedBooking.paymentStatus === "pay_to_driver"
                          ? "Collected by driver"
                          : selectedBooking.captureDeadline
                            ? `Capture by ${formatDateTime(selectedBooking.captureDeadline)}`
                            : selectedBooking.stripePaymentIntentId ?? "Stripe intent pending"
                      }
                    />
                    <InfoBlock
                      icon={MapPin}
                      label="Distance"
                      value={
                        selectedBooking.routeMetricsStatus === "unavailable"
                          ? "Unavailable"
                          : `${selectedBooking.routeDistanceKm.toFixed(1)} km`
                      }
                      detail={
                        selectedBooking.routeMetricsStatus === "unavailable"
                          ? "Manual fare"
                          : selectedBooking.routeDurationText ?? "Duration unavailable"
                      }
                    />
                  </div>

                  {selectedBooking.fareBreakdown && (
                    <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
                      <p className="text-sm font-bold text-navy">Fare breakdown</p>
                      <dl className="mt-3 grid gap-2 text-sm text-slate-600 sm:grid-cols-2">
                        <div className="flex justify-between gap-3">
                          <dt>Calculated fare</dt>
                          <dd>${formatFareCents(selectedBooking.fareBreakdown.calculatedFareCents)}</dd>
                        </div>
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
                    </div>
                  )}

                  {selectedBooking.paymentStatus === "captured" &&
                    typeof selectedBooking.rideFareCents === "number" && (
                      <div className="rounded-md border border-slate-200 bg-white p-4">
                        <p className="text-sm font-bold text-navy">Payment refund adjustment</p>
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
                      </div>
                    )}

                  <div className="grid gap-3 md:grid-cols-3">
                    <InfoBlock icon={Phone} label="Vehicle" value={selectedBooking.vehicle} />
                    <InfoBlock
                      icon={Users}
                      label="Passengers"
                      value={getPassengerPreference(selectedBooking)}
                      detail={selectedBooking.bookFullVehicle ? "Whole vehicle reserved" : undefined}
                    />
                    <InfoBlock
                      icon={ClipboardList}
                      label="Trip type"
                      value={getTripTypeLabel(selectedBooking)}
                      detail={getBookingSourceLabel(selectedBooking)}
                    />
                  </div>

                  <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
                    <p className="text-sm font-bold text-navy">Driver notes</p>
                    <p className="mt-2 min-h-10 text-sm leading-6 text-slate-600">
                      {selectedBooking.notes || "No notes provided."}
                    </p>
                  </div>
                </div>

                <aside className="space-y-4">
                  <section className="rounded-md border border-slate-200 p-4">
                    <h3 className="font-bold text-navy">Dispatch assignment</h3>
                    <p className="mt-1 text-xs leading-5 text-slate-500">
                      Send dispatch details to a rider, or notify the customer when their taxi changes.
                    </p>

                    {canManageSelectedDispatch ? (
                      <div className="mt-4 space-y-5">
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
                          <p id="rider-phone-help" className="mt-1 text-xs text-slate-500">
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
                          className="border-t border-slate-200 pt-5"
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
                          <p id="taxi-number-help" className="mt-1 text-xs text-slate-500">
                            Saves the replacement taxi and sends only the new taxi number to the customer.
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
                  </section>

                  <section className="rounded-md border border-slate-200 p-4">
                    <h3 className="font-bold text-navy">Update status</h3>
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
                    {statusNotice && (
                      <div className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">
                        {statusNotice}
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

      <MobileAdminNav view={view} />
    </main>
  );
}

function AdminHome({ user, openBookingCount }: { user: User; openBookingCount: number }) {
  const rawName = user.displayName?.trim() || user.email?.split("@")[0] || "Admin";
  const name = rawName.charAt(0).toUpperCase() + rawName.slice(1);
  const cards = [
    { href: "/admin/bookings", label: "All bookings", description: "Review and manage active requests", icon: ClipboardList },
    { href: "/admin/call-bookings", label: "Call bookings", description: "Call records and SMS bookings", icon: Phone },
    { href: "/admin/fare", label: "Fare adjustment", description: "Pricing, tolls and surcharges", icon: CircleDollarSign },
    { href: "/admin/analytics", label: "Analytics", description: "Website and booking performance", icon: BarChart3 },
    { href: "/admin/content", label: "Website content", description: "Manage public website copy", icon: Globe2 },
    { href: "/admin/history", label: "Booking history", description: "Completed and closed requests", icon: History },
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
  const items: Array<{ value: BookingHubView; label: string }> = [{ value: "all", label: "All" }, { value: "website", label: "Website" }, { value: "call", label: "Call" }];
  return <div className="grid grid-cols-3 gap-2 rounded-2xl bg-white p-2 shadow-sm" role="tablist" aria-label="Booking sources">{items.map((item) => <button key={item.value} type="button" role="tab" aria-selected={value === item.value} onClick={() => onChange(item.value)} className={cn("min-h-11 rounded-xl px-3 text-sm font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold", value === item.value ? "bg-navy text-white" : "text-slate-600 hover:bg-slate-100")}>{item.label}</button>)}</div>;
}

function CallPageTabs({ value, onChange }: { value: "records" | "sms"; onChange: (value: "records" | "sms") => void }) {
  return <div className="grid grid-cols-2 gap-2 rounded-2xl bg-white p-2 shadow-sm" role="tablist" aria-label="Call booking tools"><button type="button" role="tab" aria-selected={value === "records"} onClick={() => onChange("records")} className={cn("min-h-11 rounded-xl px-3 text-sm font-bold", value === "records" ? "bg-navy text-white" : "text-slate-600")}>Call bookings</button><button type="button" role="tab" aria-selected={value === "sms"} onClick={() => onChange("sms")} className={cn("min-h-11 rounded-xl px-3 text-sm font-bold", value === "sms" ? "bg-navy text-white" : "text-slate-600")}>Create / SMS</button></div>;
}

function MobileAdminNav({ view }: { view: AdminPageView }) {
  const items = [{ href: "/admin", label: "Home", icon: Home, active: view === "home" }, { href: "/admin/bookings", label: "Bookings", icon: CalendarClock, active: view === "bookings" || view === "call-bookings" || view === "history" }, { href: "/admin/profile", label: "Profile", icon: UserRound, active: view === "profile" }];
  return <nav className="fixed inset-x-0 bottom-0 z-[80] grid grid-cols-3 border-t border-slate-200 bg-white/95 px-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-2 shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur xl:hidden" aria-label="Primary admin navigation">{items.map((item) => { const Icon = item.icon; return <Link key={item.href} href={item.href} aria-current={item.active ? "page" : undefined} className={cn("relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-md text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold", item.active ? "text-navy" : "text-slate-500 hover:bg-slate-50")}><Icon className="h-5 w-5" aria-hidden="true" />{item.label}{item.active && <span className="absolute inset-x-6 bottom-0 h-0.5 rounded-full bg-gold" />}</Link>; })}</nav>;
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
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-navy/8 text-navy">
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
