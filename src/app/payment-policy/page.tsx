import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { EditableLegalPage } from "@/features/company-content/components/editable-legal-page";

export const metadata: Metadata = pageMetadata(
  "/payment-policy",
  "Payment policy | Northern Silver Taxi Sydney",
  "Online Stripe authorization, pay-to-driver, Cabcharge, payment timing, cancellation, and payment security.",
);

export default function PaymentPolicyPage() {
  return <EditableLegalPage pageKey="payment" />;
}
