"use client";

import { doc, getDoc } from "firebase/firestore";
import { CalendarDays, Plus, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { getEmailNotice, hasValidCustomerEmail } from "@/features/admin/components/admin-notification-choice";
import { createDispatchRequestId } from "@/features/admin/lib/admin-bookings";
import {
  getAdminSmsScheduleBounds,
  getAdminSmsScheduleError,
} from "@/features/admin/lib/admin-sms-message";
import { LocationInput } from "@/features/booking/components/location-input";
import { useDrivingRouteMetrics } from "@/features/booking/hooks/use-driving-route-metrics";
import {
  DEFAULT_FARE_CONFIG,
  FARE_CONFIG_COLLECTION,
  normalizeFareConfig,
  type FareConfig,
} from "@/features/booking/lib/fare-config";
import {
  getPassengerFallbackVehicle,
  PASSENGER_OPTIONS,
  SERVICE_OPTIONS,
  type ServiceName,
} from "@/features/booking/lib/service-options";
import {
  calculateFareBreakdown,
  getDisallowedVehicles,
  MAX_DESTINATIONS_TOTAL,
} from "@/features/booking/store/booking-store";
import type {
  BookingRecord,
  BookingType,
  CallBookingPaymentType,
  Location,
  LuggageCount,
  PassengerCount,
  UpdateBookingDetailsPayload,
  UpdateBookingDetailsResult,
} from "@/features/booking/types/booking";
import { DEFAULT_WEBSITE_ID, getFareDocumentId, isWebsiteId } from "@/features/websites/websites";
import { getClientDb } from "@/lib/firebase";

const EDITABLE_STATUSES: ReadonlySet<string> = new Set(["pending", "accepted", "tomorrow", "future"]);
const LUGGAGE_OPTIONS: LuggageCount[] = [0, 1, 2, 3, 4, 5, 6, 7];
const NOTES_MAX_LENGTH = 320;
const CALL_BOOKING_PAYMENT_OPTIONS: Array<{ value: CallBookingPaymentType; label: string }> = [
  { value: "cash", label: "Cash" },
  { value: "card", label: "Card" },
  { value: "cabcharge", label: "Cabcharge" },
];

interface EditableStop {
  key: string;
  location: Location | null;
}

/** Closed bookings are history, and an unpaid checkout may still be abandoned. */
export function canEditBooking(booking: Pick<BookingRecord, "status">) {
  return EDITABLE_STATUSES.has(booking.status);
}

/** Mirrors isFareLocked on the server: Stripe cannot raise an authorization. */
export function isBookingFareLocked(booking: Pick<BookingRecord, "paymentMethod" | "paymentStatus">) {
  return booking.paymentMethod === "online" || booking.paymentStatus === "paid_with_outbound";
}

function getBookingFareCents(booking: BookingRecord) {
  return booking.jobFareCents ?? Math.round(booking.fare * 100);
}

function isSameLocation(first: Location | null, second: Location | null) {
  return first?.address === second?.address && first?.lat === second?.lat && first?.lng === second?.lng;
}

export function getBookingEditNotice(result: UpdateBookingDetailsResult) {
  const channels = [
    result.smsNotification === "queued" ? "Customer SMS queued." : "",
    result.smsNotification === "not_available" ? "No valid customer phone number for SMS." : "",
    result.riderSmsNotification === "queued" ? "Rider SMS queued." : "",
    getEmailNotice(result.emailNotification),
  ].filter(Boolean);

  return `Booking updated (${result.changed.join(", ")}).${
    channels.length > 0 ? ` ${channels.join(" ")}` : " No message was sent."
  }`;
}

interface AdminBookingEditDialogProps {
  booking: BookingRecord;
  onClose: () => void;
  onSaved: (result: UpdateBookingDetailsResult) => void;
}

export function AdminBookingEditDialog({ booking, onClose, onSaved }: AdminBookingEditDialogProps) {
  const websiteId = isWebsiteId(booking.websiteId) ? booking.websiteId : DEFAULT_WEBSITE_ID;
  const fareLocked = isBookingFareLocked(booking);
  const isReturnJob = booking.tripLeg === "return";
  const isCallBooking = booking.bookingSource === "call_booking";
  const originalStops = booking.stops ?? [];
  const originalFareCents = getBookingFareCents(booking);

  const [name, setName] = useState(booking.contact.name ?? "");
  const [phone, setPhone] = useState(booking.contact.phoneE164 ?? booking.contact.phone ?? "");
  const [email, setEmail] = useState(booking.contact.email ?? "");
  const [pickup, setPickup] = useState<Location | null>(booking.pickup);
  const [destination, setDestination] = useState<Location | null>(booking.destination);
  const [stops, setStops] = useState<EditableStop[]>(() =>
    originalStops.map((location, index) => ({ key: `stop-${index}`, location })),
  );
  const [bookingType, setBookingType] = useState<BookingType>(booking.bookingType);
  const [scheduledAt, setScheduledAt] = useState(booking.scheduledAt ?? "");
  const [vehicle, setVehicle] = useState(booking.vehicle);
  const [passengerCount, setPassengerCount] = useState<PassengerCount>(booking.passengerCount);
  const [luggage, setLuggage] = useState<LuggageCount>(booking.luggage);
  const [babySeat, setBabySeat] = useState(booking.babySeat === true);
  const [notes, setNotes] = useState(booking.notes ?? "");
  const [paymentType, setPaymentType] = useState<CallBookingPaymentType>(
    booking.callBookingPaymentType ?? "cash",
  );
  const [fareInput, setFareInput] = useState((originalFareCents / 100).toFixed(2));
  // Nothing is sent unless the admin chooses it, as with every other admin action.
  const [notifySms, setNotifySms] = useState(false);
  const [notifyEmail, setNotifyEmail] = useState(false);
  const [notifyRider, setNotifyRider] = useState(false);
  const [fareConfig, setFareConfig] = useState<FareConfig>(DEFAULT_FARE_CONFIG);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nextStopKeyRef = useRef(originalStops.length);
  const requestRef = useRef<{ key: string; requestId: string } | null>(null);

  const { minScheduledAt, maxScheduledAt } = useMemo(() => getAdminSmsScheduleBounds(), []);
  const waypoints = useMemo(
    () => stops.map((stop) => stop.location).filter((stop): stop is Location => stop !== null),
    [stops],
  );
  const hasEmptyStop = stops.some((stop) => stop.location === null);
  const routeChanged =
    !isSameLocation(pickup, booking.pickup) ||
    !isSameLocation(destination, booking.destination) ||
    stops.length !== originalStops.length ||
    stops.some((stop, index) => !isSameLocation(stop.location, originalStops[index] ?? null));
  // An untouched route needs no paid Directions request; the booking already has its metrics.
  const shouldMeasureRoute = routeChanged && !hasEmptyStop;
  const routeMetrics = useDrivingRouteMetrics(
    shouldMeasureRoute ? pickup : null,
    shouldMeasureRoute ? destination : null,
    waypoints,
  );
  const routeDistanceKm = routeChanged
    ? routeMetrics.distanceKm
    : booking.routeMetricsStatus === "unavailable"
      ? null
      : booking.routeDistanceKm;

  const emailIsValid = hasValidCustomerEmail(email);
  const hasPhone = phone.trim().length > 0;
  const fareCents = Math.round(Number(fareInput) * 100);
  const scheduleChanged =
    bookingType !== booking.bookingType ||
    (bookingType === "later" && scheduledAt !== (booking.scheduledAt ?? ""));
  const pricingChanged =
    routeChanged ||
    scheduleChanged ||
    vehicle !== booking.vehicle ||
    passengerCount !== booking.passengerCount ||
    babySeat !== (booking.babySeat === true);

  // A suggestion, never an overwrite: the fare may be a price agreed with the customer.
  const suggestedFareCents = useMemo(() => {
    if (fareLocked || !pricingChanged) return null;

    return (
      calculateFareBreakdown({
        pickup,
        destination,
        fixedPrice: true,
        routeDistanceKm,
        vehicle: vehicle as ServiceName,
        passengerCount,
        luggage,
        babySeat,
        fareConfig,
        bookingType,
        scheduledAt: bookingType === "later" ? scheduledAt : "",
        isReturn: booking.isReturn === true && !booking.tripLeg,
        airportTerminalId: null,
      })?.finalFareCents ?? null
    );
  }, [
    babySeat,
    booking.isReturn,
    booking.tripLeg,
    bookingType,
    destination,
    fareConfig,
    fareLocked,
    luggage,
    passengerCount,
    pickup,
    pricingChanged,
    routeDistanceKm,
    scheduledAt,
    vehicle,
  ]);

  useEffect(() => {
    let cancelled = false;
    void getDoc(doc(getClientDb(), FARE_CONFIG_COLLECTION, getFareDocumentId(websiteId)))
      .then((snapshot) => {
        if (!cancelled && snapshot.exists()) setFareConfig(normalizeFareConfig(snapshot.data()));
      })
      .catch(() => {
        // The suggestion falls back to the default settings; the admin still sets the fare.
      });

    return () => {
      cancelled = true;
    };
  }, [websiteId]);

  function handlePassengerCountChange(value: string) {
    const nextPassengerCount = Number(value) as PassengerCount;
    setPassengerCount(nextPassengerCount);
    if (getDisallowedVehicles(nextPassengerCount).includes(vehicle as ServiceName)) {
      setVehicle(getPassengerFallbackVehicle(nextPassengerCount));
    }
  }

  function addStop() {
    nextStopKeyRef.current += 1;
    setStops((current) => [...current, { key: `stop-${nextStopKeyRef.current}`, location: null }]);
  }

  function getValidationError() {
    if (booking.contact.name?.trim() && !name.trim()) return "Customer name is required.";
    if (booking.contact.phone?.trim() && !hasPhone) return "A contact number is required.";
    if (email.trim() && !emailIsValid) return "Enter a valid email address.";
    if (!pickup || !destination || hasEmptyStop) {
      return "Select or enter the pickup and every destination address.";
    }
    if (scheduleChanged) {
      const scheduleError = getAdminSmsScheduleError(bookingType, scheduledAt);
      if (scheduleError) return scheduleError;
    }
    if (!Number.isInteger(fareCents) || fareCents <= 0) return "Enter a fare greater than zero.";
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const validationError = getValidationError();
    if (validationError || !pickup || !destination) {
      setError(validationError);
      return;
    }

    const details: Omit<UpdateBookingDetailsPayload, "requestId"> = {
      bookingId: booking.id,
      contact: { name: name.trim(), phone: phone.trim(), email: email.trim() },
      pickup,
      destination,
      stops: waypoints,
      bookingType,
      scheduledAt: bookingType === "later" ? scheduledAt : null,
      vehicle,
      passengerCount,
      luggage,
      babySeat,
      notes: notes.trim(),
      callBookingPaymentType: isCallBooking ? paymentType : null,
      fareCents: fareLocked ? originalFareCents : fareCents,
      routeDistanceKm,
      routeDurationText: routeChanged ? routeMetrics.durationText : booking.routeDurationText,
      notify: {
        sms: notifySms && hasPhone,
        email: notifyEmail && emailIsValid,
        rider: notifyRider && Boolean(booking.riderPhone),
      },
    };
    // A failed save retried unchanged keeps its ID, so it can only apply once.
    const requestKey = JSON.stringify(details);
    if (requestRef.current?.key !== requestKey) {
      requestRef.current = { key: requestKey, requestId: createDispatchRequestId() };
    }

    setIsSaving(true);
    try {
      const { updateBookingDetails } = await import("@/features/booking/lib/booking-service");
      onSaved(await updateBookingDetails({ ...details, requestId: requestRef.current.requestId }));
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save this booking.");
    } finally {
      setIsSaving(false);
    }
  }

  const disallowedVehicles = getDisallowedVehicles(passengerCount);
  const showSuggestion =
    suggestedFareCents !== null && suggestedFareCents !== fareCents && !routeMetrics.isCalculating;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-2xl">
        <DialogTitle>Edit booking {booking.displayId ?? booking.id}</DialogTitle>
        <DialogDescription>
          {booking.tripLeg === "outbound" && booking.linkedDisplayId
            ? `This edits the outbound trip only. Open job ${booking.linkedDisplayId} to edit the return.`
            : isReturnJob && booking.linkedDisplayId
              ? `This edits the return job only. Booking ${booking.linkedDisplayId} is the outbound trip.`
              : "Change the details, then choose who to tell."}
        </DialogDescription>

        <form className="mt-5 space-y-4" onSubmit={handleSubmit} noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label className="font-bold text-navy" htmlFor="edit-name">Customer name</Label>
              <Input id="edit-name" className="mt-1" maxLength={120} value={name} onChange={(event) => setName(event.target.value)} />
            </div>
            <div>
              <Label className="font-bold text-navy" htmlFor="edit-phone">Phone number</Label>
              <Input id="edit-phone" className="mt-1" type="tel" maxLength={40} value={phone} onChange={(event) => setPhone(event.target.value)} />
            </div>
          </div>
          <div>
            <Label className="font-bold text-navy" htmlFor="edit-email">
              Email <span className="font-normal text-slate-500">(optional)</span>
            </Label>
            <Input id="edit-email" className="mt-1" type="email" maxLength={120} value={email} onChange={(event) => setEmail(event.target.value)} />
          </div>

          <LocationInput
            kind="pickup"
            label="Pickup"
            placeholder="Pickup address"
            location={pickup}
            inputId="edit-pickup"
            onLocationChange={setPickup}
          />
          {stops.map((stop, index) => (
            <div key={stop.key} className="relative">
              <button
                type="button"
                onClick={() => setStops((current) => current.filter((item) => item.key !== stop.key))}
                aria-label={`Remove stop ${index + 1}`}
                className="absolute right-0 top-0 z-10 inline-flex h-6 items-center gap-1 rounded-md px-2 text-xs font-semibold text-slate-400 transition hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Remove
              </button>
              <LocationInput
                kind="destination"
                label={`Stop ${index + 1}`}
                placeholder="Add stop"
                location={stop.location}
                inputId={`edit-${stop.key}`}
                onLocationChange={(location) =>
                  setStops((current) =>
                    current.map((item) => (item.key === stop.key ? { ...item, location } : item)),
                  )
                }
              />
            </div>
          ))}
          <LocationInput
            kind="destination"
            label="Destination"
            placeholder="Destination address"
            location={destination}
            inputId="edit-destination"
            onLocationChange={setDestination}
          />
          {!isReturnJob && stops.length + 1 < MAX_DESTINATIONS_TOTAL && (
            <button
              type="button"
              onClick={addStop}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md border border-dashed border-slate-300 bg-white px-3 text-sm font-semibold text-navy shadow-sm transition hover:border-navy/40 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add stop
            </button>
          )}

          {!isReturnJob && (
            <div className="grid grid-cols-2 rounded-md bg-slate-100 p-1" role="group" aria-label="Pickup timing">
              {(["now", "later"] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  aria-pressed={bookingType === type}
                  onClick={() => setBookingType(type)}
                  className={`h-10 rounded text-sm font-semibold transition ${
                    bookingType === type ? "bg-white text-navy shadow-sm" : "text-slate-600 hover:text-navy"
                  }`}
                >
                  {type === "now" ? "Now" : "Later"}
                </button>
              ))}
            </div>
          )}

          {bookingType === "later" && (
            <div>
              <Label className="font-bold text-navy" htmlFor="edit-scheduled-at">
                Date &amp; Time <span className="font-normal text-slate-500">(Sydney time)</span>
              </Label>
              <div className="relative mt-1">
                <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <Input
                  id="edit-scheduled-at"
                  type="datetime-local"
                  value={scheduledAt}
                  min={minScheduledAt}
                  max={maxScheduledAt}
                  step={60}
                  className="pl-10"
                  onChange={(event) => setScheduledAt(event.target.value)}
                />
              </div>
            </div>
          )}

          {routeMetrics.isCalculating && (
            <p className="rounded-md bg-blue-50 p-3 text-sm font-medium text-blue-800">
              Calculating the driving route…
            </p>
          )}
          {routeChanged && routeMetrics.routeError && (
            <p className="rounded-md bg-amber-50 p-3 text-sm font-medium text-amber-900">
              {routeMetrics.routeError} You can still set the fare manually.
            </p>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label className="font-bold text-navy" htmlFor="edit-passengers">Passengers</Label>
              <Select value={String(passengerCount)} onValueChange={handlePassengerCountChange}>
                <SelectTrigger id="edit-passengers" className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent className="z-[100]">
                  {PASSENGER_OPTIONS.map((count) => (
                    <SelectItem key={count} value={String(count)}>{count}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="font-bold text-navy" htmlFor="edit-luggage">Luggage</Label>
              <Select value={String(luggage)} onValueChange={(value) => setLuggage(Number(value) as LuggageCount)}>
                <SelectTrigger id="edit-luggage" className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent className="z-[100]">
                  {LUGGAGE_OPTIONS.map((count) => (
                    <SelectItem key={count} value={String(count)}>{count}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="font-bold text-navy" htmlFor="edit-vehicle">Vehicle</Label>
              <Select value={vehicle} onValueChange={setVehicle}>
                <SelectTrigger id="edit-vehicle" className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent className="z-[100]">
                  {SERVICE_OPTIONS.map((option) => (
                    <SelectItem key={option.name} value={option.name} disabled={disallowedVehicles.includes(option.name)}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-slate-200 px-3">
            <Checkbox checked={babySeat} onCheckedChange={(checked) => setBabySeat(checked === true)} />
            <span className="text-sm font-semibold text-slate-700">Baby seat</span>
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label className="font-bold text-navy" htmlFor="edit-fare">
                {booking.tripLeg ? "Job fare (AUD)" : "Fare (AUD)"}
              </Label>
              <Input
                id="edit-fare"
                className="mt-1"
                type="number"
                inputMode="decimal"
                min="0.01"
                step="0.01"
                value={fareInput}
                disabled={fareLocked}
                onChange={(event) => setFareInput(event.target.value)}
              />
              {fareLocked && (
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  The fare can&apos;t change after a card payment. Use a refund to reduce it.
                </p>
              )}
              {showSuggestion && (
                <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  Suggested fare: ${(suggestedFareCents / 100).toFixed(2)}
                  <button
                    type="button"
                    className="font-bold text-navy underline"
                    onClick={() => setFareInput((suggestedFareCents / 100).toFixed(2))}
                  >
                    Use this
                  </button>
                </p>
              )}
            </div>
            {isCallBooking && (
              <div>
                <Label className="font-bold text-navy" htmlFor="edit-payment-type">Payment type</Label>
                <Select value={paymentType} onValueChange={(value) => setPaymentType(value as CallBookingPaymentType)}>
                  <SelectTrigger id="edit-payment-type" className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent className="z-[100]">
                    {CALL_BOOKING_PAYMENT_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <div>
            <Label className="font-bold text-navy" htmlFor="edit-notes">Driver notes</Label>
            <Textarea id="edit-notes" className="mt-1 min-h-20" maxLength={NOTES_MAX_LENGTH} value={notes} onChange={(event) => setNotes(event.target.value)} />
          </div>

          <fieldset className="rounded-md border border-slate-200 p-4">
            <legend className="px-1 text-sm font-bold text-navy">Send update after saving</legend>
            {!fareLocked && booking.tripLeg !== "return" && (
              <p className="mb-3 text-sm text-slate-600">
                To send a fare change, select Customer SMS or Customer email before saving.
              </p>
            )}
            <div className="space-y-3">
              <label className="flex cursor-pointer items-center gap-3">
                <Checkbox checked={notifySms && hasPhone} disabled={!hasPhone} onCheckedChange={(checked) => setNotifySms(checked === true)} />
                <span className="text-sm font-semibold text-slate-700">
                  Customer SMS{!hasPhone && <span className="font-normal text-slate-500"> — no phone number</span>}
                </span>
              </label>
              <label className="flex cursor-pointer items-center gap-3">
                <Checkbox checked={notifyEmail && emailIsValid} disabled={!emailIsValid} onCheckedChange={(checked) => setNotifyEmail(checked === true)} />
                <span className="text-sm font-semibold text-slate-700">
                  Customer email{!emailIsValid && <span className="font-normal text-slate-500"> — no valid email</span>}
                </span>
              </label>
              {booking.riderPhone && (
                <label className="flex cursor-pointer items-center gap-3">
                  <Checkbox checked={notifyRider} onCheckedChange={(checked) => setNotifyRider(checked === true)} />
                  <span className="text-sm font-semibold text-slate-700">Rider SMS ({booking.riderPhone})</span>
                </label>
              )}
            </div>
          </fieldset>

          {error && (
            <p className="rounded-md border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-900" role="alert">
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={isSaving}>Cancel</Button>
            <Button type="submit" disabled={isSaving || routeMetrics.isCalculating}>
              {isSaving ? "Saving..." : "Save changes"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
