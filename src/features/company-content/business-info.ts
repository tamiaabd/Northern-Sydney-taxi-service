export const businessInfo = {
  name: "Northern Silver Taxi Sydney",
  brandPrefix: "Northern",
  brandMainName: "Silver Taxi Sydney",
  email: "book@northernsilvertaxisydney.com.au",
  phone: "1300046956",
  phoneDisplay: "1300 046 956",
  // Do not publish a partial or placeholder ABN. Add the verified 11-digit ABN here.
  abn: "",
  bspLicenceNumber: "BSP-....9254",
  bspLicenceStatement: "Point to Point Transport (NSW) Licensed Booking Service Provider",
  // Optional public operator attribution. Keep empty when it should not be displayed.
  operator: "",
  address: "NSW 2179, Australia",
  addressParts: {
    // Street + suburb intentionally blank: the public ABN record only shows "NSW 2179".
    // Fill street/locality (Austral or Leppington) with the real registered address when available.
    street: "",
    locality: "",
    region: "NSW",
    postalCode: "2179",
    country: "AU",
  },
  serviceArea: "Sydney NSW, Australia",
  domain: "northernsilvertaxisydney.com.au",
  // Lookalike "silver taxi" sites are often mistaken for the Silver Service brand.
  // No trademark owner is named on purpose: this states what we are not, nothing more.
  brandDisclaimer:
    "Northern Silver Taxi Sydney is an independent booking brand. It is not Silver Service and is not affiliated with, endorsed by, or part of Silver Service or any other taxi network.",
};

// Marketing/landing links. Kept separate from `legalLinks` on purpose: that array
// also feeds the legal-page sidebar, which must stay policy-only.
export const serviceLinks = [
  { href: "/services/airport-taxi-sydney", label: "Airport taxi Sydney" },
  { href: "/services/western-sydney-airport-taxi", label: "Western Sydney Airport taxi" },
  { href: "/services/maxi-taxi-sydney", label: "Maxi taxi Sydney" },
  { href: "/services/wheelchair-accessible-taxi-sydney", label: "Wheelchair accessible taxi" },
  { href: "/services/baby-seat-taxi-sydney", label: "Baby seat taxi" },
  { href: "/services/local-taxi-sydney", label: "Local taxi Sydney" },
  { href: "/services/pre-booked-corporate-taxi-sydney", label: "Pre-booked & corporate" },
];

export const siteLinks = [
  { href: "/services", label: "All services" },
  { href: "/locations", label: "Areas we cover" },
  { href: "/hotels", label: "Sydney hotel transfers" },
  { href: "/fares", label: "Fare estimates" },
  { href: "/fleet", label: "Vehicle types" },
  { href: "/how-it-works", label: "How it works" },
  { href: "/faqs", label: "FAQs" },
];

export const legalLinks = [
  { href: "/about-us", label: "About us" },
  { href: "/contact-us", label: "Contact us" },
  { href: "/privacy-policy", label: "Privacy policy" },
  { href: "/fare-policy", label: "Fare pricing policy" },
  { href: "/payment-policy", label: "Payment policy" },
  { href: "/cookie-policy", label: "Cookie policy" },
  { href: "/terms-and-conditions", label: "Terms and conditions" },
  { href: "/refund-policy", label: "Refund policy" },
  { href: "/cancellation-policy", label: "Cancellation policy" },
  { href: "/driver-behaviour-report", label: "Driver behaviour report" },
];
