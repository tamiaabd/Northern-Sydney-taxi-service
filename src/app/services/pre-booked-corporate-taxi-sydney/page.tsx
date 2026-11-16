import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { ServicePageTemplate } from "@/components/marketing/service-page-template";
import { corporateTaxi } from "@/content/seo/services";

export const metadata: Metadata = pageMetadata(
  "/services/pre-booked-corporate-taxi-sydney",
  corporateTaxi.metaTitle,
  corporateTaxi.metaDescription,
);

export default function PreBookedCorporateTaxiSydneyPage() {
  return <ServicePageTemplate content={corporateTaxi} />;
}
