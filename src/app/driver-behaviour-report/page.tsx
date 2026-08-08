import type { Metadata } from "next";
import { EditableLegalPage } from "@/features/company-content/components/editable-legal-page";

export const metadata: Metadata = {
  title: "Driver behaviour report | Northern Silver Taxi Sydney",
  description:
    "How to report driver conduct, safety concerns, or service complaints for Northern Silver Taxi Sydney bookings.",
};

export default function DriverBehaviourReportPage() {
  return <EditableLegalPage pageKey="driverBehaviour" />;
}
