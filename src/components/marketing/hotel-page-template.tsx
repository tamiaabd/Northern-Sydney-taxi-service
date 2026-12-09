import Link from "next/link";
import { ArrowRight, ExternalLink, MapPin } from "lucide-react";
import { BookingWidgetSection } from "@/components/marketing/booking-widget-section";
import type { Crumb } from "@/components/marketing/breadcrumbs";
import { CtaBand } from "@/components/marketing/cta-band";
import { ImageHero } from "@/components/marketing/image-hero";
import { JsonLd, SITE_URL, breadcrumbJsonLd, faqPageJsonLd, taxiServiceJsonLd } from "@/components/marketing/json-ld";
import { LandingCtaRow } from "@/components/marketing/landing-cta-row";
import { LandingLayout } from "@/components/marketing/landing-layout";
import { SectionHeading } from "@/components/marketing/section-heading";
import { HOTEL_AREAS, HOTELS, HOTELS_PATH, hotelAddress, hotelArea, hotelFaqs, hotelPath, relatedHotels, type Hotel } from "@/content/seo/hotels";
import { findSuburbByName, locationPath } from "@/content/seo/locations";
import { destinationGuidesNear, destinationPath } from "@/content/seo/destinations";
import { getGuidePhoto } from "@/content/seo/guide-photos";

const cardClass = "group block rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-navy/40 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2";

function HotelCard({ hotel }: { hotel: Hotel }) {
  return (
    <Link href={hotelPath(hotel.slug)} className={cardClass}>
      <span className="flex items-start justify-between gap-3 font-semibold text-navy">
        {hotel.name}
        <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-gold" aria-hidden="true" />
      </span>
      {hotel.formerNames && (
        <span className="mt-1 block text-sm leading-6 text-slate-600">Formerly {hotel.formerNames.join(" / ")}</span>
      )}
      <span className="mt-2 block text-sm leading-6 text-slate-600">{hotelAddress(hotel)}</span>
      <span className="mt-3 block text-sm font-semibold text-navy">Taxi pickup & airport transfers</span>
    </Link>
  );
}

