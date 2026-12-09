"use client";

import { useEffect, useRef } from "react";
import { FareConfigSync } from "@/features/booking/components/fare-config-sync";
import { SidebarWorkflow } from "@/features/booking/components/sidebar-workflow";
import type { AirportId } from "@/features/booking/lib/locations";
import { useBookingStore } from "@/features/booking/store/booking-store";
import type { AirportDirection, BookingType } from "@/features/booking/types/booking";

export interface BookingPreset {
  /** Must match a SERVICE_OPTIONS name, e.g. "Maxi" or "Wheelchair accessible taxi". */
  vehicle?: string;
  airportDirection?: AirportDirection;
  /** Which airport the airport panel opens on. Defaults to Sydney Airport. */
  airport?: AirportId;
  babySeat?: boolean;
  bookingType?: BookingType;
}

interface BookingWidgetSectionProps {
  preset?: BookingPreset;
  heading?: string;
  description?: string;
}

/**
 * The booking widget, embedded on a landing page.
 *
 * `SidebarWorkflow` reads everything from the booking store, so it only needs
 * `FareConfigSync` mounted alongside it to pick up live fare settings.
 */
export function BookingWidgetSection({
  preset,
  heading = "Send your booking request",
  description = "Enter your trip and send the request, or call us. Dispatch can send your fare after reviewing your trip.",
}: BookingWidgetSectionProps) {
  return (
    <section id="booking-form" className="scroll-mt-24">
      <FareConfigSync />
      <BookingPresetApplier preset={preset} />

      <div className="mx-auto max-w-3xl">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-navy sm:text-3xl">{heading}</h2>
          <p className="mx-auto mt-3 max-w-xl text-base leading-7 text-slate-600">{description}</p>
        </div>

        <div className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-panel">
          <SidebarWorkflow />
        </div>
      </div>
    </section>
  );
}

/**
 * Applies the page's intent to the shared booking draft.
 *
 * The draft persists across pages, so this only runs while the trip is still
 * untouched — it must never overwrite a pickup the customer already entered.
 */
function BookingPresetApplier({ preset }: { preset?: BookingPreset }) {
  const applied = useRef(false);
  const setVehicle = useBookingStore((state) => state.setVehicle);
  const setAirportMode = useBookingStore((state) => state.setAirportMode);
  const setAirportDirection = useBookingStore((state) => state.setAirportDirection);
  const setAirportId = useBookingStore((state) => state.setAirportId);
  const setBabySeat = useBookingStore((state) => state.setBabySeat);
  const setBookingType = useBookingStore((state) => state.setBookingType);

  useEffect(() => {
    if (!preset || applied.current) {
      return;
    }

    applied.current = true;

    if (useBookingStore.getState().pickup !== null) {
      return;
    }

    if (preset.vehicle) {
      setVehicle(preset.vehicle);
    }

    if (preset.airportDirection) {
      setAirportDirection(preset.airportDirection);
      setAirportId(preset.airport ?? "sydney");
      setAirportMode(true);
    }

    if (preset.babySeat) {
      setBabySeat(true);
    }

    if (preset.bookingType) {
      setBookingType(preset.bookingType);
    }
  }, [
    preset,
    setAirportDirection,
    setAirportId,
    setAirportMode,
    setBabySeat,
    setBookingType,
    setVehicle,
  ]);

  return null;
}
