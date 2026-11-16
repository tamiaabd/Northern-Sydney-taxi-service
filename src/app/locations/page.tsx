import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { LocationsOverviewTemplate } from "@/components/marketing/location-page-template";
import { LOCATIONS_PATH } from "@/content/seo/locations";

const title = "Sydney Areas We Cover | Northern Silver Taxi Sydney";
const description =
  "Where we take taxi booking requests in Sydney — Parramatta and Western Sydney, the Hills District, the Eastern Suburbs, the CBD, North Sydney and beyond.";

export const metadata: Metadata = pageMetadata(LOCATIONS_PATH, title, description);

export default function LocationsPage() {
  return <LocationsOverviewTemplate />;
}
