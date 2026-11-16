"use client";

import { Accessibility, Baby, CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FareConfigSync } from "@/features/booking/components/fare-config-sync";
import { Header } from "@/features/booking/components/header";
import { SidebarWorkflow } from "@/features/booking/components/sidebar-workflow";
import {
  useBookingStore,
  WHEELCHAIR_VEHICLE_NAME,
} from "@/features/booking/store/booking-store";
import { CompanyFooter } from "@/features/company-content/components/company-website";
import { trackTaxiFormStarted } from "@/features/analytics/client";

export function BookPage() {
  return (
    <div className="flex min-h-[100svh] flex-col bg-backgroundLight">
      <FareConfigSync />
      <Header />
      <main className="min-w-0 flex-1 overflow-x-clip">
        <div className="bg-navy px-4 pb-16 pt-8 text-center sm:pb-20 sm:pt-12">
          <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Book your Sydney taxi
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-white/75 sm:text-base">
            Enter your trip details and send your booking request.
          </p>
        </div>

        <section
          id="booking-form"
          aria-label="Taxi booking form"
          className="relative -mt-9 scroll-mt-24 px-4 pb-12 sm:-mt-12 sm:px-6 sm:pb-16"
        >
          <div className="mx-auto max-w-3xl">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-panel">
              <SidebarWorkflow />
            </div>
            <BookingShortcuts />
          </div>
        </section>
      </main>
      <CompanyFooter />
    </div>
  );
}

function BookingShortcuts() {
  const setBookingType = useBookingStore((state) => state.setBookingType);
  const setAirportMode = useBookingStore((state) => state.setAirportMode);
  const setVehicle = useBookingStore((state) => state.setVehicle);
  const setBabySeat = useBookingStore((state) => state.setBabySeat);

  function apply(change: () => void) {
    trackTaxiFormStarted();
    change();
    scrollToForm();
  }

  return (
    <div className="mt-6 text-center">
      <p className="text-sm font-semibold text-navy">Need something specific?</p>
      <div className="mt-3 flex flex-wrap justify-center gap-3">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() =>
            apply(() => {
              setAirportMode(false);
              setBookingType("later");
            })
          }
        >
          <CalendarClock className="h-4 w-4" aria-hidden="true" />
          Book for later
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => apply(() => setBabySeat(true))}
        >
          <Baby className="h-4 w-4" aria-hidden="true" />
          Baby seat
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => apply(() => setVehicle(WHEELCHAIR_VEHICLE_NAME))}
        >
          <Accessibility className="h-4 w-4" aria-hidden="true" />
          Wheelchair accessible
        </Button>
      </div>
    </div>
  );
}

function scrollToForm() {
  const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  document.getElementById("booking-form")?.scrollIntoView({
    behavior: prefersReduced ? "auto" : "smooth",
    block: "start",
  });
}
