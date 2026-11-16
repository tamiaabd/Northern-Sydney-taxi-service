import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { ServicePageTemplate } from "@/components/marketing/service-page-template";
import { wheelchairTaxi } from "@/content/seo/services";

export const metadata: Metadata = pageMetadata(
  "/services/wheelchair-accessible-taxi-sydney",
  wheelchairTaxi.metaTitle,
  wheelchairTaxi.metaDescription,
);

export default function WheelchairAccessibleTaxiSydneyPage() {
  return <ServicePageTemplate content={wheelchairTaxi} />;
}
