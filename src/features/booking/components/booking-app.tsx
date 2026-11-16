"use client";

import { useEffect, useState } from "react";
import { CarFront, Phone, Plane } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CtaBand } from "@/components/marketing/cta-band";
import { FeatureRow } from "@/components/marketing/feature-row";
import { Header } from "@/features/booking/components/header";
import { SiteImage } from "@/components/marketing/site-image";
import { useBookingStore } from "@/features/booking/store/booking-store";
import { businessInfo } from "@/features/company-content/business-info";
import {
  CompanyFooter,
  CompanyMarketingSections,
} from "@/features/company-content/components/company-website";
import { trackContactConversion } from "@/lib/google-ads";
import {
  trackTaxiActivation,
  trackTaxiCallClick,
  trackTaxiFormStarted,
} from "@/features/analytics/client";

// Stripe returns to `/?booking_id=…` (see getReturnUrl in functions/src/index.ts).
// Forward those, and old `#booking-form` links, to the pages that now own them.
const CHECKOUT_RETURN_PARAMS = ["booking_id", "checkout_session_id", "checkout_cancelled"];

export function BookingApp({ children }: { children?: React.ReactNode }) {
  const router = useRouter();

  useEffect(() => {
    const { search, hash } = window.location;
    const params = new URLSearchParams(search);

    if (CHECKOUT_RETURN_PARAMS.some((key) => params.has(key))) {
      router.replace(`/booking-thanks${search}`);
      return;
    }

    if (hash === "#booking-form") {
      router.replace("/book");
    }
  }, [router]);

  return (
    <div className="flex min-h-[100svh] flex-col bg-backgroundLight">
      <Header />
      <main className="flex-1">
        <BookingHero />

        <section className="px-4 py-16 sm:px-6 sm:py-20">
          <div className="mx-auto max-w-6xl space-y-16 sm:space-y-20">
            <CompanyMarketingSections />

            <FeatureRow
              id="fare-estimates"
              image="nst-fare-estimate-detail"
              eyebrow="Fare estimates"
              title="An estimated fare for every booking request"
              body={[
                "Once you send your request, the confirmation page shows an estimated fare range worked out from the route distance, the vehicle and the options you picked.",
                "The estimate covers the route fare, the applicable minimum fare, the airport pickup toll where it applies, and eligible extras. Road tolls, airport parking access, waiting time and cleaning fees sit outside the estimate and may be charged by the driver or operator.",
              ]}
              bullets={[
                "Fare shown as a range, not a single number, because routes and conditions vary",
                "Choose a pre-calculated fare estimate or a metered fare estimate",
                "Night pricing applies inside the evening window set for the service",
              ]}
              reverse
            />

            <p>
              <Link
                href="/fares"
                className="text-sm font-semibold text-navy underline underline-offset-4 transition-colors hover:text-[#073B70]"
              >
                How Sydney taxi fares are calculated
              </Link>
            </p>
          </div>
        </section>

        {children}

        <CtaBand
          title="Ready to book a Sydney taxi?"
          description="Send a booking request online in a couple of minutes, or call and we can confirm your trip directly."
        />
      </main>

      <CompanyFooter />
    </div>
  );
}

const heroButtonBase =
  "inline-flex min-h-14 items-center justify-center gap-2 rounded-md px-8 text-base font-bold uppercase tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-navy md:px-4 lg:px-8";
const heroButtonOutline = `${heroButtonBase} text-white ring-2 ring-inset ring-white hover:bg-white hover:text-navy`;

