import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { ServicePageTemplate } from "@/components/marketing/service-page-template";
import { maxiTaxi } from "@/content/seo/services";

export const metadata: Metadata = pageMetadata(
  "/services/maxi-taxi-sydney",
  maxiTaxi.metaTitle,
  maxiTaxi.metaDescription,
);

export default function MaxiTaxiSydneyPage() {
  return <ServicePageTemplate content={maxiTaxi} />;
}
