import type { Metadata } from "next";
import { EditableLegalPage } from "@/features/company-content/components/editable-legal-page";

export const metadata: Metadata = {
  title: "Terms and conditions | Northern Silver Taxi Sydney",
  description: "Terms and conditions for Northern Silver Taxi Sydney bookings and website use.",
};

export default function TermsAndConditionsPage() {
  return <EditableLegalPage pageKey="terms" />;
}
