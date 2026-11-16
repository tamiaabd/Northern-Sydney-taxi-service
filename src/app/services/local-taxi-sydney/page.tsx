import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { ServicePageTemplate } from "@/components/marketing/service-page-template";
import { localTaxi } from "@/content/seo/services";

export const metadata: Metadata = pageMetadata(
  "/services/local-taxi-sydney",
  localTaxi.metaTitle,
  localTaxi.metaDescription,
);

export default function LocalTaxiSydneyPage() {
  return <ServicePageTemplate content={localTaxi} />;
}
