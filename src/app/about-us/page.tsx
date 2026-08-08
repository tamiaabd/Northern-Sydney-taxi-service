import type { Metadata } from "next";
import { EditableLegalPage } from "@/features/company-content/components/editable-legal-page";

export const metadata: Metadata = {
  title: "About us | Northern Silver Taxi Sydney",
  description: "About Northern Silver Taxi Sydney taxi bookings and service area.",
};

export default function AboutUsPage() {
  return <EditableLegalPage pageKey="about" />;
}
