import {
  parseSydneyDateTimeLocal,
  toSydneyDateTimeLocalValue,
} from "@/features/booking/lib/fare-config";
import type { BookingRecord, BookingStatus, DispatchBookingStatus } from "@/features/booking/types/booking";
import { CALENDAR_STATUSES, getBookingCreatedAtMs } from "./admin-bookings";

/** A Sydney calendar date, "YYYY-MM-DD". Sorts correctly as a plain string. */
export type DateKey = string;

export interface CalendarMonth {
  year: number;
  /** 0-based, like Date#getMonth. */
  month: number;
}

export interface CalendarDay {
  key: DateKey;
  day: number;
  inMonth: boolean;
  isToday: boolean;
}

export type DateSelection =
  | { mode: "range"; start: DateKey; end: DateKey }
  | { mode: "days"; days: DateKey[] }
  | null;

export interface DateBounds {
  start: DateKey;
  endExclusive: DateKey;
}

export type StatusCounts = Record<DispatchBookingStatus, number>;

/** Longest from→to range the filter accepts, to keep the range query bounded. */
export const MAX_RANGE_DAYS = 92;

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 24 * 60 * 60 * 1000;

export function isDateKey(value: unknown): value is DateKey {
  if (typeof value !== "string") return false;
  const match = value.match(DATE_KEY_PATTERN);
  if (!match) return false;
  return utcToDateKey(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) === value;
}

function dateKeyToUtc(key: DateKey) {
  const [year, month, day] = key.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

function utcToDateKey(ms: number): DateKey {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(key: DateKey, days: number): DateKey {
  return utcToDateKey(dateKeyToUtc(key) + days * DAY_MS);
}

export function daysBetween(from: DateKey, to: DateKey) {
  return Math.round((dateKeyToUtc(to) - dateKeyToUtc(from)) / DAY_MS);
}

export function todayDateKey(now: Date = new Date()): DateKey {
  return toSydneyDateTimeLocalValue(now).slice(0, 10);
}

/** "14 Sep", or "Mon 14 Sep" with `withWeekday`. */
export function formatDateKey(key: DateKey, { withWeekday = false }: { withWeekday?: boolean } = {}) {
  return new Intl.DateTimeFormat("en-AU", {
    timeZone: "UTC",
    ...(withWeekday ? { weekday: "short" as const } : {}),
    day: "numeric",
    month: "short",
  }).format(new Date(dateKeyToUtc(key)));
}

/**
 * The Sydney day a booking belongs to on the calendar: its pickup date, or for
 * "Book for now" jobs the day it was received.
 */
export function getBookingDateKey(booking: BookingRecord): DateKey | null {
  return getBookingCalendarTime(booking)?.slice(0, 10) ?? null;
}

/** Sydney "YYYY-MM-DDTHH:mm" the booking sits at on the calendar; sorts chronologically. */
export function getBookingCalendarTime(booking: BookingRecord): string | null {
  if (booking.bookingType !== "now" && isDateKey(booking.scheduledAt?.slice(0, 10))) {
    return booking.scheduledAt;
  }

  const createdAtMs = getBookingCreatedAtMs(booking);
  return createdAtMs === null ? null : toSydneyDateTimeLocalValue(new Date(createdAtMs));
}

export function compareByCalendarTime(first: BookingRecord, second: BookingRecord) {
  return (getBookingCalendarTime(first) ?? "").localeCompare(getBookingCalendarTime(second) ?? "");
}

export type BookingQueue = "ready_now" | "tomorrow" | "future";

/**
 * Which dispatch queue an open booking belongs in, by its Sydney pickup date.
 * "Book for now" jobs, today's pickups and overdue pickups are ready now. The
 * Tomorrow / Future statuses only drive the customer SMS, so a booking moves
 * along by itself as its pickup day comes round.
 */
export function getBookingQueue(booking: BookingRecord, today: DateKey = todayDateKey()): BookingQueue | null {
  if (booking.bookingType === "now") return "ready_now";

  const pickupDate = getBookingDateKey(booking);
  if (!pickupDate) return null;
  if (pickupDate <= today) return "ready_now";
  if (pickupDate === addDays(today, 1)) return "tomorrow";
  return "future";
}

export type PickupCountdownTone = "late" | "soon" | "later";

export interface PickupCountdown {
  label: string;
  tone: PickupCountdownTone;
}

const CLOSED_STATUSES = new Set<BookingStatus>(["completed", "cancelled", "rejected"]);
const MINUTE_MS = 60 * 1000;
const HOUR_MINUTES = 60;
const DAY_MINUTES = 24 * HOUR_MINUTES;

/**
 * How close an open booking's pickup is, for its list badge. Pickups more than a
 * day away get no badge, because the pickup date already covers them.
 */
export function getPickupCountdown(booking: BookingRecord, nowMs: number): PickupCountdown | null {
  if (CLOSED_STATUSES.has(booking.status)) return null;
  if (booking.bookingType === "now") return { label: "Now", tone: "soon" };

  const pickupMs = booking.scheduledAt ? parseSydneyDateTimeLocal(booking.scheduledAt)?.getTime() : undefined;
  if (pickupMs === undefined) return null;

  const minutesAway = (pickupMs - nowMs) / MINUTE_MS;

  if (minutesAway > DAY_MINUTES) return null;
  if (minutesAway > 0) {
    const minutes = Math.ceil(minutesAway);

    return minutes < HOUR_MINUTES
      ? { label: `in ${minutes} min`, tone: "soon" }
      : { label: `in ${Math.floor(minutes / HOUR_MINUTES)} h`, tone: minutes <= HOUR_MINUTES ? "soon" : "later" };
  }

  const minutesLate = Math.floor(-minutesAway);

  if (minutesLate < 1) return { label: "Due now", tone: "soon" };
  if (minutesLate < HOUR_MINUTES) return { label: `${minutesLate} min late`, tone: "late" };
  if (minutesLate < DAY_MINUTES) return { label: `${Math.floor(minutesLate / HOUR_MINUTES)} h late`, tone: "late" };
  return { label: `${Math.floor(minutesLate / DAY_MINUTES)} d late`, tone: "late" };
}

// ---------------------------------------------------------------------------
// Month grid
// ---------------------------------------------------------------------------

export const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function monthOfDateKey(key: DateKey): CalendarMonth {
  const [year, month] = key.split("-").map(Number);
  return { year, month: month - 1 };
}

export function shiftMonth({ year, month }: CalendarMonth, delta: number): CalendarMonth {
  const shifted = new Date(Date.UTC(year, month + delta, 1));
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() };
}

export function formatMonthTitle({ year, month }: CalendarMonth) {
  return new Intl.DateTimeFormat("en-AU", { timeZone: "UTC", month: "long", year: "numeric" }).format(
    new Date(Date.UTC(year, month, 1)),
  );
}

/** Six Monday-first weeks covering the month. */
export function buildMonthGrid({ year, month }: CalendarMonth, today: DateKey = todayDateKey()): CalendarDay[] {
  const firstOfMonth = Date.UTC(year, month, 1);
  const mondayOffset = (new Date(firstOfMonth).getUTCDay() + 6) % 7;
  const gridStart = firstOfMonth - mondayOffset * DAY_MS;

  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(gridStart + index * DAY_MS);
    const key = utcToDateKey(date.getTime());

    return {
      key,
      day: date.getUTCDate(),
      inMonth: date.getUTCMonth() === month,
      isToday: key === today,
    };
  });
}

