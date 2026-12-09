import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { BookingWidgetSection } from "@/components/marketing/booking-widget-section";
import { CtaBand } from "@/components/marketing/cta-band";
import { ImageHero } from "@/components/marketing/image-hero";
import { faqPageJsonLd, JsonLd } from "@/components/marketing/json-ld";
import { LandingCtaRow } from "@/components/marketing/landing-cta-row";
import { LandingLayout } from "@/components/marketing/landing-layout";
import { SectionHeading } from "@/components/marketing/section-heading";
import { SiteImage } from "@/components/marketing/site-image";
import { faqGroups } from "@/content/seo/faqs";

export const metadata: Metadata = pageMetadata(
  "/faqs",
  "Sydney Taxi Booking FAQs | Northern Silver Taxi Sydney",
  "Answers to common questions about booking a Sydney taxi — how fares work, payment and cancellation, wheelchair accessible vehicles, baby seats and airport pickups.",
);

export default function FaqsPage() {
  return (
    <LandingLayout
      hero={
        <ImageHero
          image="nst-fares-hero-route-ahead"
          eyebrow="Questions"
          title="Sydney Taxi Booking FAQs"
          description="How booking, fares, payment and vehicle requests work — answered against what the booking form and the policy pages actually do."
          points={["Booking and changes", "Fares and payment", "Vehicles and airport trips"]}
          actions={<LandingCtaRow tone="onDark" />}
        />
      }
      trail={[{ label: "Home", href: "/" }, { label: "FAQs" }]}
      path="/faqs"
      cta={
        <CtaBand
          title="Still have a question?"
          description="Call and we can answer it directly, or send your booking request and add a note with anything the driver should know."
        />
      }
    >
      <JsonLd
        data={faqPageJsonLd(
          faqGroups.flatMap((group) => group.items.map((item) => ({ question: item.question, answer: item.answer.join(" ") }))),
        )}
      />
      {faqGroups.map((group, index) => (
        <section key={group.id} id={group.id} className="scroll-mt-24">
          <div className="grid gap-8 lg:grid-cols-[1fr_320px] lg:gap-12">
            <div>
              <SectionHeading eyebrow="FAQs" title={group.title} />
              <dl className="mt-6 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
                {group.items.map((item) => (
                  <div key={item.id} className="p-5">
                    <dt className="text-base font-bold text-navy">{item.question}</dt>
                    <dd className="mt-2 space-y-3">
                      {item.answer.map((paragraph) => (
                        <p key={paragraph} className="text-sm leading-6 text-slate-600">
                          {paragraph}
                        </p>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="lg:pt-16">
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-panel">
                <SiteImage
                  name={FAQ_GROUP_IMAGES[index % FAQ_GROUP_IMAGES.length]}
                  sizes="(min-width: 1024px) 320px, 100vw"
                />
              </div>
            </div>
          </div>
        </section>
      ))}

      <BookingWidgetSection
        heading="Ready to book?"
        description="Send your trip details so dispatch can review your request, or call us for fare details."
      />
    </LandingLayout>
  );
}

const FAQ_GROUP_IMAGES = [
  "nst-step-enter-addresses",
  "nst-why-fare-clarity",
  "nst-step-choose-vehicle",
  "nst-airport-arrivals-waiting",
] as const;
