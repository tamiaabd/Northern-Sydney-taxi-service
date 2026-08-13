import type { Metadata, Viewport } from "next";
import { ConsentBanner } from "@/app/consent-banner";
import { GoogleAdsLoader } from "@/app/google-ads-loader";
import { AnalyticsProvider } from "@/app/analytics-provider";
import { businessInfo } from "@/features/company-content/business-info";
import "./globals.css";

const GOOGLE_ANALYTICS_ID = "G-2QX2CWQ2P7";
const GOOGLE_ADS_ID = "AW-18168503671";
const GOOGLE_ADS_PURCHASE_ID = "AW-18318314053";
const GOOGLE_ADS_CODE_LAB_ID = "AW-18375232449";

const googleTagBootstrap = `
window.dataLayer = window.dataLayer || [];
window.gtag = window.gtag || function gtag(){dataLayer.push(arguments);};
window.gtag('consent', 'default', {
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
  analytics_storage: 'denied',
  wait_for_update: 500
});
window.nstGoogleConsentDefaultSet = true;
if (!window.location.pathname.startsWith('/admin')) {
  window.gtag('js', new Date());
  window.gtag('config', '${GOOGLE_ANALYTICS_ID}');
  window.gtag('config', '${GOOGLE_ADS_ID}');
  window.gtag('config', '${GOOGLE_ADS_PURCHASE_ID}');
  window.gtag('config', '${GOOGLE_ADS_CODE_LAB_ID}');
  window.nstGoogleTagConfigured = [
    '${GOOGLE_ANALYTICS_ID}',
    '${GOOGLE_ADS_ID}',
    '${GOOGLE_ADS_PURCHASE_ID}',
    '${GOOGLE_ADS_CODE_LAB_ID}'
  ];
}
`;

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // enables env(safe-area-inset-*) on notched iOS devices
  themeColor: "#002d58", // navy — tints the iOS Safari address bar
};

export const metadata: Metadata = {
  metadataBase: new URL(`https://${businessInfo.domain}`),
  title: "Northern Silver Taxi Sydney | Taxi Booking Requests",
  description:
    "Request a Sydney taxi booking — airport, local, maxi, and wheelchair-accessible taxi services with a clear fare estimate. Call or book online.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Northern Silver Taxi",
  },
  icons: {
    icon: [{ url: "/favicon.png", type: "image/png", sizes: "64x64" }],
    apple: [{ url: "/favicon.png", type: "image/png", sizes: "64x64" }],
  },
};

const postalAddress = {
  "@type": "PostalAddress",
  ...(businessInfo.addressParts.street
    ? { streetAddress: businessInfo.addressParts.street }
    : {}),
  ...(businessInfo.addressParts.locality
    ? { addressLocality: businessInfo.addressParts.locality }
    : {}),
  addressRegion: businessInfo.addressParts.region,
  postalCode: businessInfo.addressParts.postalCode,
  addressCountry: businessInfo.addressParts.country,
};

const taxiServiceJsonLd = {
  "@context": "https://schema.org",
  "@type": "TaxiService",
  name: businessInfo.name,
  url: `https://${businessInfo.domain}`,
  telephone: businessInfo.phoneDisplay,
  areaServed: { "@type": "City", name: "Sydney" },
  provider: {
    "@type": "LocalBusiness",
    name: businessInfo.name,
    telephone: businessInfo.phoneDisplay,
    email: businessInfo.email,
    address: postalAddress,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en-AU">
      <head>
        <script
          async
          src={`https://www.googletagmanager.com/gtag/js?id=${GOOGLE_ADS_CODE_LAB_ID}`}
        />
        <script dangerouslySetInnerHTML={{ __html: googleTagBootstrap }} />
      </head>
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(taxiServiceJsonLd) }}
        />
        <GoogleAdsLoader />
        <AnalyticsProvider />
        <ConsentBanner />
        {children}
      </body>
    </html>
  );
}
