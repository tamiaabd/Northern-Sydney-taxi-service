import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { EditableLegalPage } from "@/features/company-content/components/editable-legal-page";

export const metadata: Metadata = pageMetadata(
  "/privacy-policy",
  "Privacy policy | Northern Silver Taxi Sydney",
  "Privacy policy, payment, cancellation, and refund policies for Northern Silver Taxi Sydney booking and contact services.",
);

export default function PrivacyPolicyPage() {
  return <EditableLegalPage pageKey="privacy" />;
}
