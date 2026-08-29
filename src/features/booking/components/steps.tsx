"use client";

import {
  Banknote,
  Briefcase,
  CalendarDays,
  CarFront,
  Check,
  ChevronDown,
  Clock,
  CreditCard,
  Info,
  LocateFixed,
  Lock,
  MessageSquareText,
  Pencil,
  Plane,
  Plus,
  Users,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { trackTaxiFormStarted } from "@/features/analytics/client";
import { useShallow } from "zustand/react/shallow";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { LocationInput } from "@/features/booking/components/location-input";
import { toSydneyDateTimeLocalValue } from "@/features/booking/lib/fare-config";
import { CABCHARGE_TTSS_PAYMENT_LABEL } from "@/features/booking/lib/payment-labels";
import {
  PASSENGER_OPTIONS,
  SERVICE_OPTIONS,
} from "@/features/booking/lib/service-options";
import {
  hasGoogleMapsKey,
  loadGoogleMapsLibrary,
} from "@/features/booking/lib/google-maps";
import {
  AUSTRALIAN_PLACE_PRESETS,
  createCurrentLocation,
  geocodeAddressToLocation,
  SYDNEY_AIRPORT_TERMINALS,
  type AirportTerminal,
} from "@/features/booking/lib/locations";
import {
  calculateFareBreakdown,
  getDisallowedVehicles,
  isOnlinePaymentAvailable,
  MAX_DESTINATIONS_TOTAL,
  useBookingStore,
} from "@/features/booking/store/booking-store";
import {
  countryCallingCodeOptions,
  detectInternationalCallingCode,
  getCountryCallingCodeValue,
  getSupportedCountry,
  normalizePhoneNumber,
} from "@/features/booking/lib/phone-number";
import type {
  BookingPricingPreview,
  Location,
  LuggageCount,
  PassengerCount,
  PaymentMethod,
} from "@/features/booking/types/booking";

const luggageOptions: LuggageCount[] = [0, 1, 2, 3, 4, 5, 6, 7];

const paymentOptions: Array<{
  method: PaymentMethod;
  title: string;
  detail: string;
  preferred?: boolean;
  icon: typeof CreditCard;
}> = [
  {
    method: "online",
    title: "Online card",
    detail: "The exact ride amount and website card surcharge are disclosed before authorization.",
    preferred: true,
    icon: CreditCard,
  },
  {
    method: "pay_to_driver",
    title: "Pay to driver",
    detail: "Pay the fare directly to the driver when your ride is completed.",
    icon: Banknote,
  },
  {
    method: "cabcharge",
    title: CABCHARGE_TTSS_PAYMENT_LABEL,
    detail: "Settle the fare with your Cabcharge card or account with the driver when your ride is completed.",
    icon: Wallet,
  },
];

function getPassengerLabel(
  passengerCount: PassengerCount,
  luggage: LuggageCount,
  babySeat: boolean,
) {
  const parts = [`${passengerCount} passenger${passengerCount === 1 ? "" : "s"}`];

  if (luggage > 0) {
    parts.push(`${luggage} bag${luggage === 1 ? "" : "s"}`);
  }

  if (babySeat) {
    parts.push("baby seat");
  }

  return parts.join(", ");
}

function getVehicleLabel(vehicle: string) {
  return SERVICE_OPTIONS.find((option) => option.name === vehicle)?.label ?? vehicle;
}

function FarePolicyDisclosure() {
  return (
    <details className="group relative inline-flex">
      <summary
        aria-label="Show fare policy summary"
        className="flex h-7 w-7 cursor-pointer list-none items-center justify-center rounded-md border border-slate-200 bg-white text-navy transition hover:border-navy/40 hover:bg-slate-50 [&::-webkit-details-marker]:hidden"
        title="Show fare policy summary"
      >
        <Info className="h-3.5 w-3.5" aria-hidden="true" />
      </summary>
      <div className="absolute right-0 top-full z-20 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-md border border-slate-200 bg-white p-3 text-xs font-semibold leading-5 text-slate-700 shadow-xl">
        <p>The estimate is recalculated by the server before booking or payment.</p>
        <p className="mt-2">
          <span className="font-bold text-navy">Includes:</span> route fare, applicable minimum,
          airport pickup toll, and eligible extras (baby seat, extra passengers).
        </p>
        <p className="mt-2">
          <span className="font-bold text-navy">Excludes:</span> road tolls, airport/parking
          access, waiting time, and cleaning fees. These may be charged by the driver or operator.
        </p>
        <Link
          className="mt-2 inline-block font-bold text-navy underline underline-offset-4"
          href="/fare-policy"
        >
          Full fare policy
        </Link>
      </div>
    </details>
  );
}

interface NumberGridProps<T extends number> {
  values: readonly T[];
  selected: T;
  onSelect: (value: T) => void;
}

function NumberGrid<T extends number>({ values, selected, onSelect }: NumberGridProps<T>) {
  return (
    <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
      {values.map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={selected === value}
          onClick={() => {
            if (value !== selected) trackTaxiFormStarted();
            onSelect(value);
          }}
          className={cn(
            "h-11 rounded-md border text-sm font-bold transition",
            selected === value
              ? "border-navy bg-navy text-white"
              : "border-slate-200 bg-white text-navy hover:border-navy/40 hover:bg-slate-50",
          )}
        >
          {value}
        </button>
      ))}
    </div>
  );
}

