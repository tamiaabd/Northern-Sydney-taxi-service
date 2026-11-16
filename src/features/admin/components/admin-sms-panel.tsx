"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { doc, onSnapshot } from "firebase/firestore";
import { CalendarDays, MessageSquare, Plus, Send, X } from "lucide-react";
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
import { AdminNewSmsButton } from "@/features/admin/components/admin-new-sms-dialog";
import { AdminSmsHistory } from "@/features/admin/components/admin-sms-history";
import {
  getNotificationNotice,
  hasValidCustomerEmail,
  useNotificationChoice,
} from "@/features/admin/components/admin-notification-choice";
import {
  buildAdminBookingSmsMessage,
  getAdminReturnScheduleError,
  getAdminSmsScheduleBounds,
  getAdminSmsScheduleError,
  MAX_SMS_MESSAGE_LENGTH,
  splitReturnFareCents,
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
  EmailNotification,
  Location,
  LuggageCount,
  PassengerCount,
} from "@/features/booking/types/booking";
import { getClientDb, getClientFunctions } from "@/lib/firebase";
import { WEBSITE_IDS, WEBSITES, type WebsiteId } from "@/features/websites/websites";

interface AdminDestinationStop {
  key: string;
  location: Location | null;
}

interface CreateCallBookingRequest {
  websiteId: WebsiteId;
  phone: string;
  message: string;
  name: string;
  email: string;
  sendSms: boolean;
  sendEmail: boolean;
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
  /** With a return time, the server dispatches the return leg as its own job. */
  returnTrip: { scheduledAt: string; pickup: Location; destination: Location } | null;
  fareCents: number;
  taxiNumber: string;
  instructions: string;
  routeDistanceKm: number | null;
  routeDurationText: string | null;
}

