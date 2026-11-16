"use client";

import { CarFront, Phone } from "lucide-react";
import { useRouter } from "next/navigation";
import { businessInfo } from "@/features/company-content/business-info";
import { trackContactConversion } from "@/lib/google-ads";
import { trackTaxiActivation, trackTaxiCallClick } from "@/features/analytics/client";
import { cn } from "@/lib/utils";

interface LandingCtaRowProps {
  /** Dark backgrounds (hero, CTA band) need the light button treatment. */
  tone?: "onDark" | "onLight";
  className?: string;
  bookLabel?: string;
}

/**
 * Call + book pair used on every landing page.
 *
 * Keeps the same conversion tracking as the homepage hero — these feed the
 * Google Ads contact conversion, so the handlers must not be dropped.
 */
export function LandingCtaRow({
  tone = "onDark",
  className,
  bookLabel = "Book online",
}: LandingCtaRowProps) {
  function handleCall() {
    trackContactConversion();
    trackTaxiCallClick();
  }

  const router = useRouter();

  function handleBook() {
    trackTaxiActivation();
    // Service pages embed the form; everywhere else the form lives on /book.
    if (!scrollToBookingForm()) router.push("/book");
  }

  return (
    <div className={cn("flex flex-col gap-3 sm:flex-row sm:items-center", className)}>
      <a
        href={`tel:${businessInfo.phone}`}
        onClick={handleCall}
        aria-label={`Call now ${businessInfo.phoneDisplay}`}
        className="animate-call-pulse inline-flex h-14 items-center justify-center gap-3 rounded-full bg-yellow-400 px-6 text-base font-bold text-navy shadow-lg transition hover:scale-[1.02] hover:bg-yellow-600 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 sm:px-8 sm:text-lg"
      >
        <Phone className="h-5 w-5 shrink-0" aria-hidden="true" />
        Call {businessInfo.phoneDisplay}
      </a>

      <button
        type="button"
        onClick={handleBook}
        aria-label="Go to the booking form"
        className={cn(
          "inline-flex h-14 items-center justify-center gap-2 rounded-full border-2 px-6 text-base font-bold shadow-sm transition hover:scale-[1.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 sm:px-8 sm:text-lg",
          tone === "onDark"
            ? "border-white/70 bg-transparent text-white hover:bg-white hover:text-navy"
            : "border-navy bg-transparent text-navy hover:bg-navy hover:text-white",
        )}
      >
        <CarFront className="h-5 w-5 shrink-0" aria-hidden="true" />
        {bookLabel}
      </button>
    </div>
  );
}

/** Scrolls to the on-page booking form. Returns false when the page has none. */
export function scrollToBookingForm(): boolean {
  if (typeof document === "undefined") {
    return false;
  }

  const form = document.getElementById("booking-form");
  if (!form) {
    return false;
  }

  const prefersReduced =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  form.scrollIntoView({
    behavior: prefersReduced ? "auto" : "smooth",
    block: "start",
  });
  return true;
}
