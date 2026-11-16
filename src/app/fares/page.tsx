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
import {
  DEFAULT_AIRPORT_DROPOFF_MINIMUM_FARE,
  DEFAULT_AIRPORT_PICKUP_MINIMUM_FARE,
  DEFAULT_AIRPORT_PICKUP_TOLL,
  DEFAULT_EVENING_END_TIME,
  DEFAULT_EVENING_START_TIME,
  DEFAULT_EVENING_SURCHARGE_PERCENT,
  DEFAULT_STANDARD_MINIMUM_FARE,
} from "@/features/booking/lib/fare-config";

export const metadata: Metadata = pageMetadata(
  "/fares",
  "Sydney Taxi Fare Estimates | Northern Silver Taxi Sydney",
  "How Sydney taxi fare estimates are worked out — distance, minimum fares, night pricing, airport tolls and extras. Every booking request comes with an estimated fare.",
);

// Sourced from the live pricing engine so this page cannot drift from the form.
// Minimums, night pricing and the airport toll are admin-configurable, so they are
// presented as current settings rather than fixed prices.
const fareRows = [
  { label: "Standard minimum fare", value: `$${DEFAULT_STANDARD_MINIMUM_FARE.toFixed(2)}` },
  {
    label: "Airport pickup minimum fare",
    value: `$${DEFAULT_AIRPORT_PICKUP_MINIMUM_FARE.toFixed(2)}`,
  },
  {
    label: "Airport drop-off minimum fare",
    value: `$${DEFAULT_AIRPORT_DROPOFF_MINIMUM_FARE.toFixed(2)}`,
  },
  { label: "Airport pickup toll", value: `$${DEFAULT_AIRPORT_PICKUP_TOLL.toFixed(2)}` },
  {
    label: "Night pricing",
    value: `${DEFAULT_EVENING_SURCHARGE_PERCENT}% between ${DEFAULT_EVENING_START_TIME} and ${DEFAULT_EVENING_END_TIME}`,
  },
  { label: "Baby seat", value: "$12.00" },
];

const distanceBands = [
  { band: "Under 12 km", detail: "Short trips across a suburb or into a nearby centre." },
  { band: "12 km to 20 km", detail: "The reference band — no distance adjustment is applied." },
  { band: "Over 20 km to 35 km", detail: "Cross-city runs and most airport trips." },
  { band: "Over 35 km to 60 km", detail: "Outer metropolitan trips." },
  { band: "Over 60 km", detail: "Long-distance journeys beyond the metro area." },
];

