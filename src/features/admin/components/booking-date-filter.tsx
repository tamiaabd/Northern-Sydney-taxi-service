"use client";

import {
  CalendarDays,
  CalendarRange,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { Firestore } from "firebase/firestore";
import { useBookingsInDateRange } from "@/features/admin/hooks/use-bookings-in-date-range";
import {
  WEEKDAY_LABELS,
  addDays,
  buildMonthGrid,
  countBookingsByDay,
  formatMonthTitle,
  gridBounds,
  monthOfDateKey,
  normalizeDays,
  normalizeRange,
  selectionBounds,
  selectionLabel,
  selectionMatches,
  shiftMonth,
  todayDateKey,
  type CalendarMonth,
  type DateKey,
  type DateSelection,
} from "@/features/admin/lib/booking-calendar";
import { cn } from "@/lib/utils";

type PickMode = "range" | "days";

interface BookingDateFilterProps {
  db: Firestore | null;
  selection: DateSelection;
  onChange: (selection: DateSelection) => void;
}

/**
 * Pickup-date filter for the booking list: a from→to range or any set of
 * individual days, plus the entry point to the full calendar.
 */
export function BookingDateFilter({ db, selection, onChange }: BookingDateFilterProps) {
  const today = todayDateKey();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<PickMode>(selection?.mode ?? "range");
  const [rangeAnchor, setRangeAnchor] = useState<DateKey | null>(null);
  const [month, setMonth] = useState<CalendarMonth>(() =>
    monthOfDateKey(selectionBounds(selection)?.start ?? today),
  );
  const grid = useMemo(() => buildMonthGrid(month, today), [month, today]);
  // Only watch the visible month while the picker is open, to mark busy days.
  const visibleMonth = useBookingsInDateRange(open ? db : null, open ? gridBounds(grid) : null);
  const dayCounts = useMemo(() => countBookingsByDay(visibleMonth.bookings), [visibleMonth.bookings]);

  function applyRange(start: DateKey, end: DateKey) {
    setRangeAnchor(null);
    setMonth(monthOfDateKey(start));
    onChange(normalizeRange(start, end));
  }

  function handleModeChange(next: PickMode) {
    setMode(next);
    setRangeAnchor(null);
  }

  function handleDayClick(key: DateKey) {
    if (mode === "days") {
      const current = selection?.mode === "days" ? selection.days : [];
      const next = current.includes(key)
        ? current.filter((day) => day !== key)
        : [...current, key];
      onChange(normalizeDays(next));
      return;
    }

    if (rangeAnchor) {
      setRangeAnchor(null);
      onChange(normalizeRange(rangeAnchor, key));
    } else {
      // First click selects that single day; a second click extends it to a range.
      setRangeAnchor(key);
      onChange(normalizeRange(key, key));
    }
  }

  function handleClear() {
    setRangeAnchor(null);
    onChange(null);
  }

  return (
    <div className="mt-3">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setOpen((current) => !current)}
          aria-expanded={open}
          className={cn(
            "flex min-w-0 flex-1 items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold",
            selection
              ? "border-navy bg-navy text-white"
              : "border-slate-200 bg-white text-slate-600 hover:border-navy/40 hover:text-navy",
          )}
        >
          <CalendarRange className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="shrink-0">Dates:</span>
          <span className="min-w-0 truncate">{selectionLabel(selection)}</span>
          <ChevronDown
            className={cn("ml-auto h-3.5 w-3.5 shrink-0 transition-transform", open && "rotate-180")}
            aria-hidden="true"
          />
        </button>
        {selection && (
          <button
            type="button"
            onClick={handleClear}
            aria-label="Clear date filter"
            title="Clear date filter"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
        <Link
          href="/admin/calendar"
          aria-label="Full calendar"
          title="Full calendar"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-navy transition hover:border-navy/40 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
        >
          <CalendarDays className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      {open && (
        <div className="mt-2 rounded-md border border-slate-200 bg-white p-3">
          <div className="grid grid-cols-2 gap-1 rounded-md bg-slate-100 p-1" role="tablist" aria-label="Date selection mode">
            {([
              ["range", "Range"],
              ["days", "Pick days"],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={mode === value}
                onClick={() => handleModeChange(value)}
                className={cn(
                  "rounded px-2 py-1 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold",
                  mode === value ? "bg-white text-navy shadow-sm" : "text-slate-500 hover:text-navy",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            {mode === "range"
              ? rangeAnchor
                ? "Now click the last day of the range."
                : "Click a day, then click another day to select a range."
              : "Click any days to add or remove them."}
          </p>

          <div className="mt-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setMonth((current) => shiftMonth(current, -1))}
              aria-label="Previous month"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-navy hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <p className="text-sm font-bold text-navy">{formatMonthTitle(month)}</p>
            <button
              type="button"
              onClick={() => setMonth((current) => shiftMonth(current, 1))}
              aria-label="Next month"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-navy hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-1 grid grid-cols-7 gap-0.5 text-center">
            {WEEKDAY_LABELS.map((label) => (
              <span key={label} className="py-1 text-[10px] font-bold uppercase text-slate-400">
                {label.slice(0, 2)}
              </span>
            ))}
            {grid.map((day) => {
              const isSelected = selectionMatches(selection, day.key) && selection !== null;
              const counts = dayCounts.get(day.key);
              const hasBookings = counts ? Object.values(counts).some((count) => count > 0) : false;

              return (
                <button
                  key={day.key}
                  type="button"
                  onClick={() => handleDayClick(day.key)}
                  aria-pressed={isSelected}
                  aria-label={day.key}
                  className={cn(
                    "relative flex h-9 items-center justify-center rounded-md text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold",
                    isSelected
                      ? "bg-navy text-white"
                      : day.inMonth
                        ? "text-navy hover:bg-slate-100"
                        : "text-slate-300 hover:bg-slate-50",
                    day.isToday && !isSelected && "ring-1 ring-inset ring-gold",
                    rangeAnchor === day.key && "ring-2 ring-inset ring-gold",
                  )}
                >
                  {day.day}
                  {hasBookings && (
                    <span
                      className={cn(
                        "absolute bottom-1 h-1 w-1 rounded-full",
                        isSelected ? "bg-gold" : "bg-sky-600",
                      )}
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            <PresetButton onClick={() => applyRange(today, today)}>Today</PresetButton>
            <PresetButton onClick={() => applyRange(addDays(today, 1), addDays(today, 1))}>Tomorrow</PresetButton>
            <PresetButton onClick={() => applyRange(today, addDays(today, 6))}>Next 7 days</PresetButton>
            {selection && <PresetButton onClick={handleClear}>Clear</PresetButton>}
          </div>
        </div>
      )}
    </div>
  );
}

function PresetButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-600 transition hover:border-navy/40 hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
    >
      {children}
    </button>
  );
}
