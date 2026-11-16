import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { ServicePageTemplate } from "@/components/marketing/service-page-template";
import { AirportTransferHero } from "@/components/marketing/airport-transfer-hero";
import { westernSydneyAirportTaxi } from "@/content/seo/services";

export const metadata: Metadata = pageMetadata(
  "/services/western-sydney-airport-taxi",
  westernSydneyAirportTaxi.metaTitle,
  westernSydneyAirportTaxi.metaDescription,
);

export default function WesternSydneyAirportTaxiPage() {
  return <ServicePageTemplate content={westernSydneyAirportTaxi} hero={<AirportTransferHero airportName="Western Sydney Airport" />} />;
}
