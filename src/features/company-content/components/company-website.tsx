"use client";

import {
  Accessibility,
  ArrowRight,
  Baby,
  BadgeCheck,
  Briefcase,
  CalendarClock,
  CarFront,
  CheckCircle2,
  Compass,
  Headphones,
  MapPin,
  MapPinned,
  Phone,
  Plane,
  ReceiptText,
  Route,
  ShieldCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import {
  businessInfo,
  legalLinks,
  serviceLinks,
  siteLinks,
} from "@/features/company-content/business-info";
import { ContactConversionLink } from "@/features/company-content/components/contact-conversion-link";
import { CookieSettingsButton } from "@/app/cookie-settings-button";
import {
  type ProcessIcon,
  type ServiceIcon,
} from "@/features/company-content/content";
import { useCompanyContent } from "@/features/company-content/use-company-content";
import { SectionHeading } from "@/components/marketing/section-heading";
import { SiteImage } from "@/components/marketing/site-image";
import type { SiteImageName } from "@/content/images";
import { cn } from "@/lib/utils";

const serviceIcons: Record<ServiceIcon, LucideIcon> = {
  airport: Plane,
  fare: ReceiptText,
  route: Route,
  dispatch: Headphones,
  passengers: Baby,
  local: CarFront,
  maxi: Users,
  accessible: Accessibility,
  corporate: Briefcase,
};

const processIcons: Record<ProcessIcon, LucideIcon> = {
  route: Compass,
  calendar: CalendarClock,
  check: CheckCircle2,
};

const serviceStyles = [
  "border-navy/15 bg-white",
  "border-emerald-200 bg-emerald-50/70",
  "border-sky-200 bg-sky-50/80",
  "border-amber-200 bg-amber-50/80",
  "border-slate-200 bg-white",
];

// Services are admin-editable, so these lookups are keyed by the stable default ids.
// An unrecognised (admin-added) service simply renders without an image or link.
const serviceImages: Record<string, SiteImageName> = {
  "airport-taxi": "nst-service-airport-terminal-luggage",
  "local-taxi": "nst-service-local-street-pickup",
  "maxi-taxi": "nst-service-maxi-van-group",
  "wheelchair-accessible-taxi": "nst-service-wheelchair-ramp",
  "corporate-prebooked-taxi": "nst-service-corporate-morning",
};

const serviceHrefs: Record<string, string> = {
  "airport-taxi": "/services/airport-taxi-sydney",
  "local-taxi": "/services/local-taxi-sydney",
  "maxi-taxi": "/services/maxi-taxi-sydney",
  "wheelchair-accessible-taxi": "/services/wheelchair-accessible-taxi-sydney",
  "corporate-prebooked-taxi": "/services/pre-booked-corporate-taxi-sydney",
};

const processImages: Record<string, SiteImageName> = {
  "enter-pickup-destination": "nst-step-enter-addresses",
  "choose-vehicle": "nst-step-choose-vehicle",
  "submit-or-call": "nst-step-driver-arrives",
};

const whyChooseUs = [
  {
    icon: BadgeCheck,
    title: "Simple booking request",
    text: "Enter your trip details and send the request in a couple of minutes.",
  },
  {
    icon: ReceiptText,
    title: "Clear fare estimate",
    text: "Every request comes with an estimated fare worked out from your route and vehicle.",
  },
  {
    icon: MapPinned,
    title: "Sydney coverage",
    text: "Local, airport, and pre-booked taxi requests across the Sydney metro area.",
  },
  {
    icon: ShieldCheck,
    title: "Booking & dispatch service",
    text: "You book here and we arrange a licensed driver for the trip — the driver provides the ride.",
  },
  {
    icon: Phone,
    title: "Call support",
    text: "Prefer to talk? Call us and we can confirm your trip directly.",
  },
];

const serviceAreas = [
  "Sydney CBD",
  "Sydney Airport (T1, T2, T3)",
  "Western Sydney Airport (WSI)",
  "Eastern Suburbs",
  "Inner West",
  "North Shore",
  "Northern Beaches",
  "Greater Western Sydney",
  "Sutherland Shire",
];

const policySummary = [
  {
    title: "Fare pricing policy",
    text: "Minimum fares, night percentage pricing, estimates, and possible extra charges.",
    href: "/fare-policy",
  },
  {
    title: "Payment policy",
    text: "Online authorization, pay to driver, Cabcharge, and payment timing.",
    href: "/payment-policy",
  },
  {
    title: "Cancellation policy",
    text: "Cancel eligible bookings early from the status screen.",
    href: "/cancellation-policy",
  },
  {
    title: "Refund policy",
    text: "How released authorizations and incorrect charges are handled.",
    href: "/refund-policy",
  },
  {
    title: "Privacy policy",
    text: "How we collect, use, and protect your information.",
    href: "/privacy-policy",
  },
  {
    title: "Cookie policy",
    text: "Browser storage, Google Ads measurement, and your consent choices.",
    href: "/cookie-policy",
  },
];

export function CompanyMarketingSections() {
  const { content } = useCompanyContent();
  const website = content.website;
  const visibleServices = website.services.filter((service) => service.published);

  return (
    <div className="space-y-16 sm:space-y-20">
      <section id="services" className="scroll-mt-24">
        <SectionHeading
          eyebrow={website.servicesIntro.eyebrow}
          title={website.servicesIntro.title}
          description={website.servicesIntro.description}
        />
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleServices.map((service, index) => (
            <ServiceCard
              key={service.id}
              id={service.id}
              icon={service.icon}
              eyebrow={service.eyebrow}
              title={service.title}
              description={service.description}
              metric={service.metric}
              toneClassName={serviceStyles[index % serviceStyles.length]}
            />
          ))}
        </div>
        <p className="mt-6">
          <Link
            href="/services"
            className="text-sm font-semibold text-navy underline underline-offset-4 transition-colors hover:text-[#073B70]"
          >
            See all Sydney taxi services
          </Link>
        </p>
      </section>

      <section id="how-it-works" className="scroll-mt-24">
        <SectionHeading eyebrow="How it works" title="Book in three simple steps" />
        <div className="mt-8 grid gap-4 lg:grid-cols-3">
          {website.processSteps.map((step) => {
            const Icon = processIcons[step.icon] ?? Compass;
            const image = processImages[step.id];

            return (
              <div
                key={step.id}
                className="overflow-hidden rounded-xl border border-slate-200 bg-white"
              >
                {image && (
                  <div className="border-b border-slate-200">
                    <SiteImage
                      name={image}
                      sizes="(min-width: 1024px) 33vw, 100vw"
                      className="aspect-[4/3] object-cover"
                    />
                  </div>
                )}
                <div className="p-5">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-md bg-navy text-sm font-bold text-white">
                      {step.label}
                    </span>
                    <Icon className="h-5 w-5 text-gold" aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 text-lg font-bold text-navy">{step.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">{step.text}</p>
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-6">
          <Link
            href="/how-it-works"
            className="text-sm font-semibold text-navy underline underline-offset-4 transition-colors hover:text-[#073B70]"
          >
            More detail on how booking works
          </Link>
        </p>
      </section>

      <section id="why-choose-us" className="scroll-mt-24">
        <SectionHeading eyebrow="Why choose us" title="A clear, simple way to book a Sydney taxi" />
        <div className="mt-8 grid gap-8 lg:grid-cols-2 lg:gap-12">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
            {whyChooseUs.map((item) => {
              const Icon = item.icon;

              return (
                <div
                  key={item.title}
                  className="flex gap-3 rounded-xl border border-slate-200 bg-white p-5"
                >
                  <Icon className="mt-0.5 h-5 w-5 shrink-0 text-gold" aria-hidden="true" />
                  <div>
                    <h3 className="font-bold text-navy">{item.title}</h3>
                    <p className="mt-1 text-sm leading-6 text-slate-600">{item.text}</p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid gap-4 lg:content-start">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-panel">
              <SiteImage name="nst-why-fare-clarity" sizes="(min-width: 1024px) 50vw, 100vw" />
            </div>
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-panel">
              <SiteImage name="nst-why-sydney-coverage" sizes="(min-width: 1024px) 50vw, 100vw" />
            </div>
          </div>
        </div>
      </section>

      <section id="service-areas" className="scroll-mt-24">
        <SectionHeading
          eyebrow="Service areas"
          title="Taxi booking requests across Sydney"
          description="We take booking requests for trips across the Sydney metropolitan area and airport, subject to availability."
        />
        <div className="mt-8 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-panel">
          <SiteImage name="nst-areas-sydney-map-aerial" sizes="100vw" />
        </div>
        <div className="mt-6 flex flex-wrap gap-2">
          {serviceAreas.map((area) => (
            <span
              key={area}
              className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-navy"
            >
              <MapPin className="h-4 w-4 text-gold" aria-hidden="true" />
              {area}
            </span>
          ))}
        </div>
        <Link
          href="/locations"
          className="mt-6 inline-flex items-center gap-2 rounded-full border-2 border-navy px-5 py-2.5 text-sm font-bold text-navy transition-colors hover:bg-navy hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
        >
          See all areas we cover
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </section>

      <section id="policies" className="scroll-mt-24">
        <SectionHeading
          eyebrow="Policies"
          title="Pricing, payment, privacy, cancellation, and refund policies"
          description="Review the rules and choices that apply before sending a booking request."
        />
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {policySummary.map((policy) => (
            <Link
              key={policy.href}
              href={policy.href}
              className="group rounded-xl border border-slate-200 bg-white p-5 transition-colors hover:border-navy/40 hover:bg-slate-50"
            >
              <h3 className="font-bold text-navy">{policy.title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{policy.text}</p>
              <span className="mt-3 inline-block text-sm font-semibold text-navy underline underline-offset-4 group-hover:text-[#073B70]">
                Read more
              </span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

export function CompanyFooter() {
  const { content } = useCompanyContent();

  return (
    <footer id="contact" className="scroll-mt-24 border-t border-slate-200 bg-navy text-white">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr] lg:px-8">
        <div>
          <p className="text-lg font-bold">{businessInfo.name}</p>
          <p className="mt-2 max-w-md text-sm leading-6 text-white/75">
            {content.website.footerText}
          </p>
          {businessInfo.abn && <p className="mt-3 text-sm text-white/75">ABN {businessInfo.abn}</p>}
          <div className="mt-3 border-l-2 border-gold/70 pl-3 text-sm leading-6 text-white/85">
            <p>{businessInfo.bspLicenceStatement}</p>
            <p className="font-semibold text-white">BSP Licence No: {businessInfo.bspLicenceNumber}</p>
          </div>
          <p className="mt-3 max-w-md text-xs leading-5 text-white/60">
            {businessInfo.brandDisclaimer}
          </p>
          {businessInfo.operator && (
            <p className="mt-1 text-sm text-white/75">Operated by {businessInfo.operator}</p>
          )}
        </div>
        <div>
          <p className="font-bold">Contact</p>
          <div className="mt-3 grid gap-2 text-sm text-white/75">
            <ContactConversionLink
              href={`tel:${businessInfo.phone}`}
              className="transition-colors hover:text-white"
            >
              {businessInfo.phoneDisplay}
            </ContactConversionLink>
            <ContactConversionLink
              href={`mailto:${businessInfo.email}`}
              className="transition-colors hover:text-white"
            >
              {businessInfo.email}
            </ContactConversionLink>
            <span>{businessInfo.address}</span>
          </div>
        </div>
        <div>
          <p className="font-bold">Services</p>
          <nav className="mt-3 grid gap-2 text-sm" aria-label="Service links">
            {serviceLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="text-white/75 transition-colors hover:text-white"
              >
                {link.label}
              </Link>
            ))}
            {siteLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="text-white/75 transition-colors hover:text-white"
              >
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
        <div>
          <p className="font-bold">Company</p>
          <nav className="mt-3 grid gap-2 text-sm" aria-label="Company links">
            {legalLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="text-white/75 transition-colors hover:text-white"
              >
                {link.label}
              </Link>
            ))}
            <CookieSettingsButton className="text-white/75 hover:text-white" />
          </nav>
        </div>
      </div>
    </footer>
  );
}

interface ServiceCardProps {
  id: string;
  icon: ServiceIcon;
  eyebrow: string;
  title: string;
  description: string;
  metric: string;
  toneClassName: string;
}

function ServiceCard({
  id,
  icon,
  eyebrow,
  title,
  description,
  metric,
  toneClassName,
}: ServiceCardProps) {
  const Icon = serviceIcons[icon] ?? CarFront;
  const image = serviceImages[id];
  const href = serviceHrefs[id];

  const body = (
    <>
      {image && (
        <div className="overflow-hidden border-b border-slate-200">
          <SiteImage
            name={image}
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            className="transition-transform duration-300 group-hover:scale-[1.03]"
          />
        </div>
      )}
      <div className="p-5">
        <div className="flex h-11 w-11 items-center justify-center rounded-md bg-navy text-gold">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
        <p className="mt-4 text-xs font-bold uppercase tracking-[0.14em] text-slate-500">
          {eyebrow}
        </p>
        <h3 className="mt-2 text-lg font-bold text-navy">{title}</h3>
        <p className="mt-2 text-sm leading-6 text-slate-600">{description}</p>
        <p className="mt-4 rounded-md bg-white/80 px-3 py-2 text-sm font-bold text-navy">{metric}</p>
        {href && (
          <span className="mt-3 inline-block text-sm font-semibold text-navy underline underline-offset-4 group-hover:text-[#073B70]">
            Read more
          </span>
        )}
      </div>
    </>
  );

  const shared = cn("group overflow-hidden rounded-xl border shadow-sm", toneClassName);

  if (!href) {
    return <article className={shared}>{body}</article>;
  }

  return (
    <Link
      href={href}
      className={cn(
        shared,
        "block transition-colors hover:border-navy/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2",
      )}
    >
      {body}
    </Link>
  );
}
