import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { BookingWidgetSection } from "@/components/marketing/booking-widget-section";
import type { Crumb } from "@/components/marketing/breadcrumbs";
import { CtaBand } from "@/components/marketing/cta-band";
import { ImageHero } from "@/components/marketing/image-hero";
import { JsonLd, breadcrumbJsonLd, taxiServiceJsonLd } from "@/components/marketing/json-ld";
import { LandingCtaRow } from "@/components/marketing/landing-cta-row";
import { LandingLayout } from "@/components/marketing/landing-layout";
import { SectionHeading } from "@/components/marketing/section-heading";
import { DESTINATION_GUIDES, DESTINATIONS_PATH, destinationPath } from "@/content/seo/destinations";
import { getGuidePhoto } from "@/content/seo/guide-photos";
import {
  LOCATIONS_PATH,
  REGIONS,
  SUBURB_GUIDE_GROUPS,
  TRIP_DESTINATION_LABELS,
  distancesMeasuredOn,
  fillTripTokens,
  findSuburbByName,
  getRegion,
  getTrip,
  locationPath,
  placeInSentence,
  suburbsInRegion,
  tripMinutesRange,
  tripOrigins,
  type RegionPage,
  type SuburbPage,
} from "@/content/seo/locations";
import { businessInfo, serviceLinks } from "@/features/company-content/business-info";

const linkCardClass =
  "group flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm font-semibold text-navy transition-colors hover:border-navy/40 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2";

function LinkCard({ href, label, detail }: { href: string; label: string; detail?: string }) {
  return (
    <Link href={href} className={linkCardClass}>
      <span>
        {label}
        {detail && <span className="mt-1 block text-xs font-medium text-slate-500">{detail}</span>}
      </span>
      <ArrowRight
        className="h-4 w-4 shrink-0 text-gold transition-transform group-hover:translate-x-0.5"
        aria-hidden="true"
      />
    </Link>
  );
}

