import type { MetadataRoute } from "next";
import {
  DESTINATION_CATEGORY_SLUGS,
  DESTINATION_GUIDES,
  DESTINATIONS_PATH,
  destinationCategoryPath,
  destinationPath,
} from "@/content/seo/destinations";
import { LOCATIONS_PATH, LOCATION_PAGES, locationPath } from "@/content/seo/locations";
import { HOTELS, HOTELS_PATH, hotelPath } from "@/content/seo/hotels";
import { businessInfo } from "@/features/company-content/business-info";

// Prerenders to out/sitemap.xml at build time. Replaces the hand-maintained
// public/sitemap.xml, which could not keep up once the /locations pages existed.
// Only indexable public pages belong here — never /admin, /booking-thanks or /website.
export const dynamic = "force-static";

const SITE_URL = `https://${businessInfo.domain}`;

const STATIC_ROUTES: { path: string; priority: number }[] = [
  { path: "/", priority: 1.0 },
  { path: "/book", priority: 0.9 },
  { path: "/services", priority: 0.9 },
  { path: "/services/airport-taxi-sydney", priority: 0.9 },
  { path: "/services/western-sydney-airport-taxi", priority: 0.9 },
  { path: "/services/maxi-taxi-sydney", priority: 0.9 },
  { path: "/services/wheelchair-accessible-taxi-sydney", priority: 0.8 },
  { path: "/services/baby-seat-taxi-sydney", priority: 0.8 },
  { path: "/services/local-taxi-sydney", priority: 0.8 },
  { path: "/services/pre-booked-corporate-taxi-sydney", priority: 0.8 },
  { path: "/fares", priority: 0.9 },
  { path: LOCATIONS_PATH, priority: 0.8 },
  { path: HOTELS_PATH, priority: 0.8 },
  { path: DESTINATIONS_PATH, priority: 0.8 },
  { path: "/fleet", priority: 0.7 },
  { path: "/how-it-works", priority: 0.7 },
  { path: "/faqs", priority: 0.7 },
  { path: "/about-us", priority: 0.6 },
  { path: "/contact-us", priority: 0.6 },
  { path: "/fare-policy", priority: 0.4 },
  { path: "/payment-policy", priority: 0.4 },
  { path: "/cancellation-policy", priority: 0.4 },
  { path: "/refund-policy", priority: 0.4 },
  { path: "/privacy-policy", priority: 0.4 },
  { path: "/cookie-policy", priority: 0.4 },
  { path: "/terms-and-conditions", priority: 0.4 },
  { path: "/driver-behaviour-report", priority: 0.4 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  // Omit lastModified until each page has a verified content revision date.
  // A rebuild alone does not mean every page's content changed.
  const locationRoutes = LOCATION_PAGES.map((page) => ({
    path: locationPath(page.slug),
    priority: 0.7,
  }));

  const hotelRoutes = HOTELS.map((hotel) => ({ path: hotelPath(hotel.slug), priority: 0.7 }));

  const categoryRoutes = DESTINATION_CATEGORY_SLUGS.map((slug) => ({
    path: destinationCategoryPath(slug),
    priority: 0.7,
  }));
  const destinationRoutes = DESTINATION_GUIDES.map(({ slug }) => ({
    path: destinationPath(slug),
    priority: 0.7,
  }));

  const routes = [...STATIC_ROUTES, ...locationRoutes, ...hotelRoutes, ...categoryRoutes, ...destinationRoutes];
  return routes.map(({ path, priority }) => ({
    url: path === "/" ? `${SITE_URL}/` : `${SITE_URL}${path}`,
    priority,
  }));
}
