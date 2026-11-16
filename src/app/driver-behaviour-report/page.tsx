import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { EditableLegalPage } from "@/features/company-content/components/editable-legal-page";

export const metadata: Metadata = pageMetadata(
  "/driver-behaviour-report",
  "Driver behaviour report | Northern Silver Taxi Sydney",
  "How to report driver conduct, safety concerns, or service complaints for Northern Silver Taxi Sydney bookings.",
);

export default function DriverBehaviourReportPage() {
  return <EditableLegalPage pageKey="driverBehaviour" />;
}
