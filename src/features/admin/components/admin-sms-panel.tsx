"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { collection, doc, limit, onSnapshot, orderBy, query } from "firebase/firestore";
import { CalendarDays, MessageSquare, Plus, RefreshCw, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import {
  buildAdminBookingSmsMessage,
  getAdminSmsScheduleBounds,
  getAdminSmsScheduleError,
  MAX_SMS_MESSAGE_LENGTH,
  toggleReturnFareCents,
} from "@/features/admin/lib/admin-sms-message";
import { LocationInput } from "@/features/booking/components/location-input";
import { useDrivingRouteMetrics } from "@/features/booking/hooks/use-driving-route-metrics";
import {
  DEFAULT_FARE_CONFIG,
  FARE_CONFIG_COLLECTION,
  FARE_CONFIG_DOCUMENT_ID,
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
  BookingType,
  CallBookingPaymentType,
  Location,
  LuggageCount,
  PassengerCount,
} from "@/features/booking/types/booking";
import { getClientDb, getClientFunctions } from "@/lib/firebase";

type SmsStatus = "pending" | "sending" | "sent" | "failed";

interface SmsJob {
  id: string;
  phone: string;
  message: string;
  status: SmsStatus;
  type:
    | "manual"
    | "booking_confirmation"
    | "booking_completion"
    | "booking_status"
    | "booking_refund";
  bookingDisplayId?: string;
  bookingStatus?: string;
  refundId?: string;
  purpose?: "rider_assignment" | "taxi_update";
  attempts?: number;
  lastError?: string | null;
  createdAt?: { toDate?: () => Date } | null;
}

interface AdminDestinationStop {
  key: string;
  location: Location | null;
}

interface CreateCallBookingRequest {
  phone: string;
  message: string;
  name: string;
  pickup: Location;
  destination: Location;
  stops: Location[];
  bookingType: BookingType;
  scheduledAt: string | null;
  vehicle: ServiceName;
  passengerCount: PassengerCount;
  luggage: LuggageCount;
  callBookingPaymentType: CallBookingPaymentType;
  isReturn: boolean;
  fareCents: number;
  taxiNumber: string;
  instructions: string;
  routeDistanceKm: number | null;
  routeDurationText: string | null;
}

interface CreateCallBookingResult {
  bookingId: string;
  displayId: string;
  jobId: string;
  status: "accepted";
}

const DEFAULT_PASSENGER_COUNT: PassengerCount = 1;
const DEFAULT_LUGGAGE_COUNT: LuggageCount = 0;
const DEFAULT_PAYMENT_TYPE: CallBookingPaymentType = "cash";
const DEFAULT_VEHICLE: ServiceName = "Sedan";
const INSTRUCTIONS_MAX_LENGTH = 35;
const LUGGAGE_OPTIONS: LuggageCount[] = [0, 1, 2, 3, 4, 5, 6, 7];
const CALL_BOOKING_PAYMENT_OPTIONS: Array<{
  value: CallBookingPaymentType;
  label: string;
}> = [
  { value: "cash", label: "Cash" },
  { value: "card", label: "Card" },
  { value: "cabcharge", label: "Cabcharge" },
];

const statusStyles: Record<SmsStatus, string> = {
  pending: "border-amber-200 bg-amber-50 text-amber-800",
  sending: "border-blue-200 bg-blue-50 text-blue-800",
  sent: "border-emerald-200 bg-emerald-50 text-emerald-800",
  failed: "border-red-200 bg-red-50 text-red-800",
};

function formatDate(value: SmsJob["createdAt"]) {
  const date = value?.toDate?.();
  return date ? date.toLocaleString("en-AU") : "Just now";
}

function formatSmsJobLabel(job: SmsJob) {
  const bookingId = job.bookingDisplayId ?? "";
  if (job.type === "manual") {
    if (job.purpose === "rider_assignment") {
      return `Rider assignment ${bookingId}`.trim();
    }
    if (job.purpose === "taxi_update") {
      return `Taxi update ${bookingId}`.trim();
    }
    return "Manual message";
  }
  if (job.type === "booking_refund") return `Refund ${bookingId}`.trim();
  if (job.type === "booking_status") {
    const status = job.bookingStatus
      ? `${job.bookingStatus.charAt(0).toUpperCase()}${job.bookingStatus.slice(1)}`
      : "Status update";
    return `Booking ${bookingId} · ${status}`.trim();
  }
  if (job.type === "booking_completion") return `Completion ${bookingId}`.trim();
  return `Booking ${bookingId || "confirmation"}`;
}

function formatFareInput(fareCents: number) {
  return (fareCents / 100).toFixed(2);
}

function parseFareInput(value: string) {
  const amount = Number(value);

  if (!Number.isFinite(amount) || amount <= 0) {
    return null;
  }

  return Math.round(amount * 100);
}

function normalizeSmsPhone(value: string) {
  const compact = value.trim().replace(/[\s().-]/g, "");
  return compact.startsWith("00") ? `+${compact.slice(2)}` : compact;
}

export function AdminSmsPanel() {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [pickup, setPickup] = useState<Location | null>(null);
  const [destination, setDestination] = useState<Location | null>(null);
  const [stops, setStops] = useState<AdminDestinationStop[]>([]);
  const [bookingType, setBookingType] = useState<BookingType>("now");
  const [scheduledAt, setScheduledAt] = useState("");
  const [passengerCount, setPassengerCount] =
    useState<PassengerCount>(DEFAULT_PASSENGER_COUNT);
  const [luggage, setLuggage] = useState<LuggageCount>(DEFAULT_LUGGAGE_COUNT);
  const [callBookingPaymentType, setCallBookingPaymentType] =
    useState<CallBookingPaymentType>(DEFAULT_PAYMENT_TYPE);
  const [vehicle, setVehicle] = useState<ServiceName>(DEFAULT_VEHICLE);
  const [vehicleToRestore, setVehicleToRestore] = useState<ServiceName | null>(null);
  const [isReturn, setIsReturn] = useState(false);
  const [fareInput, setFareInput] = useState("");
  const [taxiNumber, setTaxiNumber] = useState("");
  const [instructions, setInstructions] = useState("");
  const [fareConfig, setFareConfig] = useState<FareConfig>(DEFAULT_FARE_CONFIG);
  const [jobs, setJobs] = useState<SmsJob[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const lastAutomaticPricingKeyRef = useRef("");
  const nextStopKeyRef = useRef(0);
  const db = useMemo(() => getClientDb(), []);
  const { minScheduledAt, maxScheduledAt } = useMemo(
    () => getAdminSmsScheduleBounds(),
    [],
  );
  const routeWaypoints = useMemo(
    () =>
      stops
        .map((stop) => stop.location)
        .filter((location): location is Location => location !== null),
    [stops],
  );
  const hasEmptyStop = stops.some((stop) => stop.location === null);
  const routeMetrics = useDrivingRouteMetrics(
    hasEmptyStop ? null : pickup,
    hasEmptyStop ? null : destination,
    routeWaypoints,
  );
  const messageDestinations = useMemo(
    () => [
      ...routeWaypoints.map((location) => location.address),
      ...(destination ? [destination.address] : []),
    ],
    [destination, routeWaypoints],
  );
  const fareCents = useMemo(() => parseFareInput(fareInput), [fareInput]);

  const automaticFareBreakdown = useMemo(
    () =>
      calculateFareBreakdown({
        pickup,
        destination,
        fixedPrice: true,
        routeDistanceKm: routeMetrics.distanceKm,
        vehicle,
        passengerCount,
        luggage,
        babySeat: false,
        fareConfig,
        bookingType,
        scheduledAt: bookingType === "later" ? scheduledAt : "",
        airportTerminalId: null,
      }),
    [
      bookingType,
      destination,
      fareConfig,
      luggage,
      passengerCount,
      pickup,
      routeMetrics.distanceKm,
      scheduledAt,
      vehicle,
    ],
  );
  const automaticPricingKey = useMemo(() => {
    if (!automaticFareBreakdown || !pickup || !destination || routeMetrics.distanceKm === null) {
      return "";
    }

    return [
      pickup.id,
      destination.id,
      routeMetrics.distanceKm,
      bookingType,
      bookingType === "later" ? scheduledAt : "",
      passengerCount,
      luggage,
      vehicle,
      ...routeWaypoints.map((location) => location.id),
      fareConfig.over20FareMultiplier,
      fareConfig.over35FareMultiplier,
      fareConfig.over60FareMultiplier,
      fareConfig.standardMinimumFare,
      fareConfig.airportPickupMinimumFare,
      fareConfig.airportDropoffMinimumFare,
      fareConfig.eveningPricingEnabled,
      fareConfig.eveningSurchargePercent,
      fareConfig.eveningStartTime,
      fareConfig.eveningEndTime,
      fareConfig.airportPickupToll,
    ].join("|");
  }, [
    automaticFareBreakdown,
    bookingType,
    destination,
    fareConfig,
    passengerCount,
    luggage,
    pickup,
    routeMetrics.distanceKm,
    routeWaypoints,
    scheduledAt,
    vehicle,
  ]);

  const message = useMemo(
    () =>
      buildAdminBookingSmsMessage({
        name,
        pickup: pickup?.address ?? "",
        destinations: messageDestinations,
        bookingType,
        scheduledAt: bookingType === "later" ? scheduledAt : "",
        passengerCount,
        luggage,
        paymentType: callBookingPaymentType,
        vehicle,
        isReturn,
        fareCents,
        taxiNumber,
        instructions,
      }),
    [
      bookingType,
      fareCents,
      instructions,
      isReturn,
      messageDestinations,
      name,
      passengerCount,
      luggage,
      callBookingPaymentType,
      pickup?.address,
      scheduledAt,
      taxiNumber,
      vehicle,
    ],
  );

  useEffect(() => {
    return onSnapshot(
      query(collection(db, "smsJobs"), orderBy("createdAt", "desc"), limit(80)),
      (snapshot) => {
        setJobs(snapshot.docs.map((item) => ({ id: item.id, ...(item.data() as Omit<SmsJob, "id">) })));
      },
      (snapshotError) => setError(snapshotError.message),
    );
  }, [db]);

  useEffect(() => {
    return onSnapshot(
      doc(db, FARE_CONFIG_COLLECTION, FARE_CONFIG_DOCUMENT_ID),
      (snapshot) => {
        setFareConfig(
          snapshot.exists() ? normalizeFareConfig(snapshot.data()) : DEFAULT_FARE_CONFIG,
        );
      },
      () => setFareConfig(DEFAULT_FARE_CONFIG),
    );
  }, [db]);

  useEffect(() => {
    if (
      !automaticFareBreakdown ||
      !automaticPricingKey ||
      automaticPricingKey === lastAutomaticPricingKeyRef.current
    ) {
      return;
    }

    lastAutomaticPricingKeyRef.current = automaticPricingKey;
    const nextFareCents = isReturn
      ? automaticFareBreakdown.finalFareCents * 2
      : automaticFareBreakdown.finalFareCents;
    setFareInput(formatFareInput(nextFareCents));
  }, [automaticFareBreakdown, automaticPricingKey, isReturn]);

  function clearAutomaticFare() {
    setFareInput("");
  }

  function handlePickupChange(nextPickup: Location | null) {
    setPickup(nextPickup);
    clearAutomaticFare();
  }

  function handleDestinationChange(nextDestination: Location | null) {
    setDestination(nextDestination);
    clearAutomaticFare();
  }

  function addDestination() {
    if (!destination || stops.length + 1 >= MAX_DESTINATIONS_TOTAL) {
      return;
    }

    nextStopKeyRef.current += 1;
    setStops((currentStops) => [
      ...currentStops,
      { key: `admin-destination-${nextStopKeyRef.current}`, location: destination },
    ]);
    setDestination(null);
    clearAutomaticFare();
  }

  function updateStop(key: string, location: Location | null) {
    setStops((currentStops) =>
      currentStops.map((stop) => (stop.key === key ? { ...stop, location } : stop)),
    );
    clearAutomaticFare();
  }

  function removeStop(key: string) {
    setStops((currentStops) => currentStops.filter((stop) => stop.key !== key));
    clearAutomaticFare();
  }

  function handlePassengerCountChange(value: string) {
    const nextPassengerCount = Number(value) as PassengerCount;
    let nextVehicle = vehicle;
    let nextVehicleToRestore = vehicleToRestore;

    if (vehicleToRestore && !getDisallowedVehicles(nextPassengerCount).includes(vehicleToRestore)) {
      nextVehicle = vehicleToRestore;
      nextVehicleToRestore = null;
    } else if (getDisallowedVehicles(nextPassengerCount).includes(vehicle)) {
      nextVehicleToRestore = vehicleToRestore ?? vehicle;
      nextVehicle = getPassengerFallbackVehicle(nextPassengerCount);
    }

    setPassengerCount(nextPassengerCount);
    setVehicle(nextVehicle);
    setVehicleToRestore(nextVehicleToRestore);
    clearAutomaticFare();
  }

  function handleVehicleChange(value: string) {
    setVehicle(value as ServiceName);
    setVehicleToRestore(null);
    clearAutomaticFare();
  }

  function handleReturnChange(checked: boolean | "indeterminate") {
    const nextIsReturn = checked === true;
    const nextFareCents = toggleReturnFareCents(fareCents, nextIsReturn);
    setIsReturn(nextIsReturn);
    setFareInput(nextFareCents === null ? "" : formatFareInput(nextFareCents));
  }

  function handleFareChange(value: string) {
    setFareInput(value);
  }

  function resetForm() {
    setName("");
    setPhone("");
    setPickup(null);
    setDestination(null);
    setStops([]);
    setBookingType("now");
    setScheduledAt("");
    setPassengerCount(DEFAULT_PASSENGER_COUNT);
    setLuggage(DEFAULT_LUGGAGE_COUNT);
    setCallBookingPaymentType(DEFAULT_PAYMENT_TYPE);
    setVehicle(DEFAULT_VEHICLE);
    setVehicleToRestore(null);
    setIsReturn(false);
    setFareInput("");
    setTaxiNumber("");
    setInstructions("");
    lastAutomaticPricingKeyRef.current = "";
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);

    const normalizedPhone = normalizeSmsPhone(phone);
    const submittedFareValue = new FormData(event.currentTarget).get("fare");
    const submittedFareCents = parseFareInput(
      typeof submittedFareValue === "string" ? submittedFareValue : "",
    );
    const submittedMessage = buildAdminBookingSmsMessage({
      name,
      pickup: pickup?.address ?? "",
      destinations: messageDestinations,
      bookingType,
      scheduledAt: bookingType === "later" ? scheduledAt : "",
      passengerCount,
      luggage,
      paymentType: callBookingPaymentType,
      vehicle,
      isReturn,
      fareCents: submittedFareCents,
      taxiNumber,
      instructions,
    });

    if (!name.trim()) {
      setError("Customer name is required.");
      return;
    }
    if (!/^\+[1-9]\d{7,14}$/.test(normalizedPhone)) {
      setError("Use an international phone number, for example +61412345678.");
      return;
    }
    if (!pickup || !destination || hasEmptyStop) {
      setError("Select or enter the pickup and every destination address.");
      return;
    }
    const scheduleError = getAdminSmsScheduleError(bookingType, scheduledAt);
    if (scheduleError) {
      setError(scheduleError);
      return;
    }
    if (submittedFareCents === null || submittedFareCents <= 0) {
      setError("Enter a fare greater than zero.");
      return;
    }
    if (submittedMessage.length > MAX_SMS_MESSAGE_LENGTH) {
      setError(`Message must be ${MAX_SMS_MESSAGE_LENGTH} characters or fewer.`);
      return;
    }

    setIsSending(true);

    try {
      const createCallBooking = httpsCallable<
        CreateCallBookingRequest,
        CreateCallBookingResult
      >(getClientFunctions(), "createCallBookingWithSms");
      const result = await createCallBooking({
        phone: normalizedPhone,
        message: submittedMessage,
        name: name.trim(),
        pickup,
        destination,
        stops: routeWaypoints,
        bookingType,
        scheduledAt: bookingType === "later" ? scheduledAt : null,
        vehicle,
        passengerCount,
        luggage,
        callBookingPaymentType,
        isReturn,
        fareCents: submittedFareCents,
        taxiNumber: taxiNumber.trim(),
        instructions: instructions.trim(),
        routeDistanceKm: routeMetrics.distanceKm,
        routeDurationText: routeMetrics.durationText,
      });
      resetForm();
      setNotice(
        `Call booking ${result.data.displayId} created and SMS queued. Your Android gateway will send it when online.`,
      );
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Unable to create the call booking and queue its SMS.",
      );
    } finally {
      setIsSending(false);
    }
  }

  async function retry(jobId: string) {
    setError(null);
    setNotice(null);
    setRetryingId(jobId);
    try {
      const retryJob = httpsCallable<{ jobId: string }, unknown>(getClientFunctions(), "retrySmsJob");
      await retryJob({ jobId });
      setNotice("SMS moved back to the queue.");
    } catch (retryError) {
      setError(retryError instanceof Error ? retryError.message : "Unable to retry SMS.");
    } finally {
      setRetryingId(null);
    }
  }

  const disallowedVehicles = getDisallowedVehicles(passengerCount);
  const messageTooLong = message.length > MAX_SMS_MESSAGE_LENGTH;
  const canAddDestination =
    Boolean(destination) && stops.length + 1 < MAX_DESTINATIONS_TOTAL;
  const finalDestinationLabel =
    stops.length > 0 ? `Destination ${stops.length + 1}` : "Destination";

  return (
    <div className="mx-auto grid max-w-7xl gap-5 px-5 py-5 lg:grid-cols-[420px_1fr]">
      <section className="h-fit rounded-md border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2 text-navy">
          <MessageSquare className="h-5 w-5" aria-hidden="true" />
          <h2 className="text-lg font-bold">Send SMS</h2>
        </div>
        <p className="mt-2 text-sm leading-6 text-slate-500">
          Messages are sent from your connected Android phone and its SIM card.
        </p>
        <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
          <div>
            <Label className="font-bold text-navy" htmlFor="sms-name">Customer name</Label>
            <Input id="sms-name" className="mt-1" value={name} onChange={(event) => setName(event.target.value)} placeholder="Customer name" required />
          </div>
          <div>
            <Label className="font-bold text-navy" htmlFor="sms-phone">Phone number</Label>
            <Input id="sms-phone" className="mt-1" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+61412345678" required />
          </div>

          <LocationInput
            kind="pickup"
            label="Pickup"
            placeholder="Pickup address"
            location={pickup}
            inputId="sms-pickup"
            onLocationChange={handlePickupChange}
          />
          {stops.map((stop, index) => (
            <div key={stop.key} className="relative">
              <button
                type="button"
                onClick={() => removeStop(stop.key)}
                aria-label={`Remove destination ${index + 1}`}
                className="absolute right-0 top-0 z-10 inline-flex h-6 items-center gap-1 rounded-md px-2 text-xs font-semibold text-slate-400 transition hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Remove
              </button>
              <LocationInput
                kind="destination"
                label={`Destination ${index + 1}`}
                placeholder="Add destination"
                location={stop.location}
                inputId={`sms-${stop.key}`}
                onLocationChange={(location) => updateStop(stop.key, location)}
              />
            </div>
          ))}
          <LocationInput
            kind="destination"
            label={finalDestinationLabel}
            placeholder="Add destination"
            location={destination}
            inputId="sms-destination"
            onLocationChange={handleDestinationChange}
          />
          {canAddDestination && (
            <button
              type="button"
              onClick={addDestination}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md border border-dashed border-slate-300 bg-white px-3 text-sm font-semibold text-navy shadow-sm transition hover:border-navy/40 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add destination
            </button>
          )}

          <div
            className="grid grid-cols-2 rounded-md bg-slate-100 p-1"
            role="group"
            aria-label="Pickup timing"
          >
            {(["now", "later"] as const).map((type) => (
              <button
                key={type}
                type="button"
                aria-pressed={bookingType === type}
                onClick={() => setBookingType(type)}
                className={`h-10 rounded text-sm font-semibold transition ${
                  bookingType === type
                    ? "bg-white text-navy shadow-sm"
                    : "text-slate-600 hover:text-navy"
                }`}
              >
                {type === "now" ? "Now" : "Later"}
              </button>
            ))}
          </div>

          {bookingType === "later" && (
            <div>
              <Label className="font-bold text-navy" htmlFor="sms-scheduled-at">
                Date &amp; Time <span className="font-normal text-slate-500">(Sydney time)</span>
              </Label>
              <div className="relative mt-1">
                <CalendarDays
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <Input
                  id="sms-scheduled-at"
                  type="datetime-local"
                  value={scheduledAt}
                  min={minScheduledAt}
                  max={maxScheduledAt}
                  step={60}
                  className="pl-10"
                  onChange={(event) => setScheduledAt(event.target.value)}
                  required
                />
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Choose a pickup within the next 90 days.
              </p>
            </div>
          )}

          {routeMetrics.isCalculating && (
            <p className="rounded-md bg-blue-50 p-3 text-sm font-medium text-blue-800">
              Calculating the driving route and fare…
            </p>
          )}
          {routeMetrics.routeError && (
            <p className="rounded-md bg-amber-50 p-3 text-sm font-medium text-amber-900">
              {routeMetrics.routeError} You can enter the fare manually.
            </p>
          )}
          {routeMetrics.distanceKm !== null && (
            <p className="text-xs font-medium text-slate-500">
              Route: {routeMetrics.distanceKm.toFixed(1)} km
              {routeMetrics.durationText ? ` · ${routeMetrics.durationText}` : ""}
            </p>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label className="font-bold text-navy" htmlFor="sms-passengers">Number of passengers</Label>
              <Select value={String(passengerCount)} onValueChange={handlePassengerCountChange}>
                <SelectTrigger id="sms-passengers" className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PASSENGER_OPTIONS.map((count) => (
                    <SelectItem key={count} value={String(count)}>{count}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="font-bold text-navy" htmlFor="sms-vehicle">Vehicle type</Label>
              <Select value={vehicle} onValueChange={handleVehicleChange}>
                <SelectTrigger id="sms-vehicle" className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SERVICE_OPTIONS.map((option) => (
                    <SelectItem
                      key={option.name}
                      value={option.name}
                      disabled={disallowedVehicles.includes(option.name)}
                    >
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label className="font-bold text-navy" htmlFor="sms-luggage">Luggage</Label>
              <Select
                value={String(luggage)}
                onValueChange={(value) => {
                  setLuggage(Number(value) as LuggageCount);
                  clearAutomaticFare();
                }}
              >
                <SelectTrigger id="sms-luggage" className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LUGGAGE_OPTIONS.map((count) => (
                    <SelectItem key={count} value={String(count)}>{count}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="font-bold text-navy" htmlFor="sms-payment-type">Payment type</Label>
              <Select
                value={callBookingPaymentType}
                onValueChange={(value) => setCallBookingPaymentType(value as CallBookingPaymentType)}
              >
                <SelectTrigger id="sms-payment-type" className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CALL_BOOKING_PAYMENT_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1 text-xs text-slate-500">Recorded only; payment is settled with the driver.</p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-md border border-slate-200 p-3">
            <Checkbox id="sms-return" checked={isReturn} onCheckedChange={handleReturnChange} />
            <div>
              <Label className="cursor-pointer font-bold text-navy" htmlFor="sms-return">Return</Label>
              <p className="mt-0.5 text-xs leading-5 text-slate-500">
                Double the current fare for a return trip.
              </p>
            </div>
          </div>

          <div>
            <Label className="font-bold text-navy" htmlFor="sms-fare">Fare (AUD)</Label>
            <Input
              id="sms-fare"
              name="fare"
              className="mt-1"
              type="number"
              min="0.01"
              step="0.01"
              value={fareInput}
              onChange={(event) => handleFareChange(event.target.value)}
              onBlur={(event) => {
                const currentFareCents = parseFareInput(event.currentTarget.value);
                if (currentFareCents !== null) {
                  setFareInput(formatFareInput(currentFareCents));
                }
              }}
              placeholder={routeMetrics.isCalculating ? "Calculating…" : "e.g. 45.00"}
              required
            />
            <p className="mt-1 text-xs text-slate-500">Calculated automatically and still editable.</p>
          </div>

          <div>
            <Label className="font-bold text-navy" htmlFor="sms-taxi-number">
              Taxi number <span className="font-normal text-slate-500">(optional)</span>
            </Label>
            <Input id="sms-taxi-number" className="mt-1" value={taxiNumber} onChange={(event) => setTaxiNumber(event.target.value)} placeholder="e.g. T4796" />
          </div>
          <div>
            <Label className="font-bold text-navy" htmlFor="sms-instructions">
              Instructions <span className="font-normal text-slate-500">(optional)</span>
            </Label>
            <Textarea
              id="sms-instructions"
              className="mt-1 min-h-20"
              value={instructions}
              maxLength={INSTRUCTIONS_MAX_LENGTH}
              onChange={(event) => setInstructions(event.target.value)}
              placeholder="e.g. Call on arrival"
            />
            <p className="mt-1 text-right text-xs text-slate-400">
              {instructions.length}/{INSTRUCTIONS_MAX_LENGTH}
            </p>
          </div>
          <div>
            <Label className="font-bold text-navy" htmlFor="sms-message-preview">Message preview</Label>
            <Textarea id="sms-message-preview" className="mt-1 min-h-96" value={message} readOnly aria-readonly="true" />
            <p className={`mt-1 text-right text-xs ${messageTooLong ? "font-bold text-red-600" : "text-slate-400"}`}>
              {message.length}/{MAX_SMS_MESSAGE_LENGTH}
            </p>
          </div>
          <Button type="submit" className="w-full" disabled={isSending || messageTooLong}>
            <Send className="h-4 w-4" aria-hidden="true" />
            {isSending ? "Queueing…" : "Send SMS"}
          </Button>
        </form>
        {notice && <p className="mt-4 rounded-md bg-emerald-50 p-3 text-sm font-medium text-emerald-800">{notice}</p>}
        {error && <p className="mt-4 rounded-md bg-red-50 p-3 text-sm font-medium text-red-800">{error}</p>}
      </section>

      <section className="rounded-md border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="font-bold text-navy">SMS history</h2>
          <p className="mt-1 text-sm text-slate-500">Booking confirmations and manual messages.</p>
        </div>
        <div className="divide-y divide-slate-100">
          {jobs.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">No SMS jobs yet.</p>
          ) : jobs.map((job) => (
            <article key={job.id} className="p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-bold text-navy">{job.phone}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {formatSmsJobLabel(job)} · {formatDate(job.createdAt)}
                  </p>
                </div>
                <span className={`rounded-md border px-2.5 py-1 text-xs font-bold capitalize ${statusStyles[job.status]}`}>{job.status}</span>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">{job.message}</p>
              {job.lastError && <p className="mt-3 text-sm font-medium text-red-700">{job.lastError}</p>}
              {job.status !== "sent" && (
                <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => retry(job.id)} disabled={retryingId === job.id}>
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  {retryingId === job.id ? "Retrying…" : "Retry"}
                </Button>
              )}
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
