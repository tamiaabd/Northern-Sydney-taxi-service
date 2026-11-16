import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { ServicePageTemplate } from "@/components/marketing/service-page-template";
import { AirportTransferHero } from "@/components/marketing/airport-transfer-hero";
import { airportTaxi } from "@/content/seo/services";

export const metadata: Metadata = pageMetadata(
  "/services/airport-taxi-sydney",
  airportTaxi.metaTitle,
  airportTaxi.metaDescription,
);

export default function AirportTaxiSydneyPage() {
  return <ServicePageTemplate content={airportTaxi} hero={<AirportTransferHero airportName="Sydney Airport" />} />;
}
