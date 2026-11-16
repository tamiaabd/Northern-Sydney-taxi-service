import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { EditableLegalPage } from "@/features/company-content/components/editable-legal-page";

export const metadata: Metadata = pageMetadata(
  "/fare-policy",
  "Fare pricing policy | Northern Silver Taxi Sydney",
  "Transparent fare calculation, airport minimums, night pricing, pre-calculated fare estimates, and possible additional charges.",
);

export default function FarePolicyPage() {
  return <EditableLegalPage pageKey="fare" />;
}