export default function FaresPage() {
  return (
    <LandingLayout
      hero={
        <ImageHero
          image="nst-fares-hero-route-ahead"
          eyebrow="Fare estimates"
          title="Sydney Taxi Fare Estimates — How Your Fare Is Calculated"
          description="Every booking request comes with an estimated fare, shown once the request is sent. This page explains what goes into that number, and what sits outside it."
          points={["Estimate with every request", "Distance-based", "One simple booking form"]}
          actions={<LandingCtaRow tone="onDark" />}
        />
      }
      trail={[{ label: "Home", href: "/" }, { label: "Fares" }]}
      cta={
        <CtaBand
          title="Want a figure for your own trip?"
          description="Send a booking request and the estimated fare for your route appears on the confirmation page."
        />
      }
    >
      <section>
        <SectionHeading
          eyebrow="The calculation"
          title="What goes into a Sydney taxi fare estimate"
          description="The estimate is built up in a fixed order, so the same trip always produces the same figure."
        />
        <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              step: "1",
              title: "Route distance",
              text: "The form calculates the driving distance across every leg of your trip, including any stops you added.",
            },
            {
              step: "2",
              title: "Distance fare",
              text: "A base fare of $12.40 plus $3.35 per kilometre, plus a booking fee. A pre-calculated fare estimate carries a slightly higher booking fee and a small buffer.",
            },
            {
              step: "3",
              title: "Vehicle",
              text: "The vehicle you choose applies a price multiplier. A sedan is the baseline; larger and specialised vehicles cost more to run and are priced accordingly.",
            },
            {
              step: "4",
              title: "Extras",
              text: "A baby seat adds a fixed surcharge. Extra passengers beyond those included with a maxi or 11 seater each add a further share of the distance fare.",
            },
            {
              step: "5",
              title: "Distance band",
              text: "One adjustment is applied for the band your trip falls into. Only ever one — bands are not stacked.",
            },
            {
              step: "6",
              title: "Minimum, then night pricing",
              text: "The applicable minimum fare is enforced, then night pricing is added once if your pickup time falls inside the evening window.",
            },
          ].map((item) => (
            <li key={item.step} className="rounded-xl border border-slate-200 bg-white p-5">
              <span className="flex h-9 w-9 items-center justify-center rounded-md bg-navy text-sm font-bold text-white">
                {item.step}
              </span>
              <h3 className="mt-4 text-lg font-bold text-navy">{item.title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{item.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <FeatureRow
        id="fare-range"
        image="nst-why-fare-clarity"
        eyebrow="Why a range"
        title="The fare is shown as a range, not a single number"
        body={[
          "Routes, traffic and conditions vary, so the confirmation page shows an estimated range centred on the calculated fare rather than pretending to a precision it does not have. Under $50 the range is rounded to the nearest dollar; above that, to the nearest five dollars.",
          "If you pay online by card, the exact amount to the cent, including the website card surcharge, is shown on the secure payment page before anything is authorised.",
        ]}
        bullets={[
          "Estimates are display figures, not a quote assigned to a distance band",
          "Changing the route or options may produce a new fare",
          "The exact card amount is always confirmed before authorisation",
        ]}
      />

      <section id="current-settings" className="scroll-mt-24">
        <SectionHeading
          eyebrow="Current settings"
          title="Minimum fares, night pricing and the airport toll"
          description="These are the settings currently applied. They are configurable and can change — the estimate shown when you send your booking request is always the authoritative figure for your trip."
        />
        <div className="mt-8 overflow-hidden rounded-xl border border-slate-200 bg-white">
          <dl className="divide-y divide-slate-200">
            {fareRows.map((row) => (
              <div
                key={row.label}
                className="flex flex-wrap items-baseline justify-between gap-2 px-5 py-4"
              >
                <dt className="text-sm font-semibold text-navy">{row.label}</dt>
                <dd className="text-sm font-bold text-slate-700">{row.value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <p className="mt-4 text-sm leading-6 text-slate-600">
          Night pricing is applied once, after the minimum fare, and never per stop. The airport
          pickup toll applies only when the airport is where you are collected. Full detail is on the{" "}
          <Link
            href="/fare-policy"
            className="font-semibold text-navy underline underline-offset-4 hover:text-[#073B70]"
          >
            fare pricing policy
          </Link>{" "}
          page.
        </p>
      </section>

      <FeatureRow
        id="distance-bands"
        image="nst-fares-distance-bands"
        eyebrow="Distance bands"
        title="One adjustment for the distance band your trip falls into"
        body={[
          "Trips are grouped into five distance bands. Exactly one band adjustment is applied to a fare — they are never combined. The 12 to 20 kilometre band is the reference point and carries no adjustment.",
        ]}
        bullets={distanceBands.map((entry) => `${entry.band} — ${entry.detail}`)}
        reverse
      />

      <FeatureRow
        id="night-pricing"
        image="nst-fares-night-surcharge"
        eyebrow="Night pricing"
        title="Evening and overnight trips"
        body={[
          `Night pricing currently adds ${DEFAULT_EVENING_SURCHARGE_PERCENT}% to trips with a pickup time between ${DEFAULT_EVENING_START_TIME} and ${DEFAULT_EVENING_END_TIME}, Sydney time. It is calculated on the fare after the minimum has been applied, and added once.`,
          "For a booking placed for later, the surcharge is decided by the pickup time you set, not the time you send the request. That means an advance booking made in the afternoon for a 5am airport run is priced as a night trip.",
        ]}
      />

      <section id="not-included" className="scroll-mt-24">
        <SectionHeading
          eyebrow="Outside the estimate"
          title="What the estimate does not cover"
          description="These are charged by the driver or operator, not by us, so they cannot be included in a booking estimate."
        />
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h3 className="font-bold text-navy">Included in the estimate</h3>
            <ul className="mt-3 grid gap-2 text-sm leading-6 text-slate-600">
              <li>Route fare for every leg of the trip</li>
              <li>The applicable minimum fare</li>
              <li>Airport pickup toll, where it applies</li>
              <li>Eligible extras such as a baby seat and extra passengers</li>
            </ul>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-5">
            <h3 className="font-bold text-navy">Not included</h3>
            <ul className="mt-3 grid gap-2 text-sm leading-6 text-slate-700">
              <li>Road tolls</li>
              <li>Airport and car park access charges</li>
              <li>Waiting time</li>
              <li>Cleaning fees</li>
            </ul>
          </div>
        </div>
        <p className="mt-4 text-sm leading-6 text-slate-600">
          Paying online by card adds a website card surcharge, which is disclosed in full before you
          authorise anything. See the{" "}
          <Link
            href="/payment-policy"
            className="font-semibold text-navy underline underline-offset-4 hover:text-[#073B70]"
          >
            payment policy
          </Link>{" "}
          for how authorisation and capture work.
        </p>
      </section>

      <BookingWidgetSection
        heading="Get a fare estimate for your trip"
        description="Enter your pickup and destination to see the estimated range for your route and vehicle."
      />
    </LandingLayout>
  );
}
