import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { EditableLegalPage } from "@/features/company-content/components/editable-legal-page";

export const metadata: Metadata = pageMetadata(
  "/about-us",
  "About us | Northern Silver Taxi Sydney",
  "Northern Silver Taxi Sydney is a licensed NSW taxi booking and dispatch service. Book online or by phone for Sydney pickups, airport transfers and group travel.",
);

export default function AboutUsPage() {
  return <EditableLegalPage pageKey="about" />;
}
