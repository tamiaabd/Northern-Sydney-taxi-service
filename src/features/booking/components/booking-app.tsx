"use client";

import { useEffect } from "react";
import { Accessibility, Baby, CalendarClock, CarFront, Phone, Plane } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FareConfigSync } from "@/features/booking/components/fare-config-sync";
import { Header } from "@/features/booking/components/header";
import { SidebarWorkflow } from "@/features/booking/components/sidebar-workflow";
import {
  useBookingStore,
  WHEELCHAIR_VEHICLE_NAME,
} from "@/features/booking/store/booking-store";
import { verifyPurchaseConversionCheckout } from "@/features/booking/lib/booking-service";
import { businessInfo } from "@/features/company-content/business-info";
import {
  CompanyFooter,
  CompanyMarketingSections,
} from "@/features/company-content/components/company-website";
import { firePurchaseConversionOnCheckoutReturn, trackContactConversion } from "@/lib/google-ads";
import {
  trackTaxiActivation,
  trackTaxiCallClick,
  trackTaxiFormStarted,
} from "@/features/analytics/client";

export function BookingApp() {
  useEffect(() => {
    // Only a server-verified Stripe authorization/capture may count as a purchase.
    void firePurchaseConversionOnCheckoutReturn(verifyPurchaseConversionCheckout);
  }, []);

  return (
    <div className="min-h-screen bg-backgroundLight">
      <FareConfigSync />
      <Header />
      <main>
        <BookingHero />

        <section id="booking-form" className="scroll-mt-24 px-4 pb-6 sm:px-6">
          <div className="mx-auto max-w-3xl">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-panel">
              <SidebarWorkflow />
            </div>
          </div>
        </section>

        <section className="px-4 py-16 sm:px-6 sm:py-20">
          <div className="mx-auto max-w-6xl">
            <CompanyMarketingSections />
          </div>
        </section>
      </main>

      <CompanyFooter />
    </div>
  );
}

function BookingHero() {
  const setStep = useBookingStore((state) => state.setStep);
  const setAirportMode = useBookingStore((state) => state.setAirportMode);
  const setAirportDirection = useBookingStore((state) => state.setAirportDirection);
  const setAirportTerminalId = useBookingStore((state) => state.setAirportTerminalId);

  function handleAirportBooking() {
    trackTaxiFormStarted();
    setStep(1);
    setAirportDirection("pickup");
    setAirportTerminalId(null);
    setAirportMode(true);
    scrollToBookingForm();
  }

  function handleBookOnline() {
    trackTaxiActivation();
    scrollToBookingForm();
  }

  function handleTaxiCall() {
    trackContactConversion();
    trackTaxiCallClick();
  }

  return (
    <section
      id="book"
      className="scroll-mt-20 bg-gradient-to-b from-white to-backgroundLight px-4 pb-8 pt-10 text-center sm:px-6 sm:pt-14"
    >
      <div className="mx-auto max-w-3xl">
        <h1 className="text-3xl font-bold leading-tight text-navy sm:text-4xl lg:text-5xl">
          {businessInfo.name}
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-slate-600 sm:text-lg">
          Northern Silver Taxi Sydney is a Sydney taxi booking &amp; dispatch service — book online or
          by phone and we arrange a licensed driver for your trip. Airport, local, maxi and
          wheelchair-accessible taxis across the Sydney metro area.
        </p>

        <div className="mt-7 flex justify-center">
          <a
            href={`tel:${businessInfo.phone}`}
            onClick={handleTaxiCall}
            aria-label={`Call now ${businessInfo.phoneDisplay}`}
            className="animate-call-pulse inline-flex h-14 items-center justify-center gap-3 rounded-full bg-yellow-400 px-7 text-lg font-bold text-navy shadow-lg transition hover:scale-[1.02] hover:bg-yellow-600 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2 sm:h-16 sm:px-9 sm:text-xl"
          >
            <Phone className="h-6 w-6 shrink-0" aria-hidden="true" />
            Call Now: {businessInfo.phoneDisplay}
          </a>
        </div>

        <div className="mx-auto mt-4 grid w-full max-w-xl grid-cols-2 gap-2 sm:gap-3">
          <button
            type="button"
            onClick={handleBookOnline}
            aria-label="Book a taxi now"
            className="inline-flex h-14 min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-navy px-2 text-xs font-bold text-white shadow-lg transition hover:scale-[1.02] hover:bg-[#073B70] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2 min-[360px]:gap-2 min-[360px]:text-sm sm:h-16 sm:gap-3 sm:px-5 sm:text-lg"
          >
            <CarFront className="h-4 w-4 shrink-0 min-[360px]:h-5 min-[360px]:w-5 sm:h-6 sm:w-6" aria-hidden="true" />
            Book online
          </button>
          <button
            type="button"
            onClick={handleAirportBooking}
            aria-label="Book an airport pickup or drop-off"
            className="inline-flex h-14 min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border-2 border-navy bg-transparent px-2 text-xs font-bold text-navy shadow-sm transition hover:scale-[1.02] hover:bg-navy hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2 min-[360px]:gap-2 min-[360px]:text-sm sm:h-16 sm:gap-3 sm:px-5 sm:text-lg"
          >
            <Plane className="h-4 w-4 shrink-0 min-[360px]:h-5 min-[360px]:w-5 sm:h-6 sm:w-6" aria-hidden="true" />
            Airport booking
          </button>
        </div>

        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <BookingShortcutButtons />
        </div>

        <p className="mx-auto mt-6 max-w-xl text-sm font-medium text-slate-500">
          Sydney Taxi Booking Requests
          <span className="px-2 text-slate-300">•</span>
          Clear Fare Estimate
        </p>
      </div>
    </section>
  );
}

function scrollToBookingForm() {
  if (typeof document === "undefined") {
    return;
  }

  const prefersReduced =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  document.getElementById("booking-form")?.scrollIntoView({
    behavior: prefersReduced ? "auto" : "smooth",
    block: "start",
  });
}

function BookingShortcutButtons() {
  const setStep = useBookingStore((state) => state.setStep);
  const setBookingType = useBookingStore((state) => state.setBookingType);
  const setAirportMode = useBookingStore((state) => state.setAirportMode);
  const setVehicle = useBookingStore((state) => state.setVehicle);
  const setBabySeat = useBookingStore((state) => state.setBabySeat);

  function handleFutureBooking() {
    trackTaxiFormStarted();
    setStep(1);
    setAirportMode(false);
    setBookingType("later");
    scrollToBookingForm();
  }

  function handleBabySeat() {
    trackTaxiFormStarted();
    setStep(1);
    setAirportMode(false);
    setBabySeat(true);
    scrollToBookingForm();
  }

  function handleWheelchair() {
    trackTaxiFormStarted();
    setStep(1);
    setAirportMode(false);
    setVehicle(WHEELCHAIR_VEHICLE_NAME);
    scrollToBookingForm();
  }

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={handleFutureBooking}
        aria-label="Schedule a future booking"
      >
        <CalendarClock className="h-4 w-4" aria-hidden="true" />
        Future Booking
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="border-slate-300"
        onClick={handleBabySeat}
        aria-label="Add a baby seat to your booking"
      >
        <Baby className="h-4 w-4" aria-hidden="true" />
        Baby Seat
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={handleWheelchair}
        aria-label="Request a wheelchair accessible taxi"
      >
        <Accessibility className="h-4 w-4" aria-hidden="true" />
        Wheel Chair
      </Button>
    </>
  );
}