interface CreateCallBookingResult {
  bookingId: string;
  displayId: string;
  jobId?: string;
  status: "accepted";
  smsNotification?: "queued" | "not_requested";
  emailNotification?: EmailNotification;
  returnBookingId?: string;
  returnDisplayId?: string;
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
  const [websiteId, setWebsiteId] = useState<WebsiteId>("northern_silver_taxi");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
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
  const [returnScheduledAt, setReturnScheduledAt] = useState("");
  // null = the outbound route reversed; set only when the dispatcher changes it.
  const [returnRouteOverride, setReturnRouteOverride] = useState<{
    pickup: Location | null;
    destination: Location | null;
  } | null>(null);
  const [fareInput, setFareInput] = useState("");
  const [taxiNumber, setTaxiNumber] = useState("");
  const [instructions, setInstructions] = useState("");
  const [fareConfig, setFareConfig] = useState<FareConfig>(DEFAULT_FARE_CONFIG);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const lastAutomaticPricingKeyRef = useRef("");
  const nextStopKeyRef = useRef(0);
  const db = useMemo(() => getClientDb(), []);
  const { askNotificationChoice, notificationChoiceDialog } = useNotificationChoice();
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
  const returnPickup = returnRouteOverride ? returnRouteOverride.pickup : destination;
  const returnDestination = returnRouteOverride ? returnRouteOverride.destination : pickup;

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
        websiteId,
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
        returnScheduledAt: isReturn ? returnScheduledAt : "",
        fareCents,
        taxiNumber,
        instructions,
      }),
    [
      bookingType,
      fareCents,
      instructions,
      isReturn,
      returnScheduledAt,
      messageDestinations,
      name,
      passengerCount,
      luggage,
      callBookingPaymentType,
      pickup?.address,
      scheduledAt,
      taxiNumber,
      vehicle,
      websiteId,
    ],
  );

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
    setEmail("");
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
    setReturnScheduledAt("");
    setReturnRouteOverride(null);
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
      websiteId,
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
      returnScheduledAt: isReturn ? returnScheduledAt : "",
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
    if (email.trim() && !hasValidCustomerEmail(email)) {
      setError("Enter a valid customer email address.");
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
    if (isReturn) {
      const returnScheduleError = getAdminReturnScheduleError(
        bookingType,
        scheduledAt,
        returnScheduledAt,
      );
      if (returnScheduleError) {
        setError(returnScheduleError);
        return;
      }
      if (!returnPickup || !returnDestination) {
        setError("Select the return pickup and return destination.");
        return;
      }
    }
    if (submittedFareCents === null || submittedFareCents <= 0) {
      setError("Enter a fare greater than zero.");
      return;
    }
    if (submittedMessage.length > MAX_SMS_MESSAGE_LENGTH) {
      setError(`Message must be ${MAX_SMS_MESSAGE_LENGTH} characters or fewer.`);
      return;
    }

    const choice = await askNotificationChoice({
      title: "Create this call booking?",
      contact: { phoneE164: normalizedPhone, email: email.trim() },
    });
    if (choice === null) return;

    setIsSending(true);

    try {
      const createCallBooking = httpsCallable<
        CreateCallBookingRequest,
        CreateCallBookingResult
      >(getClientFunctions(), "createCallBookingWithSms");
      const result = await createCallBooking({
        websiteId,
        phone: normalizedPhone,
        message: submittedMessage,
        name: name.trim(),
        email: email.trim(),
        ...choice,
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
        returnTrip:
          isReturn && returnPickup && returnDestination
            ? { scheduledAt: returnScheduledAt, pickup: returnPickup, destination: returnDestination }
            : null,
        fareCents: submittedFareCents,
        taxiNumber: taxiNumber.trim(),
        instructions: instructions.trim(),
        routeDistanceKm: routeMetrics.distanceKm,
        routeDurationText: routeMetrics.durationText,
      });
      resetForm();
      const createdJobs = result.data.returnDisplayId
        ? `Call booking ${result.data.displayId} and return job ${result.data.returnDisplayId} created`
        : `Call booking ${result.data.displayId} created`;
      setNotice(
        `${createdJobs}. ${getNotificationNotice(result.data.smsNotification, result.data.emailNotification)}`,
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

  const disallowedVehicles = getDisallowedVehicles(passengerCount);
  const messageTooLong = message.length > MAX_SMS_MESSAGE_LENGTH;
  const canAddDestination =
    Boolean(destination) && stops.length + 1 < MAX_DESTINATIONS_TOTAL;
  const finalDestinationLabel =
    stops.length > 0 ? `Destination ${stops.length + 1}` : "Destination";

  return (
    <div className="mx-auto grid max-w-7xl gap-5 px-5 py-5 lg:grid-cols-[420px_1fr]">
      {notificationChoiceDialog}
      <section className="h-fit rounded-md border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-2 text-navy">
          <MessageSquare className="h-5 w-5" aria-hidden="true" />
          <h2 className="text-lg font-bold">Create call booking</h2>
        </div>
        <p className="mt-2 text-sm leading-6 text-slate-500">
          Messages are sent from your connected Android phone and its SIM card.
        </p>
        <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
          <div>
            <p id="sms-website-label" className="font-bold text-navy">Website</p>
            <div
              role="group"
              aria-labelledby="sms-website-label"
              className="mt-1 flex flex-wrap gap-2"
            >
              {WEBSITE_IDS.map((id) => {
                const isSelected = id === websiteId;

                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setWebsiteId(id)}
                    aria-pressed={isSelected}
                    className={`rounded-md border px-3 py-2 text-sm font-bold transition ${
                      isSelected
                        ? "border-navy bg-navy text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:border-navy"
                    }`}
                  >
                    {WEBSITES[id].label}
                  </button>
                );
              })}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Which brand this phone booking belongs to. It stays a call booking either way.
            </p>
          </div>
          <div>
            <Label className="font-bold text-navy" htmlFor="sms-name">Customer name</Label>
            <Input id="sms-name" className="mt-1" value={name} onChange={(event) => setName(event.target.value)} placeholder="Customer name" required />
          </div>
          <div>
            <Label className="font-bold text-navy" htmlFor="sms-phone">Phone number</Label>
            <Input id="sms-phone" className="mt-1" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+61412345678" required />
          </div>
          <div>
            <Label className="font-bold text-navy" htmlFor="sms-email">
              Customer email <span className="font-normal text-slate-500">(optional)</span>
            </Label>
            <Input id="sms-email" className="mt-1" type="email" maxLength={120} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="customer@example.com" />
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

          <div className="rounded-md border border-slate-200 p-3">
            <div className="flex items-start gap-3">
              <Checkbox id="sms-return" checked={isReturn} onCheckedChange={handleReturnChange} />
              <div>
                <Label className="cursor-pointer font-bold text-navy" htmlFor="sms-return">Return</Label>
                <p className="mt-0.5 text-xs leading-5 text-slate-500">
                  Creates a separate return job. Doubles the fare; each job gets half.
                </p>
              </div>
            </div>

            {isReturn && (
              <div className="mt-3 space-y-3 border-t border-slate-200 pt-3">
                <div>
                  <Label className="font-bold text-navy" htmlFor="sms-return-scheduled-at">
                    Return date &amp; time <span className="font-normal text-slate-500">(Sydney time)</span>
                  </Label>
                  <div className="relative mt-1">
                    <CalendarDays
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <Input
                      id="sms-return-scheduled-at"
                      type="datetime-local"
                      value={returnScheduledAt}
                      min={bookingType === "later" && scheduledAt ? scheduledAt : minScheduledAt}
                      max={maxScheduledAt}
                      step={60}
                      className="pl-10"
                      onChange={(event) => setReturnScheduledAt(event.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="rounded-md bg-slate-50 p-3 text-xs">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 text-slate-600">
                      <span className="font-bold text-navy">
                        {returnRouteOverride ? "Custom return route" : "Reversed outbound route"}
                      </span>
                      <br />
                      <span className="break-words">
                        {returnPickup?.address || "Add the outbound destination"} →{" "}
                        {returnDestination?.address || "Add the outbound pickup"}
                      </span>
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setReturnRouteOverride((current) =>
                          current ? null : { pickup: destination, destination: pickup },
                        )
                      }
                      className="shrink-0 font-bold text-navy underline underline-offset-4"
                    >
                      {returnRouteOverride ? "Use reversed route" : "Change"}
                    </button>
                  </div>
                  {returnRouteOverride && (
                    <div className="mt-3 space-y-3">
                      <LocationInput
                        kind="pickup"
                        label="Return pickup"
                        placeholder="Return pickup address"
                        location={returnRouteOverride.pickup}
                        inputId="sms-return-pickup"
                        onLocationChange={(location) =>
                          setReturnRouteOverride((current) => ({
                            pickup: location,
                            destination: current?.destination ?? null,
                          }))
                        }
                      />
                      <LocationInput
                        kind="destination"
                        label="Return destination"
                        placeholder="Return destination address"
                        location={returnRouteOverride.destination}
                        inputId="sms-return-destination"
                        onLocationChange={(location) =>
                          setReturnRouteOverride((current) => ({
                            pickup: current?.pickup ?? null,
                            destination: location,
                          }))
                        }
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div>
            <Label className="font-bold text-navy" htmlFor="sms-fare">
              {isReturn ? "Total fare for both trips (AUD)" : "Fare (AUD)"}
            </Label>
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
            <p className="mt-1 text-xs text-slate-500">
              Calculated automatically and still editable.
              {isReturn && fareCents !== null && fareCents > 0
                ? ` Outbound job $${formatFareInput(splitReturnFareCents(fareCents).outboundCents)} + return job $${formatFareInput(splitReturnFareCents(fareCents).returnCents)}.`
                : ""}
            </p>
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
            {isSending ? "Creating…" : "Create booking"}
          </Button>
        </form>
        {notice && <p className="mt-4 rounded-md bg-emerald-50 p-3 text-sm font-medium text-emerald-800">{notice}</p>}
        {error && <p className="mt-4 rounded-md bg-red-50 p-3 text-sm font-medium text-red-800">{error}</p>}
      </section>

      <AdminSmsHistory action={<AdminNewSmsButton />} />
    </div>
  );
}