export function HotelPageTemplate({ hotel }: { hotel: Hotel }) {
  const area = hotelArea(hotel);
  const path = hotelPath(hotel.slug);
  const address = hotelAddress(hotel);
  const faqs = hotelFaqs(hotel);
  const alternatives = relatedHotels(hotel);
  const localGuide = (hotel.photoKey && findSuburbByName(hotel.suburb)?.slug) || area.locationSlug;
  const pickupGuides = destinationGuidesNear([localGuide, area.locationSlug], hotel.suburb, HOTELS.indexOf(hotel));
  const trail: Crumb[] = [
    { label: "Home", href: "/" },
    { label: "Sydney hotels", href: HOTELS_PATH },
    { label: hotel.name },
  ];
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${hotel.name}, ${address}`)}`;

  return (
    <LandingLayout
      trail={trail}
      hero={
        <ImageHero
          image={area.image}
          photo={hotel.photoKey ? getGuidePhoto(hotel.photoKey) : undefined}
          eyebrow={`${hotel.suburb} NSW ${hotel.postcode}`}
          title={`${hotel.name} Taxi & Airport Transfers`}
          description={`Request a taxi to or from ${hotel.name}. Plan your hotel pickup, choose your Sydney Airport terminal and get a fare estimate for your trip.`}
          points={["Hotel address & arrival advice", "Fare estimate before you send", "Book online or by phone"]}
          actions={<LandingCtaRow tone="onDark" bookLabel="Book a hotel transfer" />}
        />
      }
      cta={<CtaBand title={`Plan your ${hotel.searchName} transfer`} description="Enter your trip online or call to request a booking. Dispatch confirms the booking once a driver is allocated." />}
    >
      <JsonLd data={breadcrumbJsonLd(trail, path)} />
      <JsonLd data={taxiServiceJsonLd(hotel.name, path, {
        "@type": "Place",
        name: hotel.name,
        address: { "@type": "PostalAddress", streetAddress: hotel.street, addressLocality: hotel.suburb, addressRegion: "NSW", postalCode: hotel.postcode, addressCountry: "AU" },
      })} />
      <JsonLd data={faqPageJsonLd(faqs)} />

      <section>
        <SectionHeading eyebrow={area.name} title={`Getting to ${hotel.name}`} />
        <p className="mt-4 max-w-3xl text-base leading-7 text-slate-600">{hotel.context}</p>
        {hotel.formerNames && (
          <p className="mt-4 max-w-3xl text-sm leading-6 text-slate-600">
            Previously known as {hotel.formerNames.join(" / ")}. Check the current hotel name and address against your travel confirmation.
          </p>
        )}
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-gold" aria-hidden="true" />
            <div>
              <h3 className="font-semibold text-navy">{hotel.name} address</h3>
              <address className="mt-1 text-sm not-italic leading-6 text-slate-600">{address}</address>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-x-6 gap-y-3 text-sm font-semibold text-navy">
            <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 underline underline-offset-4">
              View address on Google Maps <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
            <a href={hotel.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 underline underline-offset-4">
              Hotel information & directions <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>

      <section>
        <SectionHeading eyebrow="Hotel pickup" title={`Where to meet your taxi at ${hotel.searchName}`} />
        <p className="mt-4 max-w-3xl text-base leading-7 text-slate-600">{hotel.pickupNote}</p>
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="font-semibold text-navy">Nearby places to help identify the location</h3>
          <ul className="mt-3 flex flex-wrap gap-2">
            {hotel.landmarks.map((landmark) => <li key={landmark} className="rounded-full bg-slate-100 px-3 py-1.5 text-sm text-slate-600">{landmark}</li>)}
          </ul>
          <p className="mt-4 text-sm leading-6 text-slate-600">Use your exact hotel or venue entrance in the request. The driver will need a legal place to stop, and access can change during events or roadworks.</p>
        </div>
      </section>

      <section>
        <SectionHeading eyebrow="Airport transfers" title={`Sydney Airport to ${hotel.searchName}, or your return trip`} description="Choose the terminal shown on your flight confirmation. T1 International and T2/T3 Domestic have different road approaches and collection arrangements." />
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {[
            { title: "Arriving at Sydney Airport", text: `Enter the arrival terminal as pickup and ${address} as your destination. Add flight details and wait for dispatch to confirm the booking and collection instructions.` },
            { title: "Leaving your hotel", text: "Use your hotel entrance as pickup and select your departure terminal. Choose a ready time that allows for bags, traffic and your airline's check-in deadline." },
            { title: "Compare your transport options", text: "This form is for a taxi request. Ask the hotel directly about any hotel-operated shuttle or package transfer, its current timetable and charges." },
          ].map((item) => (
            <div key={item.title} className="rounded-xl border border-slate-200 bg-white p-5">
              <h3 className="font-semibold text-navy">{item.title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{item.text}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-sm leading-6 text-slate-600">For Western Sydney International Airport, select that airport explicitly. It is a different destination from Sydney Airport at Mascot. <Link href="/services/western-sydney-airport-taxi" className="font-semibold text-navy underline underline-offset-4">Western Sydney Airport booking information</Link>.</p>
      </section>

      <BookingWidgetSection heading={`Request your ${hotel.searchName} taxi`} description={`Enter ${address} for the hotel end of your journey, choose your other address or terminal, and review the fare estimate before sending your request.`} />

      <section>
        <SectionHeading eyebrow="Questions" title={`${hotel.searchName} taxi questions`} />
        <dl className="mt-6 max-w-3xl divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
          {faqs.map((faq) => (
            <div key={faq.question} className="p-5">
              <dt className="font-semibold text-navy">{faq.question}</dt>
              <dd className="mt-2 text-sm leading-6 text-slate-600">{faq.answer}</dd>
            </div>
          ))}
        </dl>
      </section>

      {alternatives.length > 0 && (
        <section>
          <SectionHeading eyebrow="More hotels" title="Other hotels in this area" />
          <div className="mt-6 grid gap-3 sm:grid-cols-2">{alternatives.map((candidate) => <HotelCard key={candidate.slug} hotel={candidate} />)}</div>
        </section>
      )}
      {pickupGuides.length > 0 && (
        <section>
          <SectionHeading eyebrow="Going out" title="Taxi pickup guides for places in this area" />
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {pickupGuides.map((guide) => (
              <Link key={guide.slug} href={destinationPath(guide.slug)} className={`${cardClass} text-sm font-semibold text-navy`}>
                {guide.name}
                <span className="mt-1 block font-normal text-slate-600">{guide.locality}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
      <section>
        <SectionHeading eyebrow="Plan your trip" title="Explore Sydney taxi guides" />
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { href: HOTELS_PATH, label: "All Sydney hotel guides" },
            { href: locationPath(localGuide), label: "Local area taxi guide" },
            { href: "/services/airport-taxi-sydney", label: "Sydney Airport taxis" },
            { href: "/fares", label: "Fare estimates" },
          ].map((link) => <Link key={link.href} href={link.href} className={`${cardClass} text-sm font-semibold text-navy`}>{link.label}</Link>)}
        </div>
        <p className="mt-6 max-w-3xl text-xs leading-6 text-slate-500">Northern Silver Taxi Sydney provides independent taxi booking requests. Hotel names identify destinations; these pages do not imply a hotel partnership. For rooms, check-in, hotel shuttles or concierge services, contact the hotel directly.</p>
      </section>
    </LandingLayout>
  );
}

export function HotelsOverviewTemplate() {
  const trail: Crumb[] = [{ label: "Home", href: "/" }, { label: "Sydney hotels" }];
  return (
    <LandingLayout
      trail={trail}
      hero={<ImageHero image="nst-corporate-hero-forecourt" eyebrow="Sydney hotel transfers" title="Sydney Hotel Taxi & Airport Transfers" description="Find your hotel's address, plan a pickup and request an airport or local taxi. Browse guides for major Sydney hotels by area." points={[`${HOTELS.length} hotel pickup guides`, "Sydney Airport & local trips", "Book online or by phone"]} actions={<LandingCtaRow tone="onDark" />} />}
      cta={<CtaBand title="Staying at another Sydney hotel?" description="Enter your exact hotel address in the booking form or call us to check whether we can take your booking request." />}
    >
      <JsonLd data={breadcrumbJsonLd(trail, HOTELS_PATH)} />
      <JsonLd data={{ "@context": "https://schema.org", "@type": "ItemList", name: "Sydney hotel taxi guides", itemListElement: HOTELS.map((hotel, index) => ({ "@type": "ListItem", position: index + 1, name: hotel.name, url: `${SITE_URL}${hotelPath(hotel.slug)}` })) }} />
      <section>
        <SectionHeading eyebrow="Find your hotel" title="Choose a Sydney hotel area" description="Each guide has its own street address, arrival advice, nearby landmarks and taxi questions. These guides cover a researched selection of major hotels; you can also request a trip to another hotel by address." />
        <nav aria-label="Hotel areas" className="mt-6 flex flex-wrap gap-2">
          {HOTEL_AREAS.map((area) => <a key={area.slug} href={`#${area.slug}`} className="rounded-full border border-navy/30 bg-white px-4 py-2 text-sm font-semibold text-navy hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">{area.name}</a>)}
        </nav>
      </section>
      {HOTEL_AREAS.map((area) => (
        <section key={area.slug} id={area.slug} className="scroll-mt-24">
          <SectionHeading eyebrow="Hotel pickup guides" title={area.name} />
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{HOTELS.filter((hotel) => hotel.area === area.slug).map((hotel) => <HotelCard key={hotel.slug} hotel={hotel} />)}</div>
        </section>
      ))}
      <BookingWidgetSection heading="Request a Sydney hotel taxi" description="Enter your hotel address, destination, date and time for a trip-specific fare estimate. Add passenger, luggage and special requirements before sending your request." />
    </LandingLayout>
  );
}
