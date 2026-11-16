import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { BookingWidgetSection } from "@/components/marketing/booking-widget-section";
import type { Crumb } from "@/components/marketing/breadcrumbs";
import { CtaBand } from "@/components/marketing/cta-band";
import { FeatureRow } from "@/components/marketing/feature-row";
import { ImageHero } from "@/components/marketing/image-hero";
import {
  JsonLd,
  breadcrumbJsonLd,
  faqPageJsonLd,
  taxiServiceJsonLd,
} from "@/components/marketing/json-ld";
import { LandingCtaRow } from "@/components/marketing/landing-cta-row";
import { LandingLayout } from "@/components/marketing/landing-layout";
import { SectionHeading } from "@/components/marketing/section-heading";
import type { ServicePageContent, ServiceTripTable } from "@/content/seo/services";

const cellClass = "px-3 py-3 sm:px-4";

function TripTable({ trips }: { trips: ServiceTripTable }) {
  return (
    <section>
      <SectionHeading eyebrow={trips.eyebrow} title={trips.title} description={trips.description} />
      <div className="mt-6 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th scope="col" className={`${cellClass} font-semibold`}>From</th>
              <th scope="col" className={`${cellClass} font-semibold`}>Distance</th>
              <th scope="col" className={`${cellClass} font-semibold`}>Off-peak</th>
              <th scope="col" className={`${cellClass} font-semibold`}>Morning peak</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-slate-700">
            {trips.rows.map((row) => (
              <tr key={row.label}>
                <th scope="row" className={`${cellClass} font-semibold text-navy`}>
                  {row.href ? (
                    <Link href={row.href} className="underline decoration-gold underline-offset-4 hover:text-gold">
                      {row.label}
                    </Link>
                  ) : (
                    row.label
                  )}
                </th>
                <td className={cellClass}>{row.km.toFixed(1)} km</td>
                <td className={cellClass}>{Math.max(5, row.offPeakMin)} min</td>
                <td className={cellClass}>{Math.max(5, row.peakMin)} min</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-slate-500">{trips.note}</p>
    </section>
  );
}

/** One layout for all service landing pages; only the content object differs. */
export function ServicePageTemplate({
  content,
  hero,
}: {
  content: ServicePageContent;
  hero?: React.ReactNode;
}) {
  const trail: Crumb[] = [
    { label: "Home", href: "/" },
    { label: "Services", href: "/services" },
    { label: content.navLabel },
  ];

  return (
    <LandingLayout
      hero={hero ?? (
        <ImageHero
          image={content.heroImage}
          eyebrow={content.heroEyebrow}
          title={content.h1}
          description={content.heroDescription}
          points={content.heroPoints}
          actions={<LandingCtaRow tone="onDark" />}
        />
      )}
      trail={trail}
      cta={<CtaBand title={content.ctaTitle} description={content.ctaDescription} />}
    >
      <JsonLd data={breadcrumbJsonLd(trail, content.slug)} />
      <JsonLd data={taxiServiceJsonLd(
        content.structuredData?.areaName ?? "Sydney",
        content.slug,
        content.structuredData?.areaServed,
      )} />
      {content.faqs && <JsonLd data={faqPageJsonLd(content.faqs)} />}

      {content.sections.map((section, index) => (
        <FeatureRow
          key={section.id}
          id={section.id}
          image={section.image}
          eyebrow={section.eyebrow}
          title={section.title}
          body={section.body}
          bullets={section.bullets}
          reverse={index % 2 === 1}
        />
      ))}

      {content.trips && <TripTable trips={content.trips} />}

      <BookingWidgetSection
        preset={content.preset}
        heading={content.bookingHeading}
        description={content.bookingDescription}
      />

      {content.faqs && (
        <section>
          <SectionHeading eyebrow="Questions" title={`${content.navLabel} questions`} />
          <dl className="mt-6 max-w-3xl divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
            {content.faqs.map((faq) => (
              <div key={faq.question} className="p-5">
                <dt className="font-semibold text-navy">{faq.question}</dt>
                <dd className="mt-2 text-sm leading-6 text-slate-600">{faq.answer}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <section>
        <SectionHeading eyebrow="Related" title="Other ways to book" />
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {content.related.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="group flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm font-semibold text-navy transition-colors hover:border-navy/40 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
            >
              {link.label}
              <ArrowRight
                className="h-4 w-4 shrink-0 text-gold transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </Link>
          ))}
        </div>
      </section>
    </LandingLayout>
  );
}