/** Area names as a list, linking the ones that have their own page. */
function AreaList({ names }: { names: string[] }) {
  return (
    <ul className="mt-6 flex flex-wrap gap-2">
      {names.map((name) => {
        const page = findSuburbByName(name);
        return (
          <li key={name}>
            {page ? (
              <Link
                href={locationPath(page.slug)}
                className="inline-flex rounded-full border border-navy/30 bg-white px-3 py-1.5 text-sm font-semibold text-navy transition-colors hover:border-navy hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
              >
                {name}
              </Link>
            ) : (
              <span className="inline-flex rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-600">
                {name}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function ServiceLinks() {
  return (
    <section>
      <SectionHeading eyebrow="Services" title="Booking something specific?" />
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {serviceLinks.map((link) => (
          <LinkCard key={link.href} href={link.href} label={link.label} />
        ))}
      </div>
    </section>
  );
}

function NearbyDestinationLinks({ areaSlug }: { areaSlug: string }) {
  const guides = DESTINATION_GUIDES.filter((guide) => guide.relatedArea?.slug === areaSlug);
  if (!guides.length) return null;

  return (
    <section>
      <SectionHeading title="Taxi pickup guides" />
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        {guides.map((guide) => (
          <LinkCard key={guide.slug} href={destinationPath(guide.slug)} label={guide.heading} />
        ))}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------- trip times

const tableWrapClass = "mt-6 overflow-x-auto rounded-2xl border border-slate-200 bg-white";
const headClass = "bg-slate-50 text-xs uppercase tracking-wide text-slate-500";
const cellClass = "px-3 py-3 sm:px-4";

function MeasuredNote({ from, slug }: { from: string; slug?: string }) {
  return (
    <p className="mt-3 text-xs text-slate-500">
      {`Road distances from ${from}. Sydney Airport uses the nearer of T1 and T2, the CBD uses Town Hall station, and Parramatta uses Parramatta station. Travel times estimated with Google Maps on ${distancesMeasuredOn(slug)}.`}
    </p>
  );
}

/** One suburb: a row per destination, with off-peak and peak minutes. */
function SuburbTripTimes({ page }: { page: SuburbPage }) {
  return (
    <section>
      <SectionHeading
        eyebrow="Trip times"
        title={`Typical taxi trips from ${page.name}`}
        description="Measured by road on a weekday, late morning and in the 8am peak. Your route, the time of day and traffic will change it — the booking form calculates your actual trip."
      />
      <div className={tableWrapClass}>
        <table className="w-full text-left text-sm">
          <thead className={headClass}>
            <tr>
              <th scope="col" className={`${cellClass} font-semibold`}>To</th>
              <th scope="col" className={`${cellClass} font-semibold`}>Distance</th>
              <th scope="col" className={`${cellClass} font-semibold`}>Off-peak</th>
              <th scope="col" className={`${cellClass} font-semibold`}>Morning peak</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-slate-700">
            {page.trips.map((destination) => {
              const trip = getTrip(page.slug, destination);
              return (
                <tr key={destination}>
                  <th scope="row" className={`${cellClass} font-semibold text-navy`}>
                    {TRIP_DESTINATION_LABELS[destination]}
                  </th>
                  <td className={cellClass}>{trip.km.toFixed(1)} km</td>
                  <td className={cellClass}>{Math.max(5, trip.offPeakMin)} min</td>
                  <td className={cellClass}>{Math.max(5, trip.peakMin)} min</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <MeasuredNote from={`central ${page.name}`} slug={page.slug} />
    </section>
  );
}

/** A multi-suburb area: a row per town centre, a column per destination. */
function CentreTripTimes({ page }: { page: SuburbPage }) {
  return (
    <section>
      <SectionHeading
        eyebrow="Trip times"
        title={`Typical taxi trips across ${placeInSentence(page)}`}
        description="The area is large, so trips are measured from several town centres on a weekday. Ranges cover late morning to the 8am peak; the booking form calculates your actual trip."
      />
      <div className={tableWrapClass}>
        <table className="w-full text-left text-sm">
          <thead className={headClass}>
            <tr>
              <th scope="col" className={`${cellClass} font-semibold`}>From</th>
              {page.trips.map((destination) => (
                <th key={destination} scope="col" className={`${cellClass} font-semibold`}>
                  To {TRIP_DESTINATION_LABELS[destination]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-slate-700">
            {tripOrigins(page).map((centre) => (
              <tr key={centre.slug}>
                <th scope="row" className={`${cellClass} font-semibold text-navy`}>
                  {centre.name}
                </th>
                {page.trips.map((destination) => {
                  const trip = getTrip(centre.slug, destination);
                  return (
                    <td key={destination} className={cellClass}>
                      {trip.km.toFixed(1)} km
                      <span className="block text-xs text-slate-500">
                        {tripMinutesRange(trip)} min
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <MeasuredNote from="each town centre" />
    </section>
  );
}

// ------------------------------------------------------------------ suburb page

export function SuburbPageTemplate({ page }: { page: SuburbPage }) {
  const region = getRegion(page.region);
  const path = locationPath(page.slug);
  const place = placeInSentence(page);
  const origins = tripOrigins(page);
  const firstTrip = getTrip(origins[0].slug, page.trips[0]);
  const firstDestination = TRIP_DESTINATION_LABELS[page.trips[0]];
  const firstTripLabel = page.centres
    ? `About ${Math.round(firstTrip.km)} km from ${origins[0].name} to ${firstDestination}`
    : `About ${Math.round(firstTrip.km)} km to ${firstDestination}`;
  const localGroups = SUBURB_GUIDE_GROUPS.filter(({ name }) =>
    (page.slug === "northern-beaches" && name === "Northern Beaches") ||
    (page.slug === "sydney-cbd" && name === "Sydney CBD and surrounds"),
  );
  const localParent = page.guideGroup === "Northern Beaches" ? { label: "Northern Beaches", href: locationPath("northern-beaches") }
    : page.guideGroup === "Sydney CBD and surrounds" ? { label: "Sydney CBD", href: locationPath("sydney-cbd") }
    : { label: region.name, href: locationPath(region.slug) };
  const trail: Crumb[] = [
    { label: "Home", href: "/" },
    { label: "Areas we cover", href: LOCATIONS_PATH },
    localParent,
    { label: page.name },
  ];

  return (
    <LandingLayout
      hero={
        <ImageHero
          image={region.heroImage}
          photo={page.guideGroup ? getGuidePhoto(page.photoKey ?? page.slug) : undefined}
          eyebrow={page.postcode ? `${page.name} NSW ${page.postcode}` : `${page.name}, Sydney`}
          title={`Book Your ${page.name} Taxi`}
          description={page.heroDescription}
          points={[
            firstTripLabel,
            "Fare details from dispatch",
            "Book online or by phone",
          ]}
          actions={<LandingCtaRow tone="onDark" />}
        />
      }
      trail={trail}
      cta={
        <CtaBand
          title={`Need a taxi in ${place}?`}
          description="Call us to book, or send the request online. Dispatch confirms the booking once a driver is allocated."
        />
      }
    >
      <JsonLd data={breadcrumbJsonLd(trail, path)} />
      <JsonLd data={taxiServiceJsonLd(page.name, path)} />

      <section>
        <SectionHeading eyebrow={region.name} title={`Taxi bookings in ${place}`} />
        <div className="mt-4 max-w-3xl space-y-4 text-base leading-7 text-slate-600">
          {page.intro.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
        <p className="mt-4 max-w-3xl text-base leading-7 text-slate-600">
          For {page.name} taxi bookings, call {businessInfo.name} on{" "}
          <a href={`tel:${businessInfo.phone}`} className="font-semibold text-navy underline underline-offset-4">{businessInfo.phoneDisplay}</a>
          {" "}or <Link href="/book" className="font-semibold text-navy underline underline-offset-4">request your taxi online</Link>.
          {" "}If the pickup is urgent, call to check driver availability.
        </p>
      </section>

      {page.centres && (
        <section>
          <SectionHeading eyebrow="Local guides" title={`Plan your pickup in ${place}`} />
          <AreaList names={page.centres.map((centre) => centre.name)} />
        </section>
      )}

      {localGroups.map((group) => (
        <section key={group.name}>
          <SectionHeading title={`${group.name} suburb guides`} />
          <AreaList names={group.areas} />
        </section>
      ))}

      {page.centres ? <CentreTripTimes page={page} /> : <SuburbTripTimes page={page} />}

      <section>
        <SectionHeading
          eyebrow="Pickups"
          title={`Common pickup points in ${place}`}
          description="Busy places are easier with a precise pickup. Name the entrance, gate or cross street under Notes for driver."
        />
        <dl className="mt-6 grid gap-4 sm:grid-cols-2">
          {page.pickups.map((pickup) => (
            <div key={pickup.name} className="rounded-xl border border-slate-200 bg-white p-5">
              <dt className="font-semibold text-navy">{pickup.name}</dt>
              <dd className="mt-1 text-sm leading-6 text-slate-600">{pickup.note}</dd>
            </div>
          ))}
        </dl>
        {page.sources && (
          <p className="mt-4 text-sm leading-6 text-slate-600">
            Local travel information: {page.sources.map((source, index) => (
              <span key={source.href}>
                {index > 0 && "; "}
                <a href={source.href} className="text-navy underline underline-offset-4">{source.label}</a>
              </span>
            ))}.
          </p>
        )}
      </section>

      <NearbyDestinationLinks areaSlug={page.slug} />

      <BookingWidgetSection
        heading={`Send your ${page.name} booking request`}
        description="Enter your exact pickup address, destination and time so dispatch can review your request and send your fare."
      />

      <section>
        <SectionHeading eyebrow="Questions" title={`${page.name} taxi questions`} />
        <dl className="mt-6 max-w-3xl divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
          {page.faqs.map((faq) => (
            <div key={faq.question} className="p-5">
              <dt className="font-semibold text-navy">{faq.question}</dt>
              <dd className="mt-2 text-sm leading-6 text-slate-600">
                {fillTripTokens(page, faq.answer)}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section>
        <SectionHeading
          eyebrow="Nearby"
          title={`Areas near ${place}`}
          description="We take booking requests across all of these areas too."
        />
        <AreaList names={page.nearby} />
        <div className="mt-6 max-w-sm">
          <LinkCard href={localParent.href} label={page.guideGroup ? `Explore ${localParent.label} taxi guides` : `All ${region.name} areas`} />
        </div>
      </section>

      <ServiceLinks />
    </LandingLayout>
  );
}

// ------------------------------------------------------------------ region page

export function RegionPageTemplate({ page }: { page: RegionPage }) {
  const path = locationPath(page.slug);
  const suburbs = suburbsInRegion(page.slug);
  const otherRegions = REGIONS.filter((region) => region.slug !== page.slug);
  const trail: Crumb[] = [
    { label: "Home", href: "/" },
    { label: "Areas we cover", href: LOCATIONS_PATH },
    { label: page.name },
  ];

  return (
    <LandingLayout
      hero={
        <ImageHero
          image={page.heroImage}
          eyebrow="Areas we cover"
          title={`${page.name} Taxi Bookings`}
          description={page.heroDescription}
          points={[
            `${page.areas.length} areas covered`,
            "Fare details from dispatch",
            "Book online or by phone",
          ]}
          actions={<LandingCtaRow tone="onDark" />}
        />
      }
      trail={trail}
      cta={
        <CtaBand
          title={`Booking a taxi in ${page.inSentence}?`}
          description="Send your trip details online for dispatch to review, or call us and we'll take the booking over the phone."
        />
      }
    >
      <JsonLd data={breadcrumbJsonLd(trail, path)} />
      <JsonLd data={taxiServiceJsonLd(page.name, path)} />

      <section>
        <SectionHeading eyebrow={page.name} title={`Taxis across ${page.inSentence}`} />
        <div className="mt-4 max-w-3xl space-y-4 text-base leading-7 text-slate-600">
          {page.intro.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
      </section>

      {suburbs.length > 0 && (
        <section>
          <SectionHeading
            eyebrow="Local guides"
            title={`${page.name} suburb pages`}
            description="Pickup points, measured trip times and local tips for each area."
          />
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {suburbs.map((suburb) => {
              const trip = getTrip(tripOrigins(suburb)[0].slug, suburb.trips[0]);
              return (
                <LinkCard
                  key={suburb.slug}
                  href={locationPath(suburb.slug)}
                  label={`${suburb.name} taxi`}
                  detail={
                    suburb.centres
                      ? `${suburb.centres.length} town centres covered`
                      : `${trip.km.toFixed(1)} km to ${TRIP_DESTINATION_LABELS[suburb.trips[0]]}`
                  }
                />
              );
            })}
          </div>
        </section>
      )}

      <section>
        <SectionHeading
          eyebrow="Coverage"
          title={`All ${page.name} areas`}
          description="We take booking requests in every area below. Dispatch confirms each booking subject to availability."
        />
        <AreaList names={page.areas} />
      </section>

      <NearbyDestinationLinks areaSlug={page.slug} />

      <BookingWidgetSection
        heading="Send a booking request"
        description="Enter your pickup and destination, then send your request or call us for fare details."
      />

      <section>
        <SectionHeading eyebrow="More areas" title="Other parts of Sydney" />
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {otherRegions.map((region) => (
            <LinkCard key={region.slug} href={locationPath(region.slug)} label={region.name} />
          ))}
        </div>
      </section>

      <ServiceLinks />
    </LandingLayout>
  );
}

// ---------------------------------------------------------------- overview page

export function LocationsOverviewTemplate() {
  const trail: Crumb[] = [{ label: "Home", href: "/" }, { label: "Areas we cover" }];

  return (
    <LandingLayout
      hero={
        <ImageHero
          image="nst-areas-sydney-map-aerial"
          eyebrow="Areas we cover"
          title="Sydney Taxi Service Areas"
          description="We take taxi booking requests across the Sydney metropolitan area — Parramatta and the west, the Hills District, the Eastern Suburbs, the CBD and beyond."
          points={[
            "Fare details from dispatch",
            "Book online or by phone",
            "Licensed driver arranged for the trip",
          ]}
          actions={<LandingCtaRow tone="onDark" />}
        />
      }
      trail={trail}
      cta={
        <CtaBand
          title="Don't see your suburb?"
          description="These lists aren't exhaustive. Enter your address in the booking form, or call us and we'll tell you whether we can take the booking."
        />
      }
    >
      <JsonLd data={breadcrumbJsonLd(trail, LOCATIONS_PATH)} />

      <section>
        <SectionHeading
          eyebrow="Regions"
          title="Where we take booking requests"
          description="Choose your part of Sydney for local pickup points and measured trip times. Dispatch confirms every booking subject to availability."
        />
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          {REGIONS.map((region) => (
            <LinkCard
              key={region.slug}
              href={locationPath(region.slug)}
              label={region.name}
              detail={`${region.areas.length} areas`}
            />
          ))}
        </div>
      </section>

      {REGIONS.map((region) => (
        <section key={region.slug}>
          <SectionHeading eyebrow="Coverage" title={region.name} as="h3" />
          <CoverageAreas region={region} />
        </section>
      ))}

      <section>
        <SectionHeading eyebrow="Hotel transfers" title="Staying at a Sydney hotel?" description="Find hotel addresses, entrance advice and airport transfer booking information in our Sydney hotel guides." />
        <div className="mt-6 max-w-md">
          <LinkCard href="/hotels" label="Browse Sydney hotel taxi guides" />
        </div>
      </section>

      <section>
        <SectionHeading title="Visiting a Sydney destination?" />
        <div className="mt-6 max-w-md">
          <LinkCard href={DESTINATIONS_PATH} label="Browse Sydney destination taxi pickup guides" />
        </div>
      </section>

      <BookingWidgetSection
        heading="Send a booking request"
        description="Enter your pickup and destination, then send your request or call us for fare details."
      />
    </LandingLayout>
  );
}

function CoverageAreas({ region }: { region: RegionPage }) {
  const groups = SUBURB_GUIDE_GROUPS.filter((group) => group.region === region.slug);
  const groupedNames = new Set(groups.flatMap(({ areas }) => areas));
  return (
    <>
      <AreaList names={region.areas.filter((name) => !groupedNames.has(name))} />
      {groups.map(({ name, areas }) => (
        <div key={name} className="mt-7">
          <h4 className="text-base font-semibold text-navy">{name}</h4>
          <AreaList names={areas} />
        </div>
      ))}
    </>
  );
}
