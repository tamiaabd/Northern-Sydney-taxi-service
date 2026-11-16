import { describe, expect, it } from "vitest";
import type { BookingRecord } from "@/features/booking/types/booking";
import { formatBookingReceivedAt } from "./admin-bookings";
import {
  MAX_RANGE_DAYS,
  addDays,
  buildDatesQuery,
  buildMonthGrid,
  compareByCalendarTime,
  countBookingsByDay,
  getBookingDateKey,
  getBookingQueue,
  getPickupCountdown,
  normalizeDays,
  normalizeRange,
  parseDatesParam,
  selectionBounds,
  selectionLabel,
  selectionMatches,
  todayDateKey,
} from "./booking-calendar";

function timestamp(iso: string) {
  const ms = Date.parse(iso);
  return { toMillis: () => ms };
}

function booking(overrides: Partial<BookingRecord>): BookingRecord {
  return {
    id: "b1",
    status: "pending",
    bookingType: "later",
    scheduledAt: "2026-09-14T09:30",
    createdAt: timestamp("2026-09-01T00:00:00Z"),
    ...overrides,
  } as BookingRecord;
}

describe("getBookingDateKey", () => {
  it("uses the pickup date for scheduled bookings", () => {
    expect(getBookingDateKey(booking({ scheduledAt: "2026-09-14T23:45" }))).toBe("2026-09-14");
  });

  it("uses the Sydney day received for book-now jobs", () => {
    // 14:30 UTC on 13 Sep is 00:30 on 14 Sep in Sydney (AEST, UTC+10).
    const nowJob = booking({
      bookingType: "now",
      scheduledAt: null,
      createdAt: timestamp("2026-09-13T14:30:00Z"),
    });
    expect(getBookingDateKey(nowJob)).toBe("2026-09-14");
  });

  it("returns null when there is no usable date", () => {
    expect(getBookingDateKey(booking({ bookingType: "now", scheduledAt: null, createdAt: null }))).toBeNull();
  });

  it("orders bookings by calendar time", () => {
    const late = booking({ id: "late", scheduledAt: "2026-09-14T18:00" });
    const early = booking({ id: "early", scheduledAt: "2026-09-14T06:15" });
    expect([late, early].sort(compareByCalendarTime).map((b) => b.id)).toEqual(["early", "late"]);
  });
});

describe("getPickupCountdown", () => {
  // 09:30 on 14 Sep in Sydney (AEST, UTC+10).
  const pickup = booking({ scheduledAt: "2026-09-14T09:30" });
  const pickupMs = Date.parse("2026-09-13T23:30:00Z");
  const minutes = (count: number) => count * 60_000;

  it.each([
    [minutes(25), "in 25 min", "soon"],
    [minutes(59), "in 59 min", "soon"],
    [minutes(60), "in 1 h", "soon"],
    [minutes(61), "in 1 h", "later"],
    [minutes(195), "in 3 h", "later"],
    [minutes(24 * 60), "in 24 h", "later"],
    [0, "Due now", "soon"],
    [-minutes(0.5), "Due now", "soon"],
    [-minutes(12), "12 min late", "late"],
    [-minutes(135), "2 h late", "late"],
    [-minutes(3 * 24 * 60), "3 d late", "late"],
  ])("with the pickup %d ms away shows %s", (msAway, label, tone) => {
    expect(getPickupCountdown(pickup, pickupMs - msAway)).toEqual({ label, tone });
  });

  it("reads the pickup as Sydney time across daylight saving", () => {
    // 09:30 on 14 Oct in Sydney is AEDT, UTC+11.
    const summerPickup = booking({ scheduledAt: "2026-10-14T09:30" });

    expect(getPickupCountdown(summerPickup, Date.parse("2026-10-13T22:00:00Z"))?.label).toBe("in 30 min");
  });

  it("leaves pickups more than a day away to the date", () => {
    expect(getPickupCountdown(pickup, pickupMs - minutes(24 * 60 + 1))).toBeNull();
  });

  it("marks book-now jobs as now", () => {
    expect(getPickupCountdown(booking({ bookingType: "now", scheduledAt: null }), pickupMs)).toEqual({
      label: "Now",
      tone: "soon",
    });
  });

  it.each(["completed", "cancelled", "rejected"] as const)("shows nothing once %s", (status) => {
    expect(getPickupCountdown(booking({ status }), pickupMs)).toBeNull();
  });

  it("shows nothing without a usable pickup time", () => {
    expect(getPickupCountdown(booking({ scheduledAt: null }), pickupMs)).toBeNull();
    expect(getPickupCountdown(booking({ scheduledAt: "soon" }), pickupMs)).toBeNull();
  });
});

