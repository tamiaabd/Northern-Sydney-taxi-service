import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { EditableLegalPage } from "@/features/company-content/components/editable-legal-page";

export const metadata: Metadata = pageMetadata(
  "/cancellation-policy",
  "Cancellation policy | Northern Silver Taxi Sydney",
  "Cancellation policy for Northern Silver Taxi Sydney bookings — how and when you can cancel a booking request.",
);

export default function CancellationPolicyPage() {
  return <EditableLegalPage pageKey="cancellation" />;
}