/** Mobile keeps the sample layout; desktop uses the original photo-backed right column. */
function BookingHero() {
  const router = useRouter();
  const setAirportMode = useBookingStore((state) => state.setAirportMode);
  const setAirportDirection = useBookingStore((state) => state.setAirportDirection);
  const setAirportId = useBookingStore((state) => state.setAirportId);
  const setAirportTerminalId = useBookingStore((state) => state.setAirportTerminalId);
  const [openingAirport, setOpeningAirport] = useState(false);

  function handleBookOnline() {
    trackTaxiActivation();
    router.push("/book");
  }

  function handleAirportBooking() {
    setOpeningAirport(true);
    trackTaxiFormStarted();
    setAirportDirection("pickup");
    setAirportId("sydney");
    setAirportTerminalId(null);
    setAirportMode(true);
    router.push("/book");
  }

  function handleTaxiCall() {
    trackContactConversion();
    trackTaxiCallClick();
  }

  return (
    <section
      id="book"
      className="relative isolate scroll-mt-20 overflow-hidden bg-navy md:flex md:min-h-[560px] md:items-center"
    >
      <link
        rel="preload"
        as="image"
        href="/images/nst-home-harbour-vehicles-mobile.webp"
        media="(max-width: 639px)"
        fetchPriority="high"
      />
      <link
        rel="preload"
        as="image"
        href="/images/nst-home-harbour-vehicles.webp"
        media="(min-width: 640px)"
        fetchPriority="high"
      />
      <div className="mx-auto w-full max-w-6xl md:grid md:grid-cols-[44%_56%] md:px-6 md:py-14 lg:px-8">
        <div className="relative z-10 px-4 pt-5 text-center sm:px-6 sm:pt-8 md:col-start-2 md:row-start-1 md:px-0 md:pt-0 md:text-right">
          <div className="mx-auto max-w-2xl md:mx-0 md:max-w-none">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-gold">
              Sydney taxi booking requests
            </p>
            <h1 className="mt-2 text-[34px] font-bold leading-[1.05] tracking-tight text-white sm:text-[44px] md:mt-3 md:text-[42px] md:leading-[1.15] lg:text-[50px]">
              <span className="block">Sydney Taxi</span>
              <span className="block text-gold">Bookings & Transfers</span>
            </h1>
            <p className="mt-3 text-[15px] leading-[1.45] text-white/95 sm:text-lg md:mt-4 md:leading-7 md:text-white/90">
              Airport Transfers, Local Trips, Maxi Taxis, Wheelchair Accessible, Premium Transfers and More.
              <span className="block">
                Book Online or Call <span className="font-bold text-gold">{businessInfo.phoneDisplay}</span>.
              </span>
            </p>
          </div>
        </div>

        <div className="relative mx-auto aspect-[2/1] w-full max-w-6xl sm:aspect-[12/5] md:absolute md:inset-0 md:-z-20 md:aspect-auto md:max-w-none">
          <SiteImage
            name="nst-home-harbour-vehicles"
            mobileName="nst-home-harbour-vehicles-mobile"
            fill
            priority
            sizes="100vw"
            className="object-bottom md:object-[25%_bottom] lg:object-[center_90%]"
          />
          <div aria-hidden="true" className="absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-navy to-transparent sm:h-16 md:hidden" />
          <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t from-navy to-transparent sm:h-10 md:hidden" />
          <div aria-hidden="true" className="absolute inset-0 hidden bg-gradient-to-l from-navy/90 via-navy/70 to-navy/10 md:block" />
        </div>

        <div className="relative z-10 mx-auto max-w-6xl px-4 pb-5 text-center sm:px-6 sm:pb-8 md:col-start-2 md:row-start-2 md:mx-0 md:mt-8 md:px-0 md:pb-0 md:text-right">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:justify-center md:justify-end">
            <button
              type="button"
              onClick={handleBookOnline}
              className={`${heroButtonBase} bg-white text-navy hover:bg-navy hover:text-white hover:ring-1 hover:ring-inset hover:ring-white`}
            >
              <CarFront className="h-5 w-5 shrink-0" aria-hidden="true" />
              Book online
            </button>
            <button
              type="button"
              onClick={handleAirportBooking}
              disabled={openingAirport}
              aria-busy={openingAirport}
              className={heroButtonOutline}
            >
              <Plane className="h-5 w-5 shrink-0" aria-hidden="true" />
              Airport booking
            </button>
            <a
              href={`tel:${businessInfo.phone}`}
              onClick={handleTaxiCall}
              aria-label={`Call now ${businessInfo.phoneDisplay}`}
              className={`${heroButtonOutline} whitespace-nowrap`}
            >
              <Phone className="h-5 w-5 shrink-0" aria-hidden="true" />
              Call {businessInfo.phoneDisplay}
            </a>
          </div>

          <p className="mx-auto mt-4 max-w-xl text-xs font-medium leading-5 text-white/80 sm:text-sm md:mx-0 md:ml-auto md:mt-6">
            Booking requests are subject to dispatch confirmation and driver availability.
          </p>
        </div>
      </div>
    </section>
  );
}