describe("getBookingQueue", () => {
  it("moves a Tomorrow booking to Ready now on its pickup day", () => {
    const tomorrowJob = booking({ status: "tomorrow", scheduledAt: "2026-09-13T08:00" });

    expect(getBookingQueue(tomorrowJob, "2026-09-12")).toBe("tomorrow");
    expect(getBookingQueue(tomorrowJob, "2026-09-13")).toBe("ready_now");
    // Still open after the pickup has passed: keep it in front of the dispatcher.
    expect(getBookingQueue(tomorrowJob, "2026-09-14")).toBe("ready_now");
  });

  it("moves a Future booking through Tomorrow to Ready now", () => {
    const futureJob = booking({ status: "future", scheduledAt: "2026-09-20T17:30" });

    expect(getBookingQueue(futureJob, "2026-09-12")).toBe("future");
    expect(getBookingQueue(futureJob, "2026-09-19")).toBe("tomorrow");
    expect(getBookingQueue(futureJob, "2026-09-20")).toBe("ready_now");
  });

  it("puts later-today pickups and book-now jobs in Ready now", () => {
    expect(getBookingQueue(booking({ scheduledAt: "2026-09-12T23:30" }), "2026-09-12")).toBe("ready_now");
    expect(getBookingQueue(booking({ bookingType: "now", scheduledAt: null }), "2026-09-12")).toBe("ready_now");
  });

  it("ignores the stored status when it disagrees with the pickup date", () => {
    expect(getBookingQueue(booking({ status: "tomorrow", scheduledAt: "2026-09-25T09:00" }), "2026-09-12")).toBe("future");
    expect(getBookingQueue(booking({ status: "future", scheduledAt: "2026-09-13T09:00" }), "2026-09-12")).toBe("tomorrow");
  });

  it("returns null when there is no usable date", () => {
    expect(getBookingQueue(booking({ scheduledAt: null, createdAt: null }), "2026-09-12")).toBeNull();
  });
});

describe("buildMonthGrid", () => {
  it("lays out six Monday-first weeks", () => {
    const grid = buildMonthGrid({ year: 2026, month: 8 }, "2026-09-10");

    expect(grid).toHaveLength(42);
    // 1 Sep 2026 is a Tuesday, so the grid opens on Monday 31 Aug.
    expect(grid[0]).toMatchObject({ key: "2026-08-31", inMonth: false });
    expect(grid[1]).toMatchObject({ key: "2026-09-01", day: 1, inMonth: true });
    expect(grid.find((day) => day.isToday)?.key).toBe("2026-09-10");
    expect(grid.filter((day) => day.inMonth)).toHaveLength(30);
  });
});