interface BookingDetailsStepProps {
  onRequestGoogleMapsLoad: () => void;
}

function getCurrentPosition() {
  return new Promise<GeolocationPosition>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: false,
      maximumAge: 300000,
      timeout: 6000,
    });
  });
}

function describeGeolocationError(error: unknown) {
  const code = (error as { code?: number } | null)?.code;
  if (code === 1) {
    return "Location permission denied. Allow location access, then try again.";
  }
  if (code === 3) {
    return "Finding your location took too long. Try again or add the pickup manually.";
  }
  return "Unable to use current location. Add the pickup manually.";
}

const SYDNEY_AIRPORT_PRESET = AUSTRALIAN_PLACE_PRESETS.find(
  (place) => place.id === "sydney-airport",
);

// Fallback location used for a terminal when Google geocoding is unavailable
// (no Maps key). All terminals sit at Sydney Airport, so the airport preset
// coordinates are a sensible stand-in until the address geocodes.
function buildTerminalLocation(terminal: AirportTerminal): Location {
  return {
    id: `terminal-${terminal.id}`,
    label: terminal.name,
    address: terminal.address,
    lat: SYDNEY_AIRPORT_PRESET?.lat ?? -33.9399,
    lng: SYDNEY_AIRPORT_PRESET?.lng ?? 151.1753,
    source: "preset",
  };
}

