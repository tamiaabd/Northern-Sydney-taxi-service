"use client";

import {
  Accessibility,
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
import { businessInfo, legalLinks } from "@/features/company-content/business-info";
import { ContactConversionLink } from "@/features/company-content/components/contact-conversion-link";
import { CookieSettingsButton } from "@/app/cookie-settings-button";
import {
  type ProcessIcon,
  type ServiceIcon,
} from "@/features/company-content/content";
import { useCompanyContent } from "@/features/company-content/use-company-content";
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

const whyChooseUs = [
  {
    icon: BadgeCheck,
    title: "Simple booking request",
    text: "Enter your trip details and send the request in a couple of minutes.",
  },
  {
    icon: ReceiptText,
    title: "Clear fare estimate",
    text: "See an estimated fare from your route and vehicle before you submit.",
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
          {visibleServices.map((service, index) => {
            const Icon = serviceIcons[service.icon] ?? CarFront;

            return (
              <article
                key={service.id}
                className={cn(
                  "rounded-xl border p-5 shadow-sm",
                  serviceStyles[index % serviceStyles.length],
                )}
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-md bg-navy text-gold">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="mt-4 text-xs font-bold uppercase tracking-[0.14em] text-slate-500">
                  {service.eyebrow}
                </p>
                <h3 className="mt-2 text-lg font-bold text-navy">{service.title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{service.description}</p>
                <p className="mt-4 rounded-md bg-white/80 px-3 py-2 text-sm font-bold text-navy">
                  {service.metric}
                </p>
              </article>
            );
          })}
        </div>
      </section>

      <section id="how-it-works" className="scroll-mt-24">
        <SectionHeading eyebrow="How it works" title="Book in three simple steps" />
        <div className="mt-8 grid gap-4 lg:grid-cols-3">
          {website.processSteps.map((step) => {
            const Icon = processIcons[step.icon] ?? Compass;

            return (
              <div key={step.id} className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-md bg-navy text-sm font-bold text-white">
                    {step.label}
                  </span>
                  <Icon className="h-5 w-5 text-gold" aria-hidden="true" />
                </div>
                <h3 className="mt-4 text-lg font-bold text-navy">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{step.text}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section id="why-choose-us" className="scroll-mt-24">
        <SectionHeading eyebrow="Why choose us" title="A clear, simple way to book a Sydney taxi" />
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {whyChooseUs.map((item) => {
            const Icon = item.icon;

            return (
              <div key={item.title} className="flex gap-3 rounded-xl border border-slate-200 bg-white p-5">
                <Icon className="mt-0.5 h-5 w-5 shrink-0 text-gold" aria-hidden="true" />
                <div>
                  <h3 className="font-bold text-navy">{item.title}</h3>
                  <p className="mt-1 text-sm leading-6 text-slate-600">{item.text}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section id="service-areas" className="scroll-mt-24">
        <SectionHeading
          eyebrow="Service areas"
          title="Taxi booking requests across Sydney"
          description="We take booking requests for trips across the Sydney metropolitan area and airport, subject to availability."
        />
        <div className="mt-8 flex flex-wrap gap-2">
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
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr] lg:px-8">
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

interface SectionHeadingProps {
  eyebrow: string;
  title: string;
  description?: string;
}

function SectionHeading({ eyebrow, title, description }: SectionHeadingProps) {
  return (
    <div className="max-w-2xl">
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-gold">{eyebrow}</p>
      <h2 className="mt-2 text-2xl font-bold text-navy sm:text-3xl">{title}</h2>
      {description && <p className="mt-3 text-base leading-7 text-slate-600">{description}</p>}
    </div>
  );
}
