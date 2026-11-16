import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { EditableLegalPage } from "@/features/company-content/components/editable-legal-page";

export const metadata: Metadata = pageMetadata(
  "/about-us",
  "About us | Northern Silver Taxi Sydney",
  "About Northern Silver Taxi Sydney taxi bookings and service area.",
);

export default function AboutUsPage() {
  return <EditableLegalPage pageKey="about" />;
}