export function gridBounds(grid: CalendarDay[]): DateBounds {
  return { start: grid[0].key, endExclusive: addDays(grid[grid.length - 1].key, 1) };
}

// ---------------------------------------------------------------------------
// Date selection (bookings list filter)
// ---------------------------------------------------------------------------

/** Orders the ends and caps the span at MAX_RANGE_DAYS. */
export function normalizeRange(first: DateKey, second: DateKey): DateSelection {
  const start = first <= second ? first : second;
  const end = first <= second ? second : first;
  const cappedEnd = daysBetween(start, end) >= MAX_RANGE_DAYS ? addDays(start, MAX_RANGE_DAYS - 1) : end;

  return { mode: "range", start, end: cappedEnd };
}

export function normalizeDays(days: DateKey[]): DateSelection {
  const unique = [...new Set(days.filter(isDateKey))].sort();
  return unique.length > 0 ? { mode: "days", days: unique } : null;
}

export function selectionBounds(selection: DateSelection): DateBounds | null {
  if (!selection) return null;

  if (selection.mode === "range") {
    return { start: selection.start, endExclusive: addDays(selection.end, 1) };
  }

  if (selection.days.length === 0) return null;
  return { start: selection.days[0], endExclusive: addDays(selection.days[selection.days.length - 1], 1) };
}

export function selectionMatches(selection: DateSelection, key: DateKey | null) {
  if (!selection) return true;
  if (!key) return false;
  if (selection.mode === "range") return key >= selection.start && key <= selection.end;
  return selection.days.includes(key);
}

export function selectionLabel(selection: DateSelection) {
  if (!selection) return "All dates";

  if (selection.mode === "range") {
    return selection.start === selection.end
      ? formatDateKey(selection.start)
      : `${formatDateKey(selection.start)} – ${formatDateKey(selection.end)}`;
  }

  return selection.days.length === 1
    ? formatDateKey(selection.days[0])
    : `${selection.days.length} days`;
}

/** Reads `?dates=a,b,c` or `?from=a&to=b` so other pages can deep-link a filter. */
export function parseDatesParam(search: string): DateSelection {
  const params = new URLSearchParams(search);
  const dates = params.get("dates");

  if (dates) {
    return normalizeDays(dates.split(","));
  }

  const from = params.get("from");
  const to = params.get("to");

  if (isDateKey(from)) {
    return normalizeRange(from, isDateKey(to) ? to : from);
  }

  return null;
}

export function buildDatesQuery(selection: DateSelection) {
  if (!selection) return "";
  if (selection.mode === "range") return `?from=${selection.start}&to=${selection.end}`;
  return `?dates=${selection.days.join(",")}`;
}

// ---------------------------------------------------------------------------
// Counts
// ---------------------------------------------------------------------------

export function emptyStatusCounts(): StatusCounts {
  return Object.fromEntries(CALENDAR_STATUSES.map((status) => [status, 0])) as StatusCounts;
}

export function countBookingsByDay(bookings: BookingRecord[]) {
  const counts = new Map<DateKey, StatusCounts>();

  for (const booking of bookings) {
    if (booking.status === "payment_pending") continue;

    const key = getBookingDateKey(booking);
    if (!key) continue;

    const dayCounts = counts.get(key) ?? emptyStatusCounts();
    dayCounts[booking.status] += 1;
    counts.set(key, dayCounts);
  }

  return counts;
}
