import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { EditableLegalPage } from "@/features/company-content/components/editable-legal-page";

export const metadata: Metadata = pageMetadata(
  "/terms-and-conditions",
  "Terms and conditions | Northern Silver Taxi Sydney",
  "Terms and conditions for Northern Silver Taxi Sydney bookings and website use.",
);

export default function TermsAndConditionsPage() {
  return <EditableLegalPage pageKey="terms" />;
}
