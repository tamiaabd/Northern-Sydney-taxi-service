import type { Metadata } from "next";
import { EditableLegalPage } from "@/features/company-content/components/editable-legal-page";

export const metadata: Metadata = {
  title: "Cookie policy | Northern Silver Taxi Sydney",
  description:
    "How Northern Silver Taxi Sydney uses browser storage, Google Ads consent, maps, payments, and cookie choices.",
};

export default function CookiePolicyPage() {
  return <EditableLegalPage pageKey="cookies" />;
}
