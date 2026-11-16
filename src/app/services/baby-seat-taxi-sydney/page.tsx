import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { ServicePageTemplate } from "@/components/marketing/service-page-template";
import { babySeatTaxi } from "@/content/seo/services";

export const metadata: Metadata = pageMetadata(
  "/services/baby-seat-taxi-sydney",
  babySeatTaxi.metaTitle,
  babySeatTaxi.metaDescription,
);

export default function BabySeatTaxiSydneyPage() {
  return <ServicePageTemplate content={babySeatTaxi} />;
}
