import Link from "next/link";
import { BookingWidgetSection } from "@/components/marketing/booking-widget-section";
import type { Crumb } from "@/components/marketing/breadcrumbs";
import { ImageHero } from "@/components/marketing/image-hero";
import { breadcrumbJsonLd, JsonLd } from "@/components/marketing/json-ld";
import { LandingCtaRow } from "@/components/marketing/landing-cta-row";
import { LandingLayout } from "@/components/marketing/landing-layout";
import { SectionHeading } from "@/components/marketing/section-heading";
import {
  DESTINATION_CATEGORIES,
  DESTINATIONS_PATH,
  destinationCategoryPath,
  destinationPath,
  getDestinationGuide,
  type DestinationGuide,
} from "@/content/seo/destinations";
import { locationPath } from "@/content/seo/locations";
import { getGuidePhoto } from "@/content/seo/guide-photos";
import { AIRPORT_TERMINAL_NOTES, AIRPORT_TERMINALS_CHECKED_ON } from "@/content/seo/airport-terminals";
import { businessInfo } from "@/features/company-content/business-info";

const linkClass = "font-semibold text-navy underline underline-offset-4";
const chipClass = "inline-block rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-navy hover:border-navy";

function GuideChips({ label, guides }: { label: string; guides?: DestinationGuide[] }) {
  if (!guides?.length) return null;

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-navy">{label}</h3>
      <ul className="flex flex-wrap gap-2" aria-label={label}>
        {guides.map((destination) => (
          <li key={destination.slug}>
            <Link className={chipClass} href={destinationPath(destination.slug)}>{destination.name}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function DestinationGuideTemplate({ guide }: { guide: DestinationGuide }) {
  const path = destinationPath(guide.slug);
  const category = DESTINATION_CATEGORIES[guide.category];
  const nearbyGuides = guide.relatedGuides?.map(getDestinationGuide).filter((destination) => destination !== undefined);
  const terminal = AIRPORT_TERMINAL_NOTES[guide.slug];
  const categoryGuides = guide.categoryGuides?.map(getDestinationGuide).filter((destination) => destination !== undefined);
  const trail: Crumb[] = [
    { label: "Home", href: "/" },
    { label: "Destinations", href: DESTINATIONS_PATH },
    { label: category.name, href: destinationCategoryPath(guide.category) },
    { label: guide.name },
  ];

  return (
    <LandingLayout
      hero={
        <ImageHero
          image="nst-areas-sydney-map-aerial"
          photo={guide.photoKey ? getGuidePhoto(guide.photoKey) : undefined}
          eyebrow={guide.locality}
          title={guide.heading}
          description={guide.description}
          actions={guide.regional ? undefined : <LandingCtaRow tone="onDark" bookLabel={guide.slug === "fort-denison" ? "Book a wharf transfer" : undefined} />}
        />
      }
      trail={trail}
    >
      <JsonLd data={breadcrumbJsonLd(trail, path)} />

      <section className="max-w-3xl space-y-4 leading-7 text-slate-600">
        <SectionHeading title="Where to meet your taxi" />
        {guide.meetingPoint && (
          <p className="rounded-xl border border-slate-200 bg-white p-4 font-semibold text-navy">{guide.meetingPoint}</p>
        )}
        <p>{guide.pickup}</p>
        {guide.source && (
          <p><a className={linkClass} href={guide.source.href}>{guide.source.label}</a></p>
        )}
      </section>

      {terminal && (
        <section className="space-y-5">
          <SectionHeading title={terminal.heading} />
          <dl className="grid gap-3 sm:grid-cols-2">
            {terminal.facts.map((fact) => (
              <div key={fact.title} className="rounded-xl border border-slate-200 bg-white p-5">
                <dt className="font-semibold text-navy">{fact.title}</dt>
                <dd className="mt-2 text-sm leading-6 text-slate-600">{fact.text}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm leading-6 text-slate-500">
            From Sydney Airport&rsquo;s published information, checked {AIRPORT_TERMINALS_CHECKED_ON}. Airport rules can change, so follow the signs on the day:{" "}
            {terminal.sources.map((source, index) => (
              <span key={source.href}>
                {index > 0 && " · "}
                <a className={linkClass} href={source.href}>{source.label}</a>
              </span>
            ))}
          </p>
        </section>
      )}

      <section className="max-w-3xl space-y-4 leading-7 text-slate-600">
        <SectionHeading title="Planning your ride and return" />
        <p>{guide.returnAdvice ?? category.description}</p>
        <p>
          Connecting to a flight? Check the{" "}
          <Link className={linkClass} href="/services/airport-taxi-sydney">Sydney Airport taxi guide</Link>
          {" "}for terminal pickup instructions.
        </p>
        {guide.relatedArea && (
          <p>
            See the <Link className={linkClass} href={locationPath(guide.relatedArea.slug)}>{guide.relatedArea.name} taxi guide</Link>
            {" "}for nearby pickups and trip times.
          </p>
        )}
        <GuideChips label="Nearby pickup guides" guides={nearbyGuides} />
        <GuideChips label={`More ${category.name} guides`} guides={categoryGuides} />
      </section>

      {guide.regional ? (
        <section className="max-w-3xl space-y-4 leading-7 text-slate-600">
          <SectionHeading title="Check availability for a regional trip" />
          <p>
            Call <a className={linkClass} href={`tel:${businessInfo.phone}`}>{businessInfo.phoneDisplay}</a>
            {" "}with both addresses and your travel times. Ask dispatch to confirm availability and fare details before making other plans.
          </p>
        </section>
      ) : guide.collection ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <SectionHeading title={`Request your taxi for ${guide.name}`} />
          <p className="mt-3 max-w-2xl leading-7 text-slate-600">
            Share the meeting point, time, passenger count and any accessibility needs when you book.
          </p>
          <LandingCtaRow tone="onLight" className="mt-5" />
        </section>
      ) : (
        <BookingWidgetSection
          heading={guide.slug === "fort-denison" ? "Request a taxi to your mainland wharf" : `Request a taxi for ${guide.name}`}
          description="Enter your pickup point, destination and time. Dispatch reviews the request and confirms the booking when a driver is allocated."
        />
      )}
    </LandingLayout>
  );
}
