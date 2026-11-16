"use client";

import { useState } from "react";
import Link from "next/link";
import { CarTaxiFront, Menu, Phone, X } from "lucide-react";
import { businessInfo } from "@/features/company-content/business-info";
import { trackContactConversion } from "@/lib/google-ads";
import { trackWebsiteCallClick } from "@/features/analytics/client";

const navItems = [
  { label: "Book", href: "/book" },
  { label: "Services", href: "/services" },
  { label: "Areas", href: "/locations" },
  { label: "Hotels", href: "/hotels" },
  { label: "Fares", href: "/fares" },
  { label: "Fleet", href: "/fleet" },
  { label: "How it Works", href: "/how-it-works" },
  { label: "FAQs", href: "/faqs" },
  { label: "Contact", href: "/contact-us" },
];

export function Header() {
  const [menuOpen, setMenuOpen] = useState(false);

  function handleCall() {
    trackContactConversion();
    trackWebsiteCallClick();
  }

  return (
    <header className="sticky top-0 z-50 border-b border-slate-200 bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="mx-auto flex h-[68px] max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="flex min-w-0 items-center gap-2 rounded-md text-left transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 sm:gap-3"
          aria-label={`${businessInfo.name} — go to booking`}
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-navy text-gold">
            <CarTaxiFront className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium leading-4 text-slate-600">{businessInfo.brandPrefix}</p>
            <p className="whitespace-nowrap text-base font-bold leading-5 text-navy sm:text-lg sm:leading-6">{businessInfo.brandMainName}</p>
          </div>
        </Link>

        <nav className="hidden items-center gap-0.5 xl:flex 2xl:gap-1" aria-label="Main navigation">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="inline-flex h-9 items-center justify-center whitespace-nowrap rounded-md px-2 text-sm font-semibold text-navy transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <a
            href={`tel:${businessInfo.phone}`}
            onClick={handleCall}
            aria-label={`Call ${businessInfo.phoneDisplay}`}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center gap-2 rounded-md bg-navy text-sm font-semibold text-white transition-colors hover:bg-[#073B70] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 sm:w-auto sm:px-4"
          >
            <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden whitespace-nowrap sm:inline">{businessInfo.phoneDisplay}</span>
          </a>

          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="site-menu"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-slate-200 text-navy transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 xl:hidden"
          >
            {menuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav
          id="site-menu"
          aria-label="Mobile navigation"
          className="viewport-menu border-t border-slate-200 bg-white xl:hidden"
        >
          <div className="mx-auto grid max-w-6xl gap-1 px-4 py-3 sm:px-6">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className="rounded-md px-3 py-2.5 text-sm font-semibold text-navy transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
              >
                {item.label}
              </Link>
            ))}
          </div>
        </nav>
      )}
    </header>
  );
}
