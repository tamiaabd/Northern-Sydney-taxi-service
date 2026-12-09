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
import { serviceCards } from "@/content/seo/services";

export const metadata: Metadata = pageMetadata(
  "/services",
  "Sydney Taxi Services | Northern Silver Taxi Sydney",
  "Sydney taxi booking services — airport transfers, maxi taxis, wheelchair accessible vehicles, baby seats, local trips and pre-booked corporate rides.",
);

export default function ServicesPage() {
  return (
    <LandingLayout
      hero={
        <ImageHero
          image="nst-services-hub-header"
          eyebrow="Our services"
          title="Sydney Taxi Services"
          description="Airport, local, maxi, wheelchair-accessible, baby seat and pre-booked taxi booking requests across the Sydney metropolitan area."
          points={[
            "Fare estimate with every request",
            "Book online or by phone",
            "Licensed driver arranged for the trip",
          ]}
          actions={<LandingCtaRow tone="onDark" />}
        />
      }
      trail={[{ label: "Home", href: "/" }, { label: "Services" }]}
      path="/services"
      cta={
        <CtaBand
          title="Not sure which service you need?"
          description="Enter your trip in the booking form and the vehicle options narrow to what fits, or call and we can work it out with you."
        />
      }
    >
      <section>
        <SectionHeading
          eyebrow="What we cover"
          title="Sydney taxi services we take booking requests for"
          description="Use the same booking form for every service below. Send your trip details so dispatch can review your request, or call us directly."
        />
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {serviceCards.map((card) => (
            <ImageCard
              key={card.href}
              image={card.image}
              eyebrow={card.eyebrow}
              title={card.title}
              description={card.description}
              metric={card.metric}
              href={card.href}
            />
          ))}
        </div>
      </section>

      <FeatureRow
        id="booking-service"
        image="nst-why-sydney-coverage"
        eyebrow="How we work"
        title="A booking and dispatch service, not the vehicle operator"
        body={[
          "Northern Silver Taxi Sydney takes your booking request online or by phone and arranges a licensed driver for the trip. The driver provides the ride and operates the vehicle.",
          "That distinction matters for what we can promise. Vehicle types such as wheelchair-accessible vehicles and the 11 seater, and extras such as baby seats, are requests confirmed by dispatch rather than guaranteed allocations at the moment you press submit.",
        ]}
        bullets={[
          "Booking requests can be sent anytime; dispatch confirmation depends on availability",
          "Point to Point Transport (NSW) Licensed Booking Service Provider",
          "Cancel eligible bookings from the status screen until the ride is completed",
        ]}
        reverse
      />

      <BookingWidgetSection
        heading="Send a booking request"
        description="Send your pickup and destination so dispatch can review your trip, or call us for fare details."
      />
    </LandingLayout>
  );
}
