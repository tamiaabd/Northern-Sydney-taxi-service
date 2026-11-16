"use client";

import { ArrowLeft, ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { Firestore } from "firebase/firestore";
import { Button } from "@/components/ui/button";
import { AdminFilterSelect } from "@/features/admin/components/admin-filter-select";
import { WebsiteBadge } from "@/features/admin/components/website-badge";
import { useBookingsInDateRange } from "@/features/admin/hooks/use-bookings-in-date-range";
import {
  CALENDAR_STATUSES,
  formatBookingReceivedAt,
  resolveBookingWebsiteId,
  statusDotStyles,
  statusLabels,
  statusStyles,
} from "@/features/admin/lib/admin-bookings";
import {
  WEEKDAY_LABELS,
  buildDatesQuery,
  buildMonthGrid,
  compareByCalendarTime,
  countBookingsByDay,
  emptyStatusCounts,
  formatDateKey,
  formatMonthTitle,
  getBookingCalendarTime,
  getBookingDateKey,
  gridBounds,
  monthOfDateKey,
  shiftMonth,
  todayDateKey,
  type CalendarMonth,
  type DateKey,
} from "@/features/admin/lib/booking-calendar";
import type { BookingRecord, DispatchBookingStatus } from "@/features/booking/types/booking";
import type { WebsiteId } from "@/features/websites/websites";
import { cn } from "@/lib/utils";

type WebsiteFilter = "all" | WebsiteId;

interface AdminBookingCalendarProps {
  db: Firestore;
  websiteFilter: WebsiteFilter;
  websiteFilters: { value: WebsiteFilter; label: string }[];
  onWebsiteFilterChange: (next: WebsiteFilter) => void;
}

/** Full-page month calendar of bookings by pickup date, with per-status counts. */
export function AdminBookingCalendar({
  db,
  websiteFilter,
  websiteFilters,
  onWebsiteFilterChange,
}: AdminBookingCalendarProps) {
  const today = todayDateKey();
  const [month, setMonth] = useState<CalendarMonth>(() => monthOfDateKey(today));
  const grid = useMemo(() => buildMonthGrid(month, today), [month, today]);
  const { bookings, loading, error } = useBookingsInDateRange(db, gridBounds(grid));

  const websiteScopedBookings = useMemo(
    () =>
      websiteFilter === "all"
        ? bookings
        : bookings.filter((booking) => resolveBookingWebsiteId(booking) === websiteFilter),
    [bookings, websiteFilter],
  );

  return (
    <div className="space-y-4">
      <section className="rounded-md border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <Link
              href="/admin/bookings"
              className="inline-flex items-center gap-1.5 rounded-md text-sm font-semibold text-slate-600 hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to bookings
            </Link>
            <h1 className="mt-2 text-2xl font-bold text-navy">{formatMonthTitle(month)}</h1>
            <p className="text-sm text-slate-500">
              {loading ? "Loading bookings..." : "Bookings by pickup date, Sydney time"}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Previous month"
              onClick={() => setMonth((current) => shiftMonth(current, -1))}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button type="button" variant="outline" onClick={() => setMonth(monthOfDateKey(today))}>
              Today
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Next month"
              onClick={() => setMonth((current) => shiftMonth(current, 1))}
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
        <div className="mt-3 grid sm:max-w-xs">
          <AdminFilterSelect
            label="Filter by website"
            value={websiteFilter}
            options={websiteFilters}
            onChange={onWebsiteFilterChange}
          />
        </div>
        {error && (
          <p className="mt-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-900">
            {error}
          </p>
        )}
      </section>

      <BookingCalendarBoard bookings={websiteScopedBookings} month={month} today={today} />
    </div>
  );
}

interface BookingCalendarBoardProps {
  bookings: BookingRecord[];
  month: CalendarMonth;
  today: DateKey;
}

/** Status selector, month grid and day list for an already-loaded set of bookings. */
export function BookingCalendarBoard({ bookings, month, today }: BookingCalendarBoardProps) {
  const [statuses, setStatuses] = useState<DispatchBookingStatus[]>(CALENDAR_STATUSES);
  const [selectedDay, setSelectedDay] = useState<DateKey>(today);
  const grid = useMemo(() => buildMonthGrid(month, today), [month, today]);
  const dayCounts = useMemo(() => countBookingsByDay(bookings), [bookings]);
  const allSelected = statuses.length === CALENDAR_STATUSES.length;

  const monthTotals = useMemo(() => {
    const totals = emptyStatusCounts();
    for (const day of grid) {
      if (!day.inMonth) continue;
      const counts = dayCounts.get(day.key);
      if (!counts) continue;
      for (const status of CALENDAR_STATUSES) totals[status] += counts[status];
    }
    return totals;
  }, [dayCounts, grid]);

  const dayBookings = useMemo(
    () =>
      bookings
        .filter(
          (booking) =>
            getBookingDateKey(booking) === selectedDay &&
            statuses.includes(booking.status as DispatchBookingStatus),
        )
        .sort(compareByCalendarTime),
    [bookings, selectedDay, statuses],
  );

  function handleStatusClick(status: DispatchBookingStatus) {
    // From "All", a click focuses that one status; afterwards clicks add/remove.
    if (allSelected) {
      setStatuses([status]);
      return;
    }

    const next = statuses.includes(status)
      ? statuses.filter((current) => current !== status)
      : [...statuses, status];
    setStatuses(next.length === 0 ? CALENDAR_STATUSES : CALENDAR_STATUSES.filter((s) => next.includes(s)));
  }

  return (
    <>
      <section className="rounded-md border border-slate-200 bg-white p-4">
        <p className="text-xs font-bold uppercase text-slate-500">Show on calendar</p>
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
          <button
            type="button"
            onClick={() => setStatuses(CALENDAR_STATUSES)}
            aria-pressed={allSelected}
            className={cn(
              "flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold",
              allSelected
                ? "border-navy bg-navy text-white"
                : "border-slate-200 bg-white text-slate-600 hover:border-navy/40 hover:text-navy",
            )}
          >
            All
          </button>
          {CALENDAR_STATUSES.map((status) => {
            const isActive = !allSelected && statuses.includes(status);

            return (
              <button
                key={status}
                type="button"
                onClick={() => handleStatusClick(status)}
                aria-pressed={isActive}
                className={cn(
                  "flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold",
                  isActive
                    ? cn(statusStyles[status], "ring-2 ring-navy/60")
                    : "border-slate-200 bg-white text-slate-600 hover:border-navy/40 hover:text-navy",
                )}
              >
                <span className={cn("h-2 w-2 rounded-full", statusDotStyles[status])} aria-hidden="true" />
                {statusLabels[status]}
                <span className="rounded bg-white/70 px-1 text-[10px] text-slate-600">{monthTotals[status]}</span>
              </button>
            );
          })}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="rounded-md border border-slate-200 bg-white p-2 sm:p-3" aria-label="Booking calendar">
          <div className="grid grid-cols-7 gap-1">
            {WEEKDAY_LABELS.map((label) => (
              <span key={label} className="py-1 text-center text-[11px] font-bold uppercase text-slate-400">
                {label}
              </span>
            ))}
            {grid.map((day) => {
              const counts = dayCounts.get(day.key) ?? emptyStatusCounts();
              const visible = statuses.filter((status) => counts[status] > 0);
              const total = visible.reduce((sum, status) => sum + counts[status], 0);
              const isSelected = selectedDay === day.key;

              return (
                <button
                  key={day.key}
                  type="button"
                  onClick={() => setSelectedDay(day.key)}
                  aria-pressed={isSelected}
                  aria-label={`${formatDateKey(day.key, { withWeekday: true })}, ${total} booking${total === 1 ? "" : "s"}`}
                  className={cn(
                    "flex min-h-16 min-w-0 flex-col rounded-md border p-1 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold sm:min-h-28 sm:p-1.5",
                    isSelected ? "border-navy bg-navy/5" : "border-slate-200 hover:border-navy/40",
                    !day.inMonth && "bg-slate-50",
                  )}
                >
                  <span className="flex items-center justify-between gap-1">
                    <span
                      className={cn(
                        "flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold",
                        day.isToday ? "bg-gold text-navy" : day.inMonth ? "text-navy" : "text-slate-400",
                      )}
                    >
                      {day.day}
                    </span>
                    {total > 0 && (
                      <span className="hidden text-[10px] font-bold text-slate-500 sm:inline">{total}</span>
                    )}
                  </span>
                  <span className="mt-1 hidden min-w-0 flex-col gap-0.5 sm:flex">
                    {visible.map((status) => (
                      <span
                        key={status}
                        className={cn(
                          "truncate rounded border px-1 text-[10px] font-bold leading-4",
                          statusStyles[status],
                        )}
                      >
                        {statusLabels[status]} {counts[status]}
                      </span>
                    ))}
                  </span>
                  {total > 0 && (
                    <span className="mt-auto flex flex-wrap items-center gap-0.5 pt-1 sm:hidden">
                      {visible.map((status) => (
                        <span
                          key={status}
                          className={cn("h-1.5 w-1.5 rounded-full", statusDotStyles[status])}
                          aria-hidden="true"
                        />
                      ))}
                      <span className="text-[10px] font-bold text-slate-600">{total}</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        <section className="rounded-md border border-slate-200 bg-white" aria-label="Bookings on selected day">
          <div className="flex items-start justify-between gap-3 border-b border-slate-200 p-4">
            <div>
              <h2 className="font-bold text-navy">{formatDateKey(selectedDay, { withWeekday: true })}</h2>
              <p className="text-sm text-slate-500">
                {dayBookings.length} booking{dayBookings.length === 1 ? "" : "s"}
              </p>
            </div>
            <Link
              href={`/admin/bookings${buildDatesQuery({ mode: "days", days: [selectedDay] })}`}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md bg-navy px-3 text-xs font-bold text-white hover:bg-[#073B70] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
            >
              Open in bookings
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          <div className="max-h-[70svh] space-y-2 overflow-y-auto p-3">
            {dayBookings.length === 0 ? (
              <p className="rounded-md bg-slate-50 p-4 text-sm text-slate-500">No bookings for this day.</p>
            ) : (
              dayBookings.map((booking) => (
                <div key={booking.id} className="rounded-md border border-slate-200 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-navy">{formatCalendarTime(booking)}</p>
                      <p className="truncate text-sm font-semibold text-slate-700">{booking.contact.name}</p>
                    </div>
                    <span
                      className={cn(
                        "shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-bold",
                        statusStyles[booking.status],
                      )}
                    >
                      {statusLabels[booking.status]}
                    </span>
                  </div>
                  <p className="mt-2 truncate text-xs text-slate-600">{booking.pickup.label}</p>
                  <p className="truncate text-xs text-slate-600">→ {booking.destination.label}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <WebsiteBadge websiteId={booking.websiteId} />
                    {booking.bookingSource === "call_booking" && (
                      <span className="rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-800">
                        Call booking
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </>
  );
}

function formatCalendarTime(booking: BookingRecord) {
  if (booking.bookingType === "now") {
    const receivedAt = formatBookingReceivedAt(booking);
    return receivedAt ? `Book for now · received ${receivedAt}` : "Book for now";
  }

  const time = getBookingCalendarTime(booking)?.slice(11, 16);
  if (!time) return "Time not set";

  const [hour, minute] = time.split(":").map(Number);
  return new Intl.DateTimeFormat("en-AU", { timeZone: "UTC", hour: "numeric", minute: "2-digit" }).format(
    new Date(Date.UTC(2000, 0, 1, hour, minute)),
  );
}