describe("date selection", () => {
  it("matches an inclusive range and orders reversed ends", () => {
    const range = normalizeRange("2026-09-14", "2026-09-10");

    expect(range).toEqual({ mode: "range", start: "2026-09-10", end: "2026-09-14" });
    expect(selectionMatches(range, "2026-09-10")).toBe(true);
    expect(selectionMatches(range, "2026-09-14")).toBe(true);
    expect(selectionMatches(range, "2026-09-15")).toBe(false);
    expect(selectionBounds(range)).toEqual({ start: "2026-09-10", endExclusive: "2026-09-15" });
    expect(selectionLabel(range)).toBe(`10 ${formatMonthShort()} – 14 ${formatMonthShort()}`);
  });

  it("caps long ranges", () => {
    const range = normalizeRange("2026-01-01", "2026-12-31");
    expect(range).toEqual({ mode: "range", start: "2026-01-01", end: addDays("2026-01-01", MAX_RANGE_DAYS - 1) });
  });

  it("matches only the picked days", () => {
    const days = normalizeDays(["2026-09-20", "2026-09-12", "2026-09-12", "not-a-date"]);

    expect(days).toEqual({ mode: "days", days: ["2026-09-12", "2026-09-20"] });
    expect(selectionMatches(days, "2026-09-12")).toBe(true);
    expect(selectionMatches(days, "2026-09-15")).toBe(false);
    expect(selectionBounds(days)).toEqual({ start: "2026-09-12", endExclusive: "2026-09-21" });
    expect(selectionLabel(days)).toBe("2 days");
    expect(normalizeDays([])).toBeNull();
  });

  it("treats no selection as all dates", () => {
    expect(selectionMatches(null, "2026-09-12")).toBe(true);
    expect(selectionBounds(null)).toBeNull();
    expect(selectionLabel(null)).toBe("All dates");
  });

  it("round-trips through the URL", () => {
    const range = normalizeRange("2026-09-10", "2026-09-14");
    const days = normalizeDays(["2026-09-12", "2026-09-20"]);

    expect(parseDatesParam(buildDatesQuery(range))).toEqual(range);
    expect(parseDatesParam(buildDatesQuery(days))).toEqual(days);
    expect(parseDatesParam("?from=2026-09-10")).toEqual(normalizeRange("2026-09-10", "2026-09-10"));
    expect(parseDatesParam("?from=2026-02-30")).toBeNull();
    expect(parseDatesParam("")).toBeNull();
    expect(buildDatesQuery(null)).toBe("");
  });
});

describe("countBookingsByDay", () => {
  it("counts each status per day and skips unpaid checkouts", () => {
    const counts = countBookingsByDay([
      booking({ id: "a", status: "pending" }),
      booking({ id: "b", status: "pending" }),
      booking({ id: "c", status: "cancelled" }),
      booking({ id: "d", status: "accepted", scheduledAt: "2026-09-15T10:00" }),
      booking({ id: "e", status: "payment_pending" }),
    ]);

    expect(counts.get("2026-09-14")).toMatchObject({ pending: 2, cancelled: 1, accepted: 0 });
    expect(counts.get("2026-09-15")).toMatchObject({ accepted: 1, pending: 0 });
  });
});

describe("formatBookingReceivedAt", () => {
  const now = new Date("2026-09-10T02:00:00Z");

  it("shows the Sydney day and time the booking arrived", () => {
    // 04:35 UTC is 2:35 pm in Sydney (AEST).
    const text = formatBookingReceivedAt(booking({ createdAt: timestamp("2026-09-10T04:35:00Z") }), now);
    expect(text).toMatch(/Thu/);
    expect(text).toMatch(/10/);
    expect(text).toMatch(/2:35/);
    expect(text).not.toMatch(/2026/);
  });

  it("adds the year for bookings from another year", () => {
    const text = formatBookingReceivedAt(booking({ createdAt: timestamp("2025-12-24T04:35:00Z") }), now);
    expect(text).toMatch(/2025/);
  });

  it("returns null when the booking has no received time", () => {
    expect(formatBookingReceivedAt(booking({ createdAt: null }), now)).toBeNull();
  });
});

describe("todayDateKey", () => {
  it("uses the Sydney calendar day", () => {
    // 20:00 UTC on 9 Sep is 06:00 on 10 Sep in Sydney.
    expect(todayDateKey(new Date("2026-09-09T20:00:00Z"))).toBe("2026-09-10");
  });
});

// ICU versions differ on "Sep" vs "Sept" for en-AU; read what this runtime uses.
function formatMonthShort() {
  return new Intl.DateTimeFormat("en-AU", { timeZone: "UTC", month: "short" }).format(
    new Date(Date.UTC(2026, 8, 1)),
  );
}