export function BookingDetailsStep({ onRequestGoogleMapsLoad }: BookingDetailsStepProps) {
  const pickup = useBookingStore((state) => state.pickup);
  const destination = useBookingStore((state) => state.destination);
  const stops = useBookingStore((state) => state.stops);
  const bookingType = useBookingStore((state) => state.bookingType);
  const scheduledAt = useBookingStore((state) => state.scheduledAt);
  const fixedPrice = useBookingStore((state) => state.fixedPrice);
  const vehicle = useBookingStore((state) => state.vehicle);
  const passengerCount = useBookingStore((state) => state.passengerCount);
  const luggage = useBookingStore((state) => state.luggage);
  const babySeat = useBookingStore((state) => state.babySeat);
  const notes = useBookingStore((state) => state.notes);
  const legalAccepted = useBookingStore((state) => state.legalAccepted);
  const setPickup = useBookingStore((state) => state.setPickup);
  const setDestination = useBookingStore((state) => state.setDestination);
  const addDestination = useBookingStore((state) => state.addDestination);
  const updateStop = useBookingStore((state) => state.updateStop);
  const removeStop = useBookingStore((state) => state.removeStop);
  const setBookingType = useBookingStore((state) => state.setBookingType);
  const setScheduledAt = useBookingStore((state) => state.setScheduledAt);
  const airportMode = useBookingStore((state) => state.airportMode);
  const airportDirection = useBookingStore((state) => state.airportDirection);
  const airportTerminalId = useBookingStore((state) => state.airportTerminalId);
  const setAirportMode = useBookingStore((state) => state.setAirportMode);
  const setAirportDirection = useBookingStore((state) => state.setAirportDirection);
  const setAirportTerminalId = useBookingStore((state) => state.setAirportTerminalId);
  const flightNumber = useBookingStore((state) => state.flightNumber);
  const setFlightNumber = useBookingStore((state) => state.setFlightNumber);
  const setFixedPrice = useBookingStore((state) => state.setFixedPrice);
  const setVehicle = useBookingStore((state) => state.setVehicle);
  const setPassengerCount = useBookingStore((state) => state.setPassengerCount);
  const setLuggage = useBookingStore((state) => state.setLuggage);
  const setBabySeat = useBookingStore((state) => state.setBabySeat);
  const setNotes = useBookingStore((state) => state.setNotes);
  const setLegalAccepted = useBookingStore((state) => state.setLegalAccepted);
  const airportTerminals = SYDNEY_AIRPORT_TERMINALS;
  const disallowedVehicles = getDisallowedVehicles(passengerCount);
  const [expandedSelector, setExpandedSelector] = useState<
    "passengers" | "luggage" | "vehicle" | null
  >(null);
  const [isDriverNotesOpen, setIsDriverNotesOpen] = useState(false);
  const charactersLeft = 320 - notes.length;
  const canAddDestination =
    Boolean(destination) && stops.length + 1 < MAX_DESTINATIONS_TOTAL;
  const finalDestinationLabel =
    stops.length > 0 ? `Destination ${stops.length + 1}` : "Destination";
  const locationRequestRef = useRef(0);
  const manualPickupChangedRef = useRef(false);
  const scheduledAtInputRef = useRef<HTMLInputElement | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  const { minScheduledAt, maxScheduledAt } = useMemo(() => {
    const now = new Date();
    const ninetyDays = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);
    return {
    minScheduledAt: toSydneyDateTimeLocalValue(now),
    maxScheduledAt: toSydneyDateTimeLocalValue(ninetyDays),
    };
  }, []);

  async function handleUseCurrentLocation() {
    if (typeof navigator === "undefined" || !navigator.geolocation || isLocating) {
      setLocationError("Current location is unavailable in this browser.");
      return;
    }

    const requestId = locationRequestRef.current + 1;
    locationRequestRef.current = requestId;
    manualPickupChangedRef.current = false;
    setIsLocating(true);
    setLocationError("");
    onRequestGoogleMapsLoad();

    try {
      const { coords } = await getCurrentPosition();
      trackTaxiFormStarted();

      if (locationRequestRef.current !== requestId || manualPickupChangedRef.current) {
        return;
      }

      if (!hasGoogleMapsKey()) {
        setPickup(createCurrentLocation(coords.latitude, coords.longitude));
        return;
      }

      try {
        const loaded = await loadGoogleMapsLibrary("geocoding");

        if (!loaded) {
          setPickup(createCurrentLocation(coords.latitude, coords.longitude));
          return;
        }

        const geocoder = new google.maps.Geocoder();
        const response = await geocoder.geocode({
          location: { lat: coords.latitude, lng: coords.longitude },
        });
        const result = response.results[0];

        if (locationRequestRef.current === requestId && !manualPickupChangedRef.current) {
          setPickup(
            createCurrentLocation(
              coords.latitude,
              coords.longitude,
              result?.formatted_address,
              result?.place_id,
            ),
          );
        }
      } catch {
        if (locationRequestRef.current === requestId && !manualPickupChangedRef.current) {
          setPickup(createCurrentLocation(coords.latitude, coords.longitude));
        }
      }
    } catch (error) {
      if (locationRequestRef.current === requestId) {
        setLocationError(describeGeolocationError(error));
      }
    } finally {
      if (locationRequestRef.current === requestId) {
        setIsLocating(false);
      }
    }
  }

  function handleScheduledAtEdit() {
    const input = scheduledAtInputRef.current;

    if (!input) {
      return;
    }

    try {
      const pickerInput = input as HTMLInputElement & {
        showPicker?: () => void;
      };

      if (typeof pickerInput.showPicker === "function") {
        pickerInput.showPicker();
        return;
      }
    } catch {
      // Some mobile browsers expose showPicker but only allow it in limited contexts.
    }

    input.focus();
    input.click();
  }

  function handlePickupChange(location: Location | null) {
    manualPickupChangedRef.current = true;
    if (location) trackTaxiFormStarted();
    setPickup(location);
  }

  async function handleSelectTerminal(terminal: AirportTerminal) {
    const direction = airportDirection;
    setAirportTerminalId(terminal.id);
    onRequestGoogleMapsLoad();

    const kind = direction === "pickup" ? "pickup" : "destination";
    const location = await geocodeAddressToLocation(
      terminal.address,
      kind,
      buildTerminalLocation(terminal),
    );

    if (!location) {
      return;
    }

    trackTaxiFormStarted();

    if (direction === "pickup") {
      setPickup(location);
    } else {
      setDestination(location);
    }
  }

  function handleAirportDirectionChange(direction: "pickup" | "dropoff") {
    if (direction === airportDirection) {
      return;
    }

    setAirportDirection(direction);
    trackTaxiFormStarted();

    // If a terminal is already assigned to one leg, swap the two legs so the
    // airport moves to the newly-chosen leg and never occupies both ends.
    if (airportTerminalId) {
      const nextPickup = destination;
      const nextDestination = pickup;
      setPickup(nextPickup);
      setDestination(nextDestination);
    }
  }

  return (
    <div className="space-y-5">
      <div className="space-y-4">
        {airportMode && (
          <div className="space-y-3 rounded-md border border-navy/20 bg-navy/5 p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-navy">
                <Plane className="h-4 w-4" aria-hidden="true" />
                Airport trip
              </div>
              <button
                type="button"
                onClick={() => {
                  trackTaxiFormStarted();
                  setAirportMode(false);
                  setAirportTerminalId(null);
                }}
                aria-label="Close airport trip options"
                className="inline-flex h-6 items-center gap-1 rounded-md px-2 text-xs font-semibold text-slate-500 transition hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Close
              </button>
            </div>

            <div className="grid grid-cols-2 rounded-md bg-white p-1">
              {(["pickup", "dropoff"] as const).map((direction) => (
                <button
                  key={direction}
                  type="button"
                  onClick={() => handleAirportDirectionChange(direction)}
                  className={cn(
                    "h-10 rounded text-sm font-semibold text-slate-600 transition",
                    airportDirection === direction && "bg-navy text-white shadow-sm",
                  )}
                >
                  {direction === "pickup" ? "Airport pickup" : "Airport drop-off"}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Choose terminal
              </p>
              <div className="flex flex-wrap gap-2">
                {airportTerminals.map((terminal) => (
                  <button
                    key={terminal.id}
                    type="button"
                    onClick={() => void handleSelectTerminal(terminal)}
                    className={cn(
                      "inline-flex h-9 items-center rounded-md border px-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2",
                      airportTerminalId === terminal.id
                        ? "border-navy bg-navy text-white"
                        : "border-slate-200 bg-white text-navy hover:bg-slate-50",
                    )}
                  >
                    {terminal.name}
                  </button>
                ))}
              </div>
              <p className="text-xs text-slate-500">
                {airportDirection === "pickup"
                  ? "The terminal is set as your pickup. Add your destination below."
                  : "The terminal is set as your destination. Add your pickup below."}
              </p>
            </div>

            {airportTerminalId && airportDirection === "pickup" && (
              <div className="space-y-2">
                <Label htmlFor="flight-number">Flight number</Label>
                <Input
                  id="flight-number"
                  value={flightNumber}
                  onChange={(event) => {
                    if (event.target.value.trim()) trackTaxiFormStarted();
                    setFlightNumber(event.target.value);
                  }}
                  placeholder="e.g. QF123"
                  autoComplete="off"
                  required
                  aria-required="true"
                />
              </div>
            )}
          </div>
        )}
        <LocationInput
          kind="pickup"
          label="Pickup"
          placeholder="Add pickup"
          location={pickup}
          onGoogleMapsIntent={onRequestGoogleMapsLoad}
          onLocationChange={handlePickupChange}
        />
        <button
          type="button"
          onClick={handleUseCurrentLocation}
          disabled={isLocating}
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-sm font-semibold text-navy shadow-sm transition hover:border-navy/40 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"
        >
          <LocateFixed className="h-4 w-4" aria-hidden="true" />
          {isLocating ? "Finding pickup..." : "Use current location"}
        </button>
        {locationError && (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
            {locationError}
          </p>
        )}
        {stops.map((slot, index) => (
          <div key={slot.key} className="relative">
            <button
              type="button"
              onClick={() => {
                trackTaxiFormStarted();
                removeStop(slot.key);
              }}
              aria-label={`Remove destination ${index + 1}`}
              className="absolute right-0 top-0 inline-flex h-6 items-center gap-1 rounded-md px-2 text-xs font-semibold text-slate-400 transition hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Remove
            </button>
            <LocationInput
              kind="destination"
              inputId={`stop-${slot.key}`}
              label={`Destination ${index + 1}`}
              placeholder="Add destination"
              location={slot.location}
              onGoogleMapsIntent={onRequestGoogleMapsLoad}
              onLocationChange={(location) => {
                if (location) trackTaxiFormStarted();
                updateStop(slot.key, location);
              }}
            />
          </div>
        ))}
        <LocationInput
          kind="destination"
          label={finalDestinationLabel}
          placeholder="Add destination"
          location={destination}
          prominent={airportMode && airportDirection === "pickup"}
          onGoogleMapsIntent={onRequestGoogleMapsLoad}
          onLocationChange={(location) => {
            if (location) trackTaxiFormStarted();
            setDestination(location);
          }}
        />
        {canAddDestination && (
          <button
            type="button"
            onClick={() => {
              trackTaxiFormStarted();
              addDestination();
            }}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md border border-dashed border-slate-300 bg-white px-3 text-sm font-semibold text-navy shadow-sm transition hover:border-navy/40 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add destination
          </button>
        )}
      </div>

      <div className="space-y-2">
        <p className="text-sm font-bold text-navy">When do you need the taxi?</p>
        <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-100 p-1.5">
          {(["now", "later"] as const).map((type) => {
            const isSelected = bookingType === type;
            const Icon = type === "now" ? Clock : CalendarDays;

            return (
              <button
                key={type}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  if (type !== bookingType) trackTaxiFormStarted();
                  setBookingType(type);
                }}
                className={cn(
                  "inline-flex min-h-12 items-center justify-center gap-2 rounded-md border px-2 text-sm font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 sm:min-h-14 sm:text-base",
                  isSelected
                    ? "border-navy bg-navy text-white shadow-md"
                    : "border-slate-300 bg-white text-navy shadow-sm hover:border-navy/50 hover:bg-slate-50",
                )}
              >
                <Icon className="h-4 w-4 shrink-0 sm:h-5 sm:w-5" aria-hidden="true" />
                {type === "now" ? "Book for Now" : "Book for Later"}
              </button>
            );
          })}
        </div>
      </div>

      {bookingType === "later" && (
        <div className="space-y-2">
          <Label htmlFor="scheduled-at">Pickup Date &amp; Time (Sydney time)</Label>
          <div className="relative">
            <CalendarDays
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <Input
              ref={scheduledAtInputRef}
              id="scheduled-at"
              type="datetime-local"
              value={scheduledAt}
              min={minScheduledAt}
              max={maxScheduledAt}
              step={60}
              className="pl-10 pr-11"
              onChange={(event) => {
                if (event.target.value) trackTaxiFormStarted();
                setScheduledAt(event.target.value);
              }}
            />
            <button
              type="button"
              onClick={handleScheduledAtEdit}
              aria-label="Edit pickup date and time"
              title="Edit pickup date and time"
              className="absolute right-1 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-navy transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      <div className="space-y-2" role="group" aria-label="Trip options">
        <div>
          <button
            id="passengers-selector-button"
            type="button"
            aria-expanded={expandedSelector === "passengers"}
            aria-controls="passengers-selector-panel"
            onClick={() =>
              setExpandedSelector((current) =>
                current === "passengers" ? null : "passengers",
              )
            }
            className={cn(
              "flex min-h-12 w-full items-center gap-3 border border-slate-200 bg-white px-4 text-left font-bold text-navy shadow-sm transition hover:border-navy/40 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2",
              expandedSelector === "passengers" ? "rounded-t-md" : "rounded-md",
            )}
          >
            <Users className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">Passengers &mdash; {passengerCount}</span>
            <ChevronDown
              className={cn(
                "h-4 w-4 shrink-0 transition-transform",
                expandedSelector === "passengers" && "rotate-180",
              )}
              aria-hidden="true"
            />
          </button>
          <div
            id="passengers-selector-panel"
            role="region"
            aria-labelledby="passengers-selector-button"
            hidden={expandedSelector !== "passengers"}
            className={cn(
              "rounded-b-md border border-t-0 border-slate-200 bg-white p-4",
              expandedSelector === "passengers" ? "space-y-3" : "hidden",
            )}
          >
            <p className="text-sm text-slate-500">Choose the number of passengers.</p>
            <NumberGrid
              values={PASSENGER_OPTIONS}
              selected={passengerCount}
              onSelect={setPassengerCount}
            />
            <button
              type="button"
              aria-pressed={babySeat}
              onClick={() => {
                trackTaxiFormStarted();
                setBabySeat(!babySeat);
              }}
              className={cn(
                "flex min-h-11 w-full items-center justify-between rounded-md border px-3 text-sm font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2",
                babySeat
                  ? "border-navy bg-navy text-white"
                  : "border-slate-200 bg-white text-navy hover:border-navy/40 hover:bg-slate-50",
              )}
            >
              <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                <span>Baby seat</span>
                <span
                  className={cn(
                    "text-right text-[11px] font-semibold",
                    babySeat ? "text-white/65" : "text-slate-400",
                  )}
                >
                  Additional charges may apply
                </span>
              </span>
              {babySeat && <Check className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
        </div>

        <div>
          <button
            id="luggage-selector-button"
            type="button"
            aria-expanded={expandedSelector === "luggage"}
            aria-controls="luggage-selector-panel"
            onClick={() =>
              setExpandedSelector((current) => (current === "luggage" ? null : "luggage"))
            }
            className={cn(
              "flex min-h-12 w-full items-center gap-3 border border-slate-200 bg-white px-4 text-left font-bold text-navy shadow-sm transition hover:border-navy/40 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2",
              expandedSelector === "luggage" ? "rounded-t-md" : "rounded-md",
            )}
          >
            <Briefcase className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">Luggage &mdash; {luggage}</span>
            <ChevronDown
              className={cn(
                "h-4 w-4 shrink-0 transition-transform",
                expandedSelector === "luggage" && "rotate-180",
              )}
              aria-hidden="true"
            />
          </button>
          <div
            id="luggage-selector-panel"
            role="region"
            aria-labelledby="luggage-selector-button"
            hidden={expandedSelector !== "luggage"}
            className={cn(
              "rounded-b-md border border-t-0 border-slate-200 bg-white p-4",
              expandedSelector === "luggage" ? "space-y-3" : "hidden",
            )}
          >
            <p className="text-sm text-slate-500">Choose the number of bags.</p>
            <NumberGrid values={luggageOptions} selected={luggage} onSelect={setLuggage} />
          </div>
        </div>

        <div>
          <button
            id="vehicle-selector-button"
            type="button"
            aria-expanded={expandedSelector === "vehicle"}
            aria-controls="vehicle-selector-panel"
            onClick={() =>
              setExpandedSelector((current) => (current === "vehicle" ? null : "vehicle"))
            }
            className={cn(
              "flex min-h-12 w-full items-center gap-3 border border-slate-200 bg-white px-4 text-left font-bold text-navy shadow-sm transition hover:border-navy/40 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2",
              expandedSelector === "vehicle" ? "rounded-t-md" : "rounded-md",
            )}
          >
            <CarFront className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">Vehicle &mdash; {getVehicleLabel(vehicle)}</span>
            <ChevronDown
              className={cn(
                "h-4 w-4 shrink-0 transition-transform",
                expandedSelector === "vehicle" && "rotate-180",
              )}
              aria-hidden="true"
            />
          </button>
          <div
            id="vehicle-selector-panel"
            role="region"
            aria-labelledby="vehicle-selector-button"
            hidden={expandedSelector !== "vehicle"}
            className={cn(
              "rounded-b-md border border-t-0 border-slate-200 bg-white p-4",
              expandedSelector === "vehicle" ? "grid gap-2" : "hidden",
            )}
          >
            {SERVICE_OPTIONS.map((option) => {
              const isDisabled = disallowedVehicles.includes(option.name);
              const isSelected = !isDisabled && vehicle === option.name;

              return (
                <button
                  key={option.name}
                  type="button"
                  onClick={() => {
                    if (option.name !== vehicle) trackTaxiFormStarted();
                    setVehicle(option.name);
                  }}
                  disabled={isDisabled}
                  aria-disabled={isDisabled}
                  aria-pressed={isSelected}
                  className={cn(
                    "flex items-start gap-3 rounded-md border p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2",
                    isSelected
                      ? "border-navy bg-navy/5"
                      : "border-slate-200 bg-white hover:border-navy/40 hover:bg-slate-50",
                    isDisabled &&
                      "cursor-not-allowed border-slate-200 bg-slate-50 opacity-60 hover:border-slate-200 hover:bg-slate-50",
                  )}
                >
                  <span
                    className={cn(
                      "flex h-9 w-9 shrink-0 items-center justify-center rounded-md",
                      isSelected ? "bg-navy text-white" : "bg-slate-100 text-navy",
                      isDisabled && "bg-slate-100 text-slate-400",
                    )}
                  >
                    <CarFront className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        "block font-bold text-navy",
                        isDisabled && "text-slate-400",
                      )}
                    >
                      {option.label}
                    </span>
                    <span
                      className={cn(
                        "mt-1 block text-sm leading-5 text-slate-500",
                        isDisabled && "text-slate-400",
                      )}
                    >
                      {isDisabled
                        ? `Not available for ${passengerCount} passenger${passengerCount === 1 ? "" : "s"}.`
                        : option.detail}
                    </span>
                  </span>
                  {isSelected && <Check className="mt-2 h-4 w-4 text-navy" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="rounded-md border border-slate-200 bg-white p-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-1 gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-navy/8 text-navy">
              <Lock className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="font-bold text-navy">Pre-calculated fare estimate</p>
              <p className="mt-1 text-sm text-slate-500">
                Fare applies to the selected route and options. Changes may need a new fare.
              </p>
            </div>
          </div>
          <Switch
            className="shrink-0"
            checked={fixedPrice}
            onCheckedChange={(checked) => {
              trackTaxiFormStarted();
              setFixedPrice(checked);
            }}
            aria-label="Toggle fixed price"
          />
        </div>
      </div>

      <div>
        <button
          id="driver-notes-button"
          type="button"
          aria-expanded={isDriverNotesOpen}
          aria-controls="driver-notes-panel"
          onClick={() => setIsDriverNotesOpen((isOpen) => !isOpen)}
          className={cn(
            "flex min-h-12 w-full items-center gap-3 border border-slate-200 bg-white px-4 text-left font-bold text-navy shadow-sm transition hover:border-navy/40 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2",
            isDriverNotesOpen ? "rounded-t-md" : "rounded-md",
          )}
        >
          <MessageSquareText className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            {notes.trim() ? "Driver notes added" : "Add driver notes"}
            <span className="ml-1 font-normal text-slate-400">(optional)</span>
          </span>
          <ChevronDown
            className={cn(
              "h-4 w-4 shrink-0 transition-transform",
              isDriverNotesOpen && "rotate-180",
            )}
            aria-hidden="true"
          />
        </button>
        <div
          id="driver-notes-panel"
          role="region"
          aria-labelledby="driver-notes-button"
          hidden={!isDriverNotesOpen}
          className="space-y-2 rounded-b-md border border-t-0 border-slate-200 bg-white p-4"
        >
          <Label htmlFor="driver-notes">Notes for driver</Label>
          <div className="relative">
            <Textarea
              id="driver-notes"
              value={notes}
              maxLength={320}
              onChange={(event) => {
                if (event.target.value.trim()) trackTaxiFormStarted();
                setNotes(event.target.value);
              }}
              placeholder="Notes for driver"
            />
            <MessageSquareText
              className="pointer-events-none absolute bottom-3 right-3 h-5 w-5 text-slate-300"
              aria-hidden="true"
            />
          </div>
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Clock className="h-4 w-4" aria-hidden="true" />
            {charactersLeft} characters left
          </div>
        </div>
      </div>

      <label className="flex items-start gap-3 rounded-md border border-slate-200 bg-white p-4">
        <Checkbox
          checked={legalAccepted}
          onCheckedChange={(checked) => {
            trackTaxiFormStarted();
            setLegalAccepted(checked === true);
          }}
          aria-label="Accept legal terms"
        />
        <span className="text-sm leading-6 text-slate-600">
          I accept the{" "}
          <Link
            className="font-semibold text-navy underline underline-offset-4"
            href="/privacy-policy#collection-statement"
          >
            Collection Statement
          </Link>
          ,{" "}
          <Link className="font-semibold text-navy underline underline-offset-4" href="/privacy-policy">
            Privacy
          </Link>
          ,{" "}
          <Link className="font-semibold text-navy underline underline-offset-4" href="/fare-policy">
            Fare Pricing
          </Link>
          , and{" "}
          <Link
            className="font-semibold text-navy underline underline-offset-4"
            href="/terms-and-conditions"
          >
            T&amp;Cs
          </Link>
          .
        </span>
      </label>
    </div>
  );
}

export function ContactDetailsStep() {
  const contact = useBookingStore((state) => state.contact);
  const setContact = useBookingStore((state) => state.setContact);
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [phoneInput, setPhoneInput] = useState(() =>
    contact.phone.trim().startsWith("+")
      ? contact.phone
      : `${contact.countryCode}${contact.phone ? ` ${contact.phone}` : ""}`,
  );
  const selectedCountry = getSupportedCountry(contact.countryIso);
  const phoneResult = normalizePhoneNumber(phoneInput, selectedCountry);
  const detectedCountry =
    phoneTouched && phoneResult.status === "valid"
      ? countryCallingCodeOptions.find((option) => option.country === phoneResult.countryIso)
      : undefined;

  function handlePhoneChange(value: string) {
    if (value.trim()) trackTaxiFormStarted();
    setPhoneTouched(false);
    setPhoneInput(value);

    const detectedCallingCode = detectInternationalCallingCode(value, contact.countryIso);
    setContact({
      phone: value,
      phoneE164: undefined,
      ...(detectedCallingCode
        ? {
            countryCode: detectedCallingCode.countryCode,
            countryIso: detectedCallingCode.countryIso,
          }
        : {}),
    });
  }

  function handlePhoneBlur() {
    setPhoneTouched(true);
    const result = normalizePhoneNumber(phoneInput, selectedCountry);

    if (result.status === "valid") {
      setPhoneInput(result.e164);
      setContact({
        countryIso: result.countryIso,
        countryCode: result.countryCode,
        phone: result.phone,
        phoneE164: result.e164,
      });
    } else if (result.status === "country-required" && result.countryCode) {
      setContact({
        countryIso: undefined,
        countryCode: result.countryCode,
        phoneE164: undefined,
      });
    }
  }

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="passenger-name">Passenger name</Label>
        <Input
          id="passenger-name"
          value={contact.name}
          onChange={(event) => {
            if (event.target.value.trim()) trackTaxiFormStarted();
            setContact({ name: event.target.value });
          }}
          placeholder="Passenger name"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="contact-number">Contact number</Label>
        <div className="flex gap-2">
          <div className="relative w-[6.5rem] shrink-0">
            <select
              aria-label="Country or calling code"
              value={selectedCountry ?? ""}
              onChange={(event) => {
                const countryIso = getSupportedCountry(event.target.value);
                if (!countryIso) {
                  return;
                }

                trackTaxiFormStarted();

                setPhoneTouched(false);
                const nextCountryCode = getCountryCallingCodeValue(countryIso);
                const detectedCallingCode = detectInternationalCallingCode(
                  phoneInput,
                  contact.countryIso,
                );
                const currentPrefix = detectedCallingCode?.countryCode ?? contact.countryCode;
                const trimmedPhone = phoneInput.trim();
                const internationalPrefix = trimmedPhone.startsWith("00")
                  ? `00${currentPrefix.slice(1)}`
                  : currentPrefix;
                const nationalPhone = trimmedPhone.startsWith(internationalPrefix)
                  ? trimmedPhone.slice(internationalPrefix.length).trim()
                  : contact.phone;
                const nextPhoneInput = `${nextCountryCode}${
                  nationalPhone ? ` ${nationalPhone}` : ""
                }`;

                setPhoneInput(nextPhoneInput);
                setContact({
                  countryIso,
                  countryCode: nextCountryCode,
                  phone: nationalPhone,
                  phoneE164: undefined,
                });
              }}
              className="h-11 w-full appearance-none rounded-md border border-slate-200 bg-white py-2 pl-3 pr-7 text-sm font-semibold text-navy shadow-sm outline-none focus:border-navy focus:ring-2 focus:ring-navy/15"
            >
              {!selectedCountry && (
                <option value="" disabled>
                  🌐 Code
                </option>
              )}
              {countryCallingCodeOptions.map((option) => (
                <option
                  key={option.country}
                  value={option.country}
                  aria-label={`${option.name} ${option.code}`}
                  title={option.name}
                >
                  {option.flag} {option.symbol}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-navy"
              aria-hidden="true"
            />
          </div>
          <div className="min-w-0 flex-1">
            <Input
              id="contact-number"
              inputMode="tel"
              value={phoneInput}
              onChange={(event) => handlePhoneChange(event.target.value)}
              onBlur={handlePhoneBlur}
              placeholder="+61 412 345 678"
              className="min-w-0"
              aria-label="Contact number including country code"
            />
          </div>
        </div>
        {phoneTouched && phoneResult.status === "valid" && (
          <p className="text-xs font-medium text-emerald-700" aria-live="polite">
            Detected: {detectedCountry?.flag ?? "🌐"} {detectedCountry?.symbol}{" "}
            {phoneResult.countryCode} · {phoneResult.e164}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="contact-email">
          Email address{" "}
          <span className="font-normal text-slate-400">(optional)</span>
        </Label>
        <Input
          id="contact-email"
          type="email"
          inputMode="email"
          value={contact.email ?? ""}
          onChange={(event) => {
            if (event.target.value.trim()) trackTaxiFormStarted();
            setContact({ email: event.target.value });
          }}
          placeholder="you@example.com"
        />
      </div>
    </div>
  );
}

export function PaymentReviewStep({
  pricingPreview = null,
  isPreviewing = false,
}: {
  pricingPreview?: BookingPricingPreview | null;
  isPreviewing?: boolean;
}) {
  const routeDistanceKm = useBookingStore((state) => state.routeDistanceKm);
  const routeDurationText = useBookingStore((state) => state.routeDurationText);
  const fixedPrice = useBookingStore((state) => state.fixedPrice);
  const paymentMethod = useBookingStore((state) => state.paymentMethod);
  const bookingType = useBookingStore((state) => state.bookingType);
  const scheduledAt = useBookingStore((state) => state.scheduledAt);
  const vehicle = useBookingStore((state) => state.vehicle);
  const passengerCount = useBookingStore((state) => state.passengerCount);
  const luggage = useBookingStore((state) => state.luggage);
  const babySeat = useBookingStore((state) => state.babySeat);
  const setPaymentMethod = useBookingStore((state) => state.setPaymentMethod);
  const breakdown = calculateFareBreakdown(
    useBookingStore(
      useShallow((state) => ({
        pickup: state.pickup,
        destination: state.destination,
        fixedPrice: state.fixedPrice,
        routeDistanceKm: state.routeDistanceKm,
        vehicle: state.vehicle,
        passengerCount: state.passengerCount,
        luggage: state.luggage,
        babySeat: state.babySeat,
        fareConfig: state.fareConfig,
        bookingType: state.bookingType,
        scheduledAt: state.scheduledAt,
        airportTerminalId: state.airportTerminalId,
      })),
    ),
  );
  const moneyExact = (cents: number) => `$${(cents / 100).toFixed(2)}`;
  const moneyEstimate = (cents: number) => `$${(cents / 100).toFixed(0)}`;
  const estimateLowerCents = pricingPreview?.estimateLowerCents ?? breakdown?.estimateLowerCents;
  const estimateUpperCents = pricingPreview?.estimateUpperCents ?? breakdown?.estimateUpperCents;
  const estimateLabel =
    estimateLowerCents !== undefined && estimateUpperCents !== undefined
      ? `Est. ${moneyEstimate(estimateLowerCents)}–${moneyEstimate(estimateUpperCents)}`
      : "Calculating estimate…";
  const onlinePaymentAvailable = isOnlinePaymentAvailable(bookingType, scheduledAt);
  const passengerLabel = getPassengerLabel(passengerCount, luggage, babySeat);
  const selectedPaymentOption =
    paymentOptions.find((option) => option.method === paymentMethod) ?? paymentOptions[0];
  const SelectedPaymentIcon = selectedPaymentOption.icon;

  return (
    <div className="space-y-5">
      <div className="space-y-3 rounded-md border border-slate-200 bg-white p-4">
        <p className="text-sm font-bold text-navy">Payment option</p>
        <div className="grid gap-2">
          {paymentOptions.map((option) => {
            const isSelected = paymentMethod === option.method;
            const isUnavailable = option.method === "online" && !onlinePaymentAvailable;
            const Icon = option.icon;

            return (
              <button
                key={option.method}
                type="button"
                onClick={() => {
                  if (option.method !== paymentMethod) trackTaxiFormStarted();
                  setPaymentMethod(option.method);
                }}
                disabled={isUnavailable}
                className={cn(
                  "flex items-start gap-3 rounded-md border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-60",
                  isSelected
                    ? "border-navy bg-navy/5"
                    : "border-slate-200 bg-white hover:border-navy/40 hover:bg-slate-50",
                )}
              >
                <span
                  className={cn(
                    "flex h-9 w-9 shrink-0 items-center justify-center rounded-md",
                    isSelected ? "bg-navy text-white" : "bg-slate-100 text-navy",
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2 font-bold text-navy">
                    {option.title}
                    {option.preferred && !isUnavailable && (
                      <span className="rounded-md bg-gold/20 px-2 py-0.5 text-xs text-navy">
                        Preferred
                      </span>
                    )}
                  </span>
                  <span className="mt-1 block text-sm leading-5 text-slate-500">
                    {isUnavailable
                      ? "Online authorization is available only for pickups within the next 6 days. Choose pay to driver or Cabcharge."
                      : option.detail}
                  </span>
                </span>
                {isSelected && <Check className="mt-2 h-4 w-4 text-navy" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-xs leading-5 text-slate-500">
          Review how authorization, driver payment, and releases work in our{" "}
          <Link className="font-bold text-navy underline underline-offset-4" href="/payment-policy">
            Payment policy
          </Link>
          .
        </p>
      </div>

      <div className="rounded-md border-2 border-navy bg-white p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase text-slate-500">Vehicle request</p>
            <h2 className="mt-1 text-lg font-bold text-navy">{getVehicleLabel(vehicle)}</h2>
          </div>
          <div className="flex flex-wrap items-start justify-end gap-2">
            <FarePolicyDisclosure />
            <div className="rounded-md bg-gold/15 px-3 py-1 text-sm font-bold text-navy">
              {estimateLabel}
            </div>
          </div>
        </div>
        <div className="mt-4 grid gap-3 text-sm">
          <div className="flex items-center gap-2 rounded-md bg-slate-50 px-3 py-2 text-slate-600">
            <Users className="h-4 w-4 text-navy" aria-hidden="true" />
            {passengerLabel}
          </div>
          <div className="flex items-center gap-2 rounded-md bg-slate-50 px-3 py-2 text-slate-600">
            <SelectedPaymentIcon className="h-4 w-4 text-navy" aria-hidden="true" />
            {selectedPaymentOption.detail}
          </div>
          <div className="flex items-center gap-2 rounded-md bg-slate-50 px-3 py-2 text-slate-600">
            <Lock className="h-4 w-4 text-navy" aria-hidden="true" />
            {fixedPrice ? "Pre-calculated fare estimate" : "Metered fare estimate"} using the
            current route and options.
          </div>
        </div>
        {breakdown && (
          <dl className="mt-4 space-y-1 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm font-semibold text-slate-700">
            <div className="flex justify-between gap-4">
              <dt>Estimated ride fare</dt>
              <dd>{estimateLabel}</dd>
            </div>
            {paymentMethod === "online" && pricingPreview && (
              <>
                <div className="flex justify-between gap-4">
                  <dt>Online card surcharge ({pricingPreview.onlinePaymentSurchargePercent}%)</dt>
                  <dd>{moneyExact(pricingPreview.onlinePaymentSurchargeCents)}</dd>
                </div>
                <div className="mt-2 flex justify-between gap-4 border-t border-slate-200 pt-2 font-bold text-navy">
                  <dt>Amount authorized online</dt>
                  <dd>{moneyExact(pricingPreview.paymentTotalCents)}</dd>
                </div>
              </>
            )}
            {paymentMethod !== "online" && (
              <p className="pt-2 text-xs font-normal text-slate-500">
                No website online-payment surcharge is added to Pay to Driver or Cabcharge.
              </p>
            )}
            {isPreviewing && <p className="text-xs font-normal text-slate-500">Checking with the server…</p>}
          </dl>
        )}
        {(routeDistanceKm || routeDurationText) && (
          <p className="mt-3 text-sm text-slate-500">
            {routeDistanceKm ? `${routeDistanceKm.toFixed(1)} km` : null}
            {routeDistanceKm && routeDurationText ? " - " : null}
            {routeDurationText}
          </p>
        )}
      </div>
    </div>
  );
}
