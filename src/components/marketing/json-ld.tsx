import type { Crumb } from "@/components/marketing/breadcrumbs";
import { businessInfo } from "@/features/company-content/business-info";

export const SITE_URL = `https://${businessInfo.domain}`;
export const BUSINESS_ID = `${SITE_URL}/#business`;

export function businessJsonLd() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "LocalBusiness",
        "@id": BUSINESS_ID,
        name: businessInfo.name,
        url: `${SITE_URL}/`,
        telephone: `+61${businessInfo.phone.replace(/^0/, "")}`,
        email: businessInfo.email,
        image: `${SITE_URL}/images/nst-og-share-card.webp`,
        address: {
          "@type": "PostalAddress",
          ...(businessInfo.addressParts.street ? { streetAddress: businessInfo.addressParts.street } : {}),
          ...(businessInfo.addressParts.locality ? { addressLocality: businessInfo.addressParts.locality } : {}),
          addressRegion: businessInfo.addressParts.region,
          postalCode: businessInfo.addressParts.postalCode,
          addressCountry: businessInfo.addressParts.country,
        },
        areaServed: { "@type": "City", name: "Sydney", containedInPlace: { "@type": "State", name: "New South Wales" } },
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        name: businessInfo.name,
        url: `${SITE_URL}/`,
        inLanguage: "en-AU",
        publisher: { "@id": BUSINESS_ID },
      },
      {
        "@type": "TaxiService",
        "@id": `${SITE_URL}/#taxi-service`,
        name: businessInfo.name,
        url: `${SITE_URL}/`,
        serviceType: "Taxi booking and dispatch",
        areaServed: { "@type": "City", name: "Sydney" },
        provider: { "@id": BUSINESS_ID },
      },
    ],
  };
}

export function JsonLd({ data }: { data: object }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
    />
  );
}

export function breadcrumbJsonLd(trail: Crumb[], currentPath: string) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.label,
      item: `${SITE_URL}${crumb.href ?? currentPath}`,
    })),
  };
}

/** `areaServed` defaults to a named NSW place; pass a schema.org object for anything richer. */
export function taxiServiceJsonLd(areaName: string, path: string, areaServed?: object) {
  return {
    "@context": "https://schema.org",
    "@type": "TaxiService",
    "@id": `${SITE_URL}${path}#service`,
    name: `${businessInfo.name} — ${areaName}`,
    url: `${SITE_URL}${path}`,
    areaServed: areaServed ?? { "@type": "Place", name: `${areaName}, NSW` },
    provider: { "@id": BUSINESS_ID },
  };
}

export function faqPageJsonLd(faqs: { question: string; answer: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: { "@type": "Answer", text: faq.answer },
    })),
  };
}
