"use client";

import { ArrowRight, CalendarDays, ChevronDown, RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trackTaxiFormStarted } from "@/features/analytics/client";
import { LocationInput } from "@/features/booking/components/location-input";
import {
  parseSydneyDateTimeLocal,
  toSydneyDateTimeLocalValue,
} from "@/features/booking/lib/fare-config";
import { useBookingStore } from "@/features/booking/store/booking-store";
import { cn } from "@/lib/utils";

const MAX_BOOKING_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;

interface ReturnTripOptionsProps {
  onRequestGoogleMapsLoad: () => void;
  showErrors: boolean;
}

export function ReturnTripOptions({ onRequestGoogleMapsLoad, showErrors }: ReturnTripOptionsProps) {
  const bookingType = useBookingStore((state) => state.bookingType);
  const scheduledAt = useBookingStore((state) => state.scheduledAt);
  const isReturn = useBookingStore((state) => state.isReturn);
  const returnScheduledAt = useBookingStore((state) => state.returnScheduledAt);
  const returnPickup = useBookingStore((state) => state.returnPickup);
  const returnDestination = useBookingStore((state) => state.returnDestination);
  const returnRouteCustomized = useBookingStore((state) => state.returnRouteCustomized);
  const setIsReturn = useBookingStore((state) => state.setIsReturn);
  const setReturnScheduledAt = useBookingStore((state) => state.setReturnScheduledAt);
  const setReturnPickup = useBookingStore((state) => state.setReturnPickup);
  const setReturnDestination = useBookingStore((state) => state.setReturnDestination);
  const resetReturnRoute = useBookingStore((state) => state.resetReturnRoute);
  const [routeEditorOpen, setRouteEditorOpen] = useState(false);
  const [validationNowMs, setValidationNowMs] = useState(Date.now);

  const { minReturnAt, maxReturnAt } = useMemo(() => {
    const now = new Date(validationNowMs);
    const outbound = bookingType === "later" ? parseSydneyDateTimeLocal(scheduledAt) : null;
    const earliest = new Date(Math.max(now.getTime(), outbound?.getTime() ?? 0) + 60_000);
    return {
      minReturnAt: toSydneyDateTimeLocalValue(earliest),
      maxReturnAt: toSydneyDateTimeLocalValue(new Date(now.getTime() + MAX_BOOKING_WINDOW_MS)),
    };
  }, [bookingType, scheduledAt, validationNowMs]);

  const parsedReturn = parseSydneyDateTimeLocal(returnScheduledAt);
  const parsedOutbound = bookingType === "later" ? parseSydneyDateTimeLocal(scheduledAt) : null;
  const returnTimeError = !showErrors
    ? ""
    : !returnScheduledAt
      ? "Choose a return date and time."
      : !parsedReturn
        ? "Enter a valid return date and time."
        : parsedReturn.getTime() <= (parsedOutbound?.getTime() ?? validationNowMs)
          ? "Return time must be after the outbound pickup."
          : parsedReturn.getTime() > validationNowMs + MAX_BOOKING_WINDOW_MS
            ? "Return time must be within the next 90 days."
            : "";

  function selectTripType(nextIsReturn: boolean) {
    if (nextIsReturn === isReturn) return;
    trackTaxiFormStarted();
    if (!nextIsReturn) setRouteEditorOpen(false);
    setIsReturn(nextIsReturn);
  }

  return (
    <fieldset className="min-w-0 space-y-3 rounded-md border border-slate-200 bg-white p-4">
      <legend className="px-1 text-sm font-bold text-navy">Trip type</legend>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Trip type">
        {[
          { label: "One way", value: false },
          { label: "Return", value: true },
        ].map((option) => (
          <label
            key={option.label}
            className={cn(
              "flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-bold transition focus-within:ring-2 focus-within:ring-gold focus-within:ring-offset-2",
              isReturn === option.value
                ? "border-navy bg-navy text-white"
                : "border-slate-200 bg-white text-navy hover:border-gold",
            )}
          >
            <input type="radio" name="trip-type" value={option.value ? "return" : "one-way"} checked={isReturn === option.value} onChange={() => selectTripType(option.value)} className="h-4 w-4 accent-current" />
            {option.label}
          </label>
        ))}
      </div>

      {isReturn && (
        <div className="space-y-3 rounded-md border border-navy/15 bg-navy/5 p-3">
          <div className="space-y-2">
            <Label htmlFor="return-scheduled-at">Return Date &amp; Time (Sydney time)</Label>
            <div className="relative">
              <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
              <Input id="return-scheduled-at" type="datetime-local" value={returnScheduledAt} min={minReturnAt} max={maxReturnAt} step={60} className="pl-10" aria-invalid={Boolean(returnTimeError)} aria-describedby={returnTimeError ? "return-scheduled-at-error" : undefined} onChange={(event) => { if (event.target.value) trackTaxiFormStarted(); setValidationNowMs(Date.now()); setReturnScheduledAt(event.target.value); }} />
            </div>
            {returnTimeError && <p id="return-scheduled-at-error" className="text-sm font-semibold text-red-700">{returnTimeError}</p>}
          </div>

          <div className="rounded-md border border-slate-200 bg-white p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 text-sm">
                <p className="font-bold text-navy">{returnRouteCustomized ? "Custom return route" : "Reversed outbound route"}</p>
                <p className="mt-1 flex min-w-0 items-center gap-2 text-slate-500">
                  <span className="truncate">{returnPickup?.address || "Add outbound destination"}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{returnDestination?.address || "Add outbound pickup"}</span>
                </p>
              </div>
              <button type="button" aria-expanded={routeEditorOpen} aria-controls="return-route-editor" onClick={() => setRouteEditorOpen((open) => !open)} className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-navy underline underline-offset-4">
                Change
                <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", routeEditorOpen && "rotate-180")} aria-hidden="true" />
              </button>
            </div>

            <div id="return-route-editor" hidden={!routeEditorOpen} className={cn("mt-4 space-y-3", !routeEditorOpen && "hidden")}>
              <LocationInput kind="pickup" inputId="return-pickup-location" label="Return pickup" placeholder="Add return pickup" location={returnPickup} onGoogleMapsIntent={onRequestGoogleMapsLoad} onLocationChange={(location) => { trackTaxiFormStarted(); setReturnPickup(location); }} />
              <LocationInput kind="destination" inputId="return-destination-location" label="Return destination" placeholder="Add return destination" location={returnDestination} onGoogleMapsIntent={onRequestGoogleMapsLoad} onLocationChange={(location) => { trackTaxiFormStarted(); setReturnDestination(location); }} />
              <button type="button" onClick={() => { resetReturnRoute(); trackTaxiFormStarted(); }} className="inline-flex min-h-9 items-center gap-2 text-sm font-bold text-navy underline underline-offset-4">
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Use reversed outbound route
              </button>
            </div>
          </div>

          <p className="text-xs leading-5 text-slate-500">Return fare is twice the one-way fare. Changing the return route does not recalculate it.</p>
        </div>
      )}
    </fieldset>
  );
}
