import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import Link from "next/link";
import { BookingWidgetSection } from "@/components/marketing/booking-widget-section";
import { CtaBand } from "@/components/marketing/cta-band";
import { FeatureRow } from "@/components/marketing/feature-row";
import { ImageHero } from "@/components/marketing/image-hero";
import { LandingCtaRow } from "@/components/marketing/landing-cta-row";
import { LandingLayout } from "@/components/marketing/landing-layout";
import { SectionHeading } from "@/components/marketing/section-heading";

export const metadata: Metadata = pageMetadata(
  "/how-it-works",
  "How to Book a Taxi in Sydney | Northern Silver Taxi Sydney",
  "How booking works — enter your pickup and destination, choose a vehicle and timing, then send the request or call. What happens after you submit, explained.",
);

export default function HowItWorksPage() {
  return (
    <LandingLayout
      hero={
        <ImageHero
          image="nst-services-hub-header"
          eyebrow="How it works"
          title="How Booking Works — Three Steps"
          description="From entering an address to a driver arriving, here is what happens at each stage and what you will be asked for."
          points={["One simple form", "Fare details from dispatch", "Cancel until completed"]}
          actions={<LandingCtaRow tone="onDark" />}
        />
      }
      trail={[{ label: "Home", href: "/" }, { label: "How it works" }]}
      path="/how-it-works"
      cta={
        <CtaBand
          title="Ready to try it?"
          description="The whole thing takes a couple of minutes, and nothing is charged until a completed ride is marked off."
        />
      }
    >
      <FeatureRow
        id="step-one"
        image="nst-step-enter-addresses"
        eyebrow="Step 1"
        title="Enter your pickup and destination"
        body={[
          "Type an address and pick it from the suggestions, drop a pin on the map, or use your current location. If the trip starts or ends at Sydney Airport or Western Sydney Airport, open the airport panel, pick the airport and choose your terminal instead — the address fills itself in.",
          "You can add stops along the way, up to five points in total including the pickup. The route is calculated across every leg as you go.",
        ]}
        bullets={[
          "Address search, map pin, or current location",
          "Airport panel for Sydney T1, T2, T3 and Western Sydney Airport",
          "Up to five points on one booking",
        ]}
      />

      <FeatureRow
        id="step-two"
        image="nst-step-choose-vehicle"
        eyebrow="Step 2"
        title="Choose your vehicle, timing and details"
        body={[
          "Pick Book for Now or set a date and time up to 90 days ahead. Set the passenger and luggage counts, and the vehicle list narrows to what fits. Add a baby seat or request a wheelchair accessible vehicle here if you need one.",
          "Then add your name, contact number and email, plus any notes for the driver — a gate code, a meeting point, a kerbside bay. Accepting the collection statement, privacy, fare pricing and terms is required before the request can be sent.",
        ]}
        bullets={[
          "Book now or schedule up to 90 days ahead",
          "Passengers 1 to 11, luggage 0 to 7",
          "Notes field for anything the driver should know",
        ]}
        reverse
      />

      <FeatureRow
        id="step-three"
        image="nst-step-driver-arrives"
        eyebrow="Step 3"
        title="Choose payment and send the request"
        body={[
          "Pick how you will pay from the dropdown — Pay to driver is selected by default, or choose online card or Cabcharge. If you pay online by card, the exact amount including the website card surcharge is shown on the secure payment page before anything is authorised.",
          "Send the request to get your booking reference. Dispatch can send your fare by SMS or email. Taxi details and an estimated arrival time follow once the job is allocated. Booking requests can be sent anytime, and dispatch confirmation depends on availability.",
        ]}
        bullets={[
          "Online card, pay to driver, or Cabcharge",
          "Card amounts are authorised, then captured only after a completed ride",
          "Cancel an eligible booking from the status screen at any point before completion",
        ]}
      />

      <section id="after" className="scroll-mt-24">
        <SectionHeading
          eyebrow="After you submit"
          title="What happens next"
          description="Your booking moves through a small number of states, and the status screen shows where it is."
        />
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              title: "Booking requested",
              text: "The request has reached dispatch and is waiting to be allocated to a driver.",
            },
            {
              title: "Booking accepted",
              text: "A driver has been arranged. Taxi details and an estimated arrival time are sent to you.",
            },
            {
              title: "Booking completed",
              text: "The ride is finished. This is the point at which an online card authorisation is captured.",
            },
            {
              title: "Set for later",
              text: "Advance bookings sit as scheduled until their pickup date comes around.",
            },
            {
              title: "Cancelled",
              text: "You cancelled, or the request could not be filled. An uncaptured card authorisation is released.",
            },
            {
              title: "Need a change?",
              text: "Call us with your booking reference. Changes to a submitted request are handled over the phone.",
            },
          ].map((item) => (
            <div key={item.title} className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="font-bold text-navy">{item.title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{item.text}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-sm leading-6 text-slate-600">
          See the{" "}
          <Link
            href="/cancellation-policy"
            className="font-semibold text-navy underline underline-offset-4 hover:text-[#073B70]"
          >
            cancellation policy
          </Link>{" "}
          and{" "}
          <Link
            href="/refund-policy"
            className="font-semibold text-navy underline underline-offset-4 hover:text-[#073B70]"
          >
            refund policy
          </Link>{" "}
          for the full rules.
        </p>
      </section>

      <BookingWidgetSection
        heading="Try it now"
        description="Enter a pickup and destination and fill in the form — nothing is sent until you submit."
      />
    </LandingLayout>
  );
}
