import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { EditableLegalPage } from "@/features/company-content/components/editable-legal-page";

export const metadata: Metadata = pageMetadata(
  "/refund-policy",
  "Refund policy | Northern Silver Taxi Sydney",
  "Refund policy for Northern Silver Taxi Sydney bookings — released card authorizations and how to request a refund.",
);

export default function RefundPolicyPage() {
  return <EditableLegalPage pageKey="refund" />;
}
