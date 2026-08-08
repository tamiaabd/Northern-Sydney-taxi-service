export const businessInfo = {
  name: "Northern Silver Taxi Sydney",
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
};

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
