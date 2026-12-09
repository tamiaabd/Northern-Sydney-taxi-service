import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { BookingWidgetSection } from "@/components/marketing/booking-widget-section";
import { CtaBand } from "@/components/marketing/cta-band";
import { FeatureRow } from "@/components/marketing/feature-row";
import { ImageCard } from "@/components/marketing/image-card";
import { ImageHero } from "@/components/marketing/image-hero";
import { LandingCtaRow } from "@/components/marketing/landing-cta-row";
import { LandingLayout } from "@/components/marketing/landing-layout";
import { SectionHeading } from "@/components/marketing/section-heading";
import { fleetVehicles } from "@/content/seo/fleet";

export const metadata: Metadata = pageMetadata(
  "/fleet",
  "Sydney Taxi Vehicles & Maxi Cabs | Northern Silver Taxi",
  "The vehicle types you can request in Sydney — sedan, premium, 7 seater maxi, wheelchair accessible and 11 seater — with passenger capacities and how to choose one.",
);

export default function FleetPage() {
  return (
    <LandingLayout
      hero={
        <ImageHero
          image="nst-fleet-hero-lineup"
          eyebrow="Vehicle types"
          title="Our Vehicle Types — Sedan to 11 Seater"
          description="Five vehicle types can be requested through the booking form. The list narrows automatically as your passenger count rises, so the options you see always fit the group."
          points={["1 to 11 passengers", "Luggage counted separately", "Accessible vehicles on request"]}
          actions={<LandingCtaRow tone="onDark" />}
        />
      }
      trail={[{ label: "Home", href: "/" }, { label: "Vehicle types" }]}
      path="/fleet"
      cta={
        <CtaBand
          title="Not sure which vehicle to pick?"
          description="Enter your passenger and luggage counts and the form rules out anything that will not fit, or call and we can advise."
        />
      }
    >
      <section>
        <SectionHeading
          eyebrow="What you can request"
          title="Vehicle types and capacities"
          description="Capacities below are the passenger numbers the booking form allows for each vehicle."
        />
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {fleetVehicles.map((vehicle) => (
            <ImageCard
              key={vehicle.name}
              image={vehicle.image}
              eyebrow={vehicle.onRequest ? "Confirmed by dispatch" : "Standard option"}
              title={vehicle.headline}
              description={vehicle.description}
              metric={vehicle.capacity}
            />
          ))}
        </div>
      </section>

      <FeatureRow
        id="choosing"
        image="nst-step-choose-vehicle"
        eyebrow="Choosing"
        title="Passengers first, then luggage"
        body={[
          "Set the passenger count before you choose a vehicle. Options that cannot carry that many people are greyed out with a note, so you cannot accidentally book a sedan for six.",
          "Luggage is counted separately, from 0 to 7. A group that fits a maxi on headcount may still need the 11 seater once a full set of suitcases is added, so count the bags honestly.",
        ]}
        bullets={[
          "Sedan and Premium — up to 4 passengers",
          "Maxi — up to 7 passengers",
          "11 seater — the option that remains available at 8 or more",
        ]}
        reverse
      />

      <FeatureRow
        id="on-request"
        image="nst-fleet-accessible-van"
        eyebrow="On request"
        title="Accessible vehicles and the 11 seater"
        body={[
          "Wheelchair accessible vehicles and the 11 seater are a smaller part of any Sydney fleet. Selecting one sends a request, and dispatch confirms availability after the booking is received rather than at the moment you submit.",
          "Booking ahead gives more room to arrange one. Northern Silver Taxi Sydney is a booking and dispatch service — we arrange a licensed driver, and the driver operates the vehicle.",
        ]}
        bullets={[
          "Request these vehicle types as far ahead as you can",
          "Advance bookings can be placed up to 90 days out",
          "Add access details in the notes field",
        ]}
      />

      <BookingWidgetSection
        heading="Pick a vehicle and send your request"
        description="Enter your trip and passenger count, and the vehicle list narrows to what fits."
      />
    </LandingLayout>
  );
}
